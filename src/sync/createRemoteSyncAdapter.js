export function createRemoteSyncAdapter({ dataSync, photoSync }) {
  if (!dataSync || !photoSync) {
    throw new Error("Se requieren sincronizadores de datos y fotos.");
  }

  async function syncOperation(ownerUid, operation) {
    if (operation.entityType === "photos") {
      return photoSync.syncOperation(ownerUid, operation);
    }
    return dataSync.syncOperation(ownerUid, operation);
  }

  return Object.freeze({ syncOperation });
}
