import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase/config.js";

export function createPhotoSyncAdapter({
  localData,
  remoteStorage,
  firestore = db
}) {
  if (!localData || !remoteStorage) {
    throw new Error("Se requieren adaptadores local y remoto para fotos.");
  }

  async function syncOperation(ownerUid, operation) {
    if (!firestore) throw new Error("Firebase no está configurado.");
    const photo = await localData.getPhoto(ownerUid, operation.entityId);
    if (!photo) throw new Error("No se encontró la foto local pendiente.");
    const file = await localData.getPhotoBlob(ownerUid, operation.entityId);
    if (!file) throw new Error("No se pudo leer la foto local pendiente.");
    const remotePath = await remoteStorage.uploadPatientPhoto(
      ownerUid,
      operation.payload.patientId,
      file,
      operation.operationId
    );
    const remoteUrl = await remoteStorage.createPatientPhotoSignedUrl(
      ownerUid,
      operation.payload.patientId,
      remotePath
    );

    const collectionName = operation.payload.followupId ? "appointments" : "patients";
    const entityId = operation.payload.followupId || operation.payload.patientId;
    const recordRef = doc(firestore, collectionName, entityId);
    await runTransaction(firestore, async transaction => {
      const snapshot = await transaction.get(recordRef);
      const current = snapshot.data() || {};
      const operationIds = current.photoOperationIds || [];
      if (operationIds.includes(operation.operationId)) return;

      if (operation.payload.followupId) {
        transaction.set(recordRef, {
          progressPhotos: [
            ...(current.progressPhotos || []),
            {
              id: operation.payload.photoId,
              path: remotePath,
              caption: operation.payload.caption || ""
            }
          ],
          photoOperationIds: [...operationIds, operation.operationId],
          ownerUid,
          updatedAt: serverTimestamp()
        }, { merge: true });
      } else {
        transaction.set(recordRef, {
          photoPath: remotePath,
          photoOperationIds: [...operationIds, operation.operationId],
          ownerUid,
          updatedAt: serverTimestamp()
        }, { merge: true });
      }
    });

    await localData.markPhotoUploaded(
      ownerUid,
      operation.payload.photoId,
      remotePath,
      remoteUrl
    );
    return {
      operationId: operation.operationId,
      remotePath,
      remoteUrl
    };
  }

  return Object.freeze({ syncOperation });
}
