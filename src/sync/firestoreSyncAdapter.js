import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase/config.js";
import { resolveProgressPhotosForSync } from "./resolveProgressPhotos.js";

const COLLECTIONS = Object.freeze({
  patients: "patients",
  followups: "appointments",
  plans: "plans",
  recipes: "recipes",
  exercises: "exercises"
});

function getCollection(entityType) {
  const collectionName = COLLECTIONS[entityType];
  if (!collectionName) throw new Error(`Tipo de entidad no válido: ${entityType}`);
  return collectionName;
}

function createConflictError(conflict) {
  const error = new Error("El registro cambió desde la versión base.");
  error.code = "sync/conflict";
  error.conflict = conflict;
  return error;
}

function changedFields(payload) {
  return Object.keys(payload || {}).filter(field =>
    !["id", "ownerUid", "operationId", "version", "updatedAt", "createdAt"].includes(field)
  );
}

function fieldConflicts(payload, current, baseValue) {
  return changedFields(payload).reduce((conflicts, field) => {
    const baseField = baseValue?.[field];
    const serverChanged = current[field] !== baseField;
    const localChanged = payload[field] !== baseField;
    if (serverChanged && localChanged && current[field] !== payload[field]) {
      conflicts[field] = {
        localValue: payload[field],
        serverValue: current[field],
        baseValue: baseField
      };
    }
    return conflicts;
  }, {});
}

export function createFirestoreSyncAdapter({ firestore = db } = {}) {
  async function syncOperation(ownerUid, operation) {
    if (!firestore) throw new Error("Firebase no está configurado.");
    if (!ownerUid) throw new Error("Se requiere una cuenta autenticada para sincronizar.");
    const collectionName = getCollection(operation.entityType);
    const recordRef = doc(firestore, collectionName, operation.entityId);

    return runTransaction(firestore, async transaction => {
      const snapshot = await transaction.get(recordRef);
      const current = snapshot.data();
      const payload = {
        ...operation.payload,
        ...(Array.isArray(operation.payload?.progressPhotos)
          ? {
              progressPhotos: resolveProgressPhotosForSync(
                operation.payload.progressPhotos,
                current?.progressPhotos
              )
            }
          : {})
      };

      if (current?.operationId === operation.operationId) {
        return {
          operationId: operation.operationId,
          entityId: operation.entityId,
          newVersion: current.version,
          serverUpdatedAt: Date.now()
        };
      }

      const currentVersion = Number(current?.version || 0);
      if (snapshot.exists() && currentVersion !== operation.baseVersion) {
        const conflicts = operation.action === "update"
          ? fieldConflicts(operation.payload, current, operation.baseValue)
          : {};
        if (operation.action === "update" && Object.keys(conflicts).length === 0) {
          transaction.set(recordRef, {
            ...current,
            ...payload,
            ownerUid,
            operationId: operation.operationId,
            version: currentVersion + 1,
            updatedAt: serverTimestamp()
          }, { merge: true });
          return {
            operationId: operation.operationId,
            entityId: operation.entityId,
            newVersion: currentVersion + 1,
            serverUpdatedAt: Date.now()
          };
        }
        throw createConflictError({
          operationId: operation.operationId,
          entityId: operation.entityId,
          baseVersion: operation.baseVersion,
          serverVersion: currentVersion,
          serverValue: current,
          localValue: operation.payload,
          conflictFields: conflicts
        });
      }

      if (operation.action === "delete") {
        transaction.set(recordRef, {
          ...current,
          ownerUid,
          operationId: operation.operationId,
          version: operation.baseVersion + 1,
          deletedAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        }, { merge: true });
      } else {
        transaction.set(recordRef, {
          ...payload,
          ownerUid,
          operationId: operation.operationId,
          version: operation.baseVersion + 1,
          updatedAt: serverTimestamp()
        }, { merge: true });
      }

      return {
        operationId: operation.operationId,
        entityId: operation.entityId,
        newVersion: operation.baseVersion + 1,
        serverUpdatedAt: Date.now()
      };
    });
  }

  return Object.freeze({ syncOperation });
}
