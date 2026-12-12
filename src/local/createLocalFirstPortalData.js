export function createLocalFirstPortalData({
  localData,
  remoteData,
  onRemoteError = console.error
}) {
  if (!localData || !remoteData) {
    throw new Error("Se requieren adaptadores local y remoto.");
  }

  async function runRemote(operation, fallback) {
    try {
      return await operation();
    } catch (error) {
      onRemoteError("No se pudo sincronizar con el servidor:", error);
      return fallback;
    }
  }

  async function loadPortalData(ownerUid) {
    const local = await localData.loadPortalData(ownerUid);
    if (local.initialized) return local;

    const remote = await remoteData.loadPortalData(ownerUid);
    await localData.replaceWorkspace(ownerUid, remote);
    return remote;
  }

  async function commitPortalChanges(ownerUid, changes) {
    await localData.commitPortalChanges(ownerUid, changes);
    return { localSaved: true, remoteSynced: false };
  }

  async function ensureUserProfile(user, displayName) {
    return remoteData.ensureUserProfile(user, displayName);
  }

  async function seedDemoWorkspace(ownerUid) {
    const local = await localData.seedDemoWorkspace(ownerUid);
    await runRemote(
      () => remoteData.seedDemoWorkspace(ownerUid),
      undefined
    );
    return local;
  }

  async function addDemoLibraryExamples(ownerUid) {
    const local = await localData.addDemoLibraryExamples(ownerUid);
    await runRemote(
      () => remoteData.addDemoLibraryExamples(ownerUid),
      undefined
    );
    return local;
  }

  return Object.freeze({
    loadPortalData,
    commitPortalChanges,
    ensureUserProfile,
    seedDemoWorkspace,
    addDemoLibraryExamples,
    getConflicts: ownerUid => localData.getConflicts(ownerUid),
    resolveConflict: (ownerUid, operationId, resolution) =>
      localData.resolveConflict(ownerUid, operationId, resolution),
    clearLocalData: ownerUid => localData.clearLocalData(ownerUid),
    newRecordId: type => localData.newRecordId(type)
  });
}
