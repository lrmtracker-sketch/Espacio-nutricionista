import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase/config.js";
import { resolveProgressPhotosForSync } from "./resolveProgressPhotos.js";

const COLLECTIONS = Object.freeze({
  patients: "patients",
  followups: "appointments",
  planTemplates: "planTemplates",
  planAssignments: "planAssignments",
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

function assignmentSlotId(patientId, type) {
  return `__assignment_slot__${encodeURIComponent(patientId)}__${type}`;
}

function isValidPlanSnapshot(snapshot, type) {
  if (!snapshot || snapshot.type !== type || typeof snapshot.name !== "string"
    || !snapshot.name.trim()) return false;
  if (type === "nutrition") {
    return Array.isArray(snapshot.meals) && snapshot.meals.every(meal =>
      meal && typeof meal.id === "string" && typeof meal.name === "string"
      && Number.isInteger(meal.order) && Array.isArray(meal.recipeIds)
      && meal.recipeIds.every(id => typeof id === "string")
    );
  }
  return type === "training" && Array.isArray(snapshot.activities)
    && snapshot.activities.every(activity => activity
      && typeof activity.activityId === "string" && Number.isInteger(activity.order));
}

function assignmentConflict(operation, currentId, current) {
  return createConflictError({
    operationId: operation.operationId,
    entityId: operation.entityId,
    baseVersion: operation.baseVersion,
    serverVersion: Number(current?.version || 0),
    serverValue: current || { currentAssignmentId: currentId },
    localValue: operation.payload?.next,
    conflictFields: {
      currentAssignmentId: {
        localValue: operation.payload?.expectedCurrentId ?? null,
        serverValue: currentId
      }
    }
  });
}

export function createFirestoreSyncAdapter({ firestore = db } = {}) {
  async function syncPlanAssignmentEnd(ownerUid, operation) {
    const input = operation.payload;
    if (!input || typeof input.patientId !== "string" || !input.patientId
      || !["nutrition", "training"].includes(input.type)
      || input.expectedCurrentId !== operation.entityId
      || !/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveTo)) {
      throw new Error("La operación para terminar la asignación no es válida.");
    }

    const collection = getCollection("planAssignments");
    const patientRef = doc(firestore, getCollection("patients"), input.patientId);
    const slotRef = doc(firestore, collection, assignmentSlotId(input.patientId, input.type));
    const assignmentRef = doc(firestore, collection, input.expectedCurrentId);
    return runTransaction(firestore, async transaction => {
      const [patientSnapshot, slotSnapshot, assignmentSnapshot] = await Promise.all([
        transaction.get(patientRef),
        transaction.get(slotRef),
        transaction.get(assignmentRef)
      ]);
      const assignment = assignmentSnapshot.exists() ? assignmentSnapshot.data() : null;
      if (assignment?.ownerUid === ownerUid && assignment.patientId === input.patientId
        && assignment.type === input.type && assignment.status === "ended"
        && assignment.effectiveTo === input.effectiveTo) {
        return {
          operationId: operation.operationId,
          entityId: operation.entityId,
          newVersion: assignment.version,
          serverUpdatedAt: Date.now()
        };
      }
      if (!patientSnapshot.exists() || patientSnapshot.data().ownerUid !== ownerUid) {
        throw new Error("No se encontró un paciente de esta cuenta.");
      }
      const slot = slotSnapshot.exists() ? slotSnapshot.data() : null;
      if (!slot || slot.ownerUid !== ownerUid || slot.recordKind !== "assignment-slot"
        || slot.patientId !== input.patientId || slot.type !== input.type
        || slot.currentAssignmentId !== input.expectedCurrentId) {
        throw assignmentConflict(operation, slot?.currentAssignmentId || null, assignment);
      }
      if (!assignment || assignment.ownerUid !== ownerUid
        || assignment.patientId !== input.patientId || assignment.type !== input.type
        || assignment.status !== "current") {
        throw new Error("La asignación vigente no coincide con el paciente y tipo.");
      }
      if (input.effectiveTo < assignment.effectiveFrom) {
        throw new Error("La fecha de término no puede ser anterior al inicio de la asignación.");
      }

      transaction.update(assignmentRef, {
        status: "ended",
        effectiveTo: input.effectiveTo,
        version: Number(assignment.version || 0) + 1,
        updatedAt: serverTimestamp()
      });
      transaction.update(slotRef, {
        currentAssignmentId: null,
        operationId: operation.operationId,
        updatedAt: serverTimestamp()
      });
      return {
        operationId: operation.operationId,
        entityId: operation.entityId,
        newVersion: Number(assignment.version || 0) + 1,
        serverUpdatedAt: Date.now()
      };
    });
  }

  async function syncPatientCascadeDelete(ownerUid, operation) {
    const input = operation.payload;
    const assignmentIds = input?.assignmentIds;
    const followupIds = input?.followupIds;
    const slotTypes = input?.slotTypes;
    const endedCurrentAssignments = input?.endedCurrentAssignments;
    if (!input || input.patientId !== operation.entityId
      || !/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveTo)
      || !Array.isArray(assignmentIds) || assignmentIds.some(id => typeof id !== "string")
      || new Set(assignmentIds).size !== assignmentIds.length
      || !Array.isArray(followupIds) || followupIds.some(id => typeof id !== "string")
      || new Set(followupIds).size !== followupIds.length
      || !Array.isArray(slotTypes) || slotTypes.some(type => !["nutrition", "training"].includes(type))
      || !Array.isArray(endedCurrentAssignments)
      || endedCurrentAssignments.some(item => !item || typeof item.id !== "string"
        || !/^\d{4}-\d{2}-\d{2}$/.test(item.effectiveTo))) {
      throw new Error("La operación de borrado integral del paciente no es válida.");
    }
    const patientRef = doc(firestore, getCollection("patients"), input.patientId);
    const assignmentRefs = assignmentIds.map(id => doc(firestore, getCollection("planAssignments"), id));
    const followupRefs = followupIds.map(id => doc(firestore, getCollection("followups"), id));
    const slotRefs = slotTypes.map(type =>
      doc(firestore, getCollection("planAssignments"), assignmentSlotId(input.patientId, type))
    );

    return runTransaction(firestore, async transaction => {
      const [patientSnapshot, assignmentSnapshots, followupSnapshots, slotSnapshots] = await Promise.all([
        transaction.get(patientRef),
        Promise.all(assignmentRefs.map(reference => transaction.get(reference))),
        Promise.all(followupRefs.map(reference => transaction.get(reference))),
        Promise.all(slotRefs.map(reference => transaction.get(reference)))
      ]);
      if (!patientSnapshot.exists()) {
        if (assignmentSnapshots.some(snapshot => snapshot.exists())
          || followupSnapshots.some(snapshot => snapshot.exists())
          || slotSnapshots.some(snapshot => snapshot.exists())) {
          throw new Error("El paciente no existe, pero quedaron datos relacionados sin borrar.");
        }
        return {
          operationId: operation.operationId,
          entityId: operation.entityId,
          newVersion: operation.baseVersion + 1,
          serverUpdatedAt: Date.now()
        };
      }
      if (patientSnapshot.data().ownerUid !== ownerUid) {
        throw new Error("No se encontró un paciente de esta cuenta.");
      }
      const assignments = assignmentSnapshots.map((snapshot, index) => ({
        id: assignmentIds[index],
        exists: snapshot.exists(),
        data: snapshot.exists() ? snapshot.data() : null
      }));
      const currentIds = new Set(slotSnapshots
        .filter(snapshot => snapshot.exists())
        .map(snapshot => snapshot.data())
        .filter(slot => slot.currentAssignmentId)
        .map(slot => slot.currentAssignmentId));
      if ([...currentIds].some(id => !assignmentIds.includes(id))) {
        throw new Error("El control de asignaciones apunta a un registro que no se incluyó en el borrado.");
      }
      for (const assignment of assignments) {
        if (!assignment.exists) continue;
        if (assignment.data.ownerUid !== ownerUid || assignment.data.patientId !== input.patientId) {
          throw new Error("Se encontró una asignación que no pertenece a este paciente.");
        }
        if (assignment.data.status === "current"
          && (!currentIds.has(assignment.id)
            || !endedCurrentAssignments.some(item => item.id === assignment.id))) {
          throw new Error("No se pudieron validar las asignaciones vigentes antes del borrado.");
        }
      }
      for (let index = 0; index < followupSnapshots.length; index += 1) {
        const snapshot = followupSnapshots[index];
        if (snapshot.exists() && (snapshot.data().ownerUid !== ownerUid
          || snapshot.data().patientId !== input.patientId)) {
          throw new Error("Se encontró una cita que no pertenece a este paciente.");
        }
      }
      for (const slotSnapshot of slotSnapshots) {
        if (slotSnapshot.exists()) {
          const slot = slotSnapshot.data();
          if (slot.ownerUid !== ownerUid || slot.patientId !== input.patientId) {
            throw new Error("El control de asignaciones no coincide con este paciente.");
          }
        }
      }
      for (const assignment of assignments) {
        if (!assignment.exists) continue;
        if (assignment.data.status === "current") {
          const endRecord = endedCurrentAssignments.find(item => item.id === assignment.id);
          if (endRecord.effectiveTo < assignment.data.effectiveFrom) {
            throw new Error("La fecha de término no puede ser anterior al inicio de la asignación.");
          }
        }
        transaction.delete(assignmentRefs[assignmentIds.indexOf(assignment.id)]);
      }
      followupRefs.forEach((reference, index) => {
        if (followupSnapshots[index].exists()) transaction.delete(reference);
      });
      slotRefs.forEach((reference, index) => {
        if (slotSnapshots[index].exists()) transaction.delete(reference);
      });
      transaction.delete(patientRef);
      return {
        operationId: operation.operationId,
        entityId: operation.entityId,
        newVersion: operation.baseVersion + 1,
        serverUpdatedAt: Date.now()
      };
    });
  }

  async function syncPlanTemplate(ownerUid, operation) {
    const { action, payload } = operation;
    const isTemplateSave = action === "template-save" || action === "create";
    const templateType = payload?.type || operation.baseValue?.type;
    if (!isTemplateSave && action !== "template-status") {
      throw new Error("Las plantillas deben sincronizarse mediante una operación de plantilla.");
    }
    if (isTemplateSave
      && (!payload || !["nutrition", "training"].includes(templateType)
        || !isValidPlanSnapshot(payload.snapshot, templateType)
        || !Number.isInteger(payload.version) || payload.version < 1)) {
      throw new Error("La operación de guardado de plantilla no es válida.");
    }
    if (action === "template-status"
      && (!payload || !["active", "archived"].includes(payload.status))) {
      throw new Error("La operación de estado de plantilla no es válida.");
    }
    if (isTemplateSave && operation.baseVersion === 0
      && (payload.version !== 1 || payload.status !== "active")) {
      throw new Error("Una plantilla nueva debe iniciar en versión 1 y estado activo.");
    }

    const templateRef = doc(firestore, getCollection("planTemplates"), operation.entityId);
    return runTransaction(firestore, async transaction => {
      const snapshot = await transaction.get(templateRef);
      const current = snapshot.exists() ? snapshot.data() : null;

      if (current?.operationId === operation.operationId) {
        return {
          operationId: operation.operationId,
          entityId: operation.entityId,
          newVersion: current.version,
          serverUpdatedAt: Date.now()
        };
      }

      if (isTemplateSave && operation.baseVersion === 0) {
        if (current) {
          if (current.ownerUid !== ownerUid) {
            throw new Error("No se encontró una plantilla de esta cuenta.");
          }
          if (current.ownerUid === ownerUid && current.version === payload.version
            && current.type === payload.type && current.snapshot
            && JSON.stringify(current.snapshot) === JSON.stringify(payload.snapshot)) {
            return {
              operationId: operation.operationId,
              entityId: operation.entityId,
              newVersion: current.version,
              serverUpdatedAt: Date.now()
            };
          }
          throw createConflictError({
            operationId: operation.operationId,
            entityId: operation.entityId,
            baseVersion: 0,
            serverVersion: Number(current.version || 0),
            serverValue: current,
            localValue: payload,
            conflictFields: { id: { localValue: payload, serverValue: current } }
          });
        }
        transaction.set(templateRef, {
          ...payload,
          ownerUid,
          operationId: operation.operationId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        return {
          operationId: operation.operationId,
          entityId: operation.entityId,
          newVersion: payload.version,
          serverUpdatedAt: Date.now()
        };
      }

      if (!current || current.ownerUid !== ownerUid) {
        throw new Error("No se encontró una plantilla de esta cuenta.");
      }
      if (isTemplateSave) {
        if (current.version !== operation.baseVersion) {
          if (current.version === payload.version && current.type === templateType
            && JSON.stringify(current.snapshot) === JSON.stringify(payload.snapshot)) {
            return {
              operationId: operation.operationId,
              entityId: operation.entityId,
              newVersion: current.version,
              serverUpdatedAt: Date.now()
            };
          }
          throw createConflictError({
            operationId: operation.operationId,
            entityId: operation.entityId,
            baseVersion: operation.baseVersion,
            serverVersion: Number(current.version || 0),
            serverValue: current,
            localValue: payload,
            conflictFields: {
              snapshot: { localValue: payload.snapshot, serverValue: current.snapshot }
            }
          });
        }
        if (current.type !== templateType || payload.version !== current.version + 1) {
          throw new Error("La versión o el tipo de la plantilla no son válidos.");
        }
        transaction.update(templateRef, {
          snapshot: payload.snapshot,
          version: payload.version,
          updatedAt: serverTimestamp()
        });
        return {
          operationId: operation.operationId,
          entityId: operation.entityId,
          newVersion: payload.version,
          serverUpdatedAt: Date.now()
        };
      }

      if (current.status === payload.status) {
        return {
          operationId: operation.operationId,
          entityId: operation.entityId,
          newVersion: current.version,
          serverUpdatedAt: Date.now()
        };
      }
      if (current.version !== operation.baseVersion) {
        throw createConflictError({
          operationId: operation.operationId,
          entityId: operation.entityId,
          baseVersion: operation.baseVersion,
          serverVersion: Number(current.version || 0),
          serverValue: current,
          localValue: payload,
          conflictFields: { status: { localValue: payload.status, serverValue: current.status } }
        });
      }
      transaction.update(templateRef, {
        status: payload.status,
        archivedAt: payload.status === "archived" ? serverTimestamp() : null,
        updatedAt: serverTimestamp()
      });
      return {
        operationId: operation.operationId,
        entityId: operation.entityId,
        newVersion: current.version,
        serverUpdatedAt: Date.now()
      };
    });
  }

  async function syncPlanAssignmentTransition(ownerUid, operation) {
    if (operation.action !== "transition") {
      throw new Error("Las asignaciones deben sincronizarse mediante una transición atómica.");
    }
    const input = operation.payload;
    const next = input?.next;
    if (!input || typeof input.patientId !== "string" || !input.patientId
      || (input.type !== "nutrition" && input.type !== "training")
      || !/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveFrom)
      || !next || next.id !== operation.entityId || next.patientId !== input.patientId
      || next.type !== input.type || next.status !== "current"
      || next.effectiveFrom !== input.effectiveFrom || next.effectiveTo != null
      || !isValidPlanSnapshot(next.planSnapshot, input.type)
      || !Number.isInteger(next.templateVersion) || next.templateVersion < 1) {
      throw new Error("La operación de transición de asignación no es válida.");
    }

    const isPersonalized = typeof next.sourceTemplateId === "string" && Boolean(next.sourceTemplateId);
    const isDirect = typeof next.templateId === "string" && Boolean(next.templateId);
    if (isPersonalized === isDirect) {
      throw new Error("La asignación debe ser directa o personalizada, pero no ambas.");
    }

    const assignments = getCollection("planAssignments");
    const patientRef = doc(firestore, getCollection("patients"), input.patientId);
    const slotRef = doc(firestore, assignments, assignmentSlotId(input.patientId, input.type));
    const nextRef = doc(firestore, assignments, next.id);
    const sourceTemplateId = isPersonalized ? next.sourceTemplateId : next.templateId;
    const templateRef = doc(firestore, getCollection("planTemplates"), sourceTemplateId);

    return runTransaction(firestore, async transaction => {
      const [patientSnapshot, slotSnapshot, nextSnapshot, templateSnapshot] = await Promise.all([
        transaction.get(patientRef),
        transaction.get(slotRef),
        transaction.get(nextRef),
        transaction.get(templateRef)
      ]);
      const slot = slotSnapshot.exists() ? slotSnapshot.data() : null;
      const currentId = slot?.currentAssignmentId || null;
      const nextRecord = nextSnapshot.exists() ? nextSnapshot.data() : null;

      if (!patientSnapshot.exists() || patientSnapshot.data().ownerUid !== ownerUid) {
        throw new Error("No se encontró un paciente de esta cuenta.");
      }
      if (slot && (slot.recordKind !== "assignment-slot" || slot.ownerUid !== ownerUid
        || slot.patientId !== input.patientId || slot.type !== input.type)) {
        throw new Error("El registro de asignación vigente no es válido.");
      }
      if (nextRecord?.ownerUid === ownerUid
        && nextRecord.operationId === operation.operationId
        && slot?.currentAssignmentId === next.id) {
        return {
          operationId: operation.operationId,
          entityId: operation.entityId,
          newVersion: nextRecord.version,
          serverUpdatedAt: Date.now()
        };
      }
      if (!templateSnapshot.exists() || templateSnapshot.data().ownerUid !== ownerUid
        || templateSnapshot.data().type !== input.type) {
        throw new Error("No se encontró una plantilla de este tipo en esta cuenta.");
      }
      if (nextSnapshot.exists()) {
        throw assignmentConflict(operation, currentId, nextRecord);
      }

      let currentRef = null;
      let current = null;
      if (currentId) {
        currentRef = doc(firestore, assignments, currentId);
        const currentSnapshot = await transaction.get(currentRef);
        if (!currentSnapshot.exists()) {
          throw new Error("No se encontró la asignación vigente indicada por el registro de control.");
        }
        current = currentSnapshot.data();
        if (current.ownerUid !== ownerUid || current.patientId !== input.patientId
          || current.type !== input.type || current.status !== "current") {
          throw new Error("La asignación vigente no coincide con el paciente y tipo.");
        }
        if (input.effectiveFrom < current.effectiveFrom) {
          throw new Error("La nueva asignación no puede comenzar antes de la vigente.");
        }
      }

      if (Object.prototype.hasOwnProperty.call(input, "expectedCurrentId")
        && input.expectedCurrentId !== undefined && input.expectedCurrentId !== currentId) {
        throw assignmentConflict(operation, currentId, current);
      }

      const template = templateSnapshot.data();
      if (isDirect && (template.status !== "active" || template.version !== next.templateVersion)) {
        throw new Error("La plantilla directa debe estar activa y coincidir con su versión actual.");
      }

      if (currentRef) {
        transaction.update(currentRef, {
          status: "ended",
          effectiveTo: input.effectiveFrom,
          version: Number(current.version || 0) + 1,
          updatedAt: serverTimestamp()
        });
      }
      transaction.set(nextRef, {
        ...next,
        ownerUid,
        ...(isDirect ? { planSnapshot: template.snapshot } : {}),
        operationId: operation.operationId,
        version: 1,
        updatedAt: serverTimestamp()
      });
      transaction.set(slotRef, {
        recordKind: "assignment-slot",
        ownerUid,
        patientId: input.patientId,
        type: input.type,
        currentAssignmentId: next.id,
        operationId: operation.operationId,
        updatedAt: serverTimestamp()
      });

      return {
        operationId: operation.operationId,
        entityId: operation.entityId,
        newVersion: 1,
        serverUpdatedAt: Date.now()
      };
    });
  }

  async function syncOperation(ownerUid, operation) {
    if (!firestore) throw new Error("Firebase no está configurado.");
    if (!ownerUid) throw new Error("Se requiere una cuenta autenticada para sincronizar.");
    if (operation.entityType === "patients" && operation.action === "delete-cascade") {
      return syncPatientCascadeDelete(ownerUid, operation);
    }
    if (operation.entityType === "planTemplates") {
      return syncPlanTemplate(ownerUid, operation);
    }
    if (operation.entityType === "planAssignments") {
      if (operation.action === "end") return syncPlanAssignmentEnd(ownerUid, operation);
      return syncPlanAssignmentTransition(ownerUid, operation);
    }
    if (operation.entityType === "planTemplates" && operation.action === "delete") {
      throw new Error("Las plantillas no se borran; archívalas en su lugar.");
    }
    const collectionName = getCollection(operation.entityType);
    const recordRef = doc(firestore, collectionName, operation.entityId);

    return runTransaction(firestore, async transaction => {
      const snapshot = await transaction.get(recordRef);
      const current = snapshot.data();
      const payload = {
        ...operation.payload,
        ...(operation.entityType === "followups" && operation.action === "create"
          ? { measurements: operation.payload?.measurements || {} }
          : {}),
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
