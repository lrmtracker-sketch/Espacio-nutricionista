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

  async function savePlanTemplate(ownerUid, template, expectedVersion) {
    if (typeof localData.savePlanTemplate !== "function") {
      throw new Error("El adaptador local no admite guardar plantillas de planes.");
    }
    return localData.savePlanTemplate(ownerUid, template, expectedVersion);
  }

  async function setPlanTemplateStatus(ownerUid, templateId, status) {
    if (typeof localData.setPlanTemplateStatus !== "function") {
      throw new Error("El adaptador local no admite cambiar el estado de plantillas.");
    }
    return localData.setPlanTemplateStatus(ownerUid, templateId, status);
  }

  async function transitionPlanAssignment(ownerUid, input) {
    if (typeof localData.transitionPlanAssignment !== "function") {
      throw new Error("El adaptador local no admite transiciones de asignaciones.");
    }
    return localData.transitionPlanAssignment(ownerUid, input);
  }

  async function endPlanAssignment(ownerUid, patientId, type, expectedCurrentId, effectiveTo) {
    if (typeof localData.endPlanAssignment !== "function") {
      throw new Error("El adaptador local no admite terminar asignaciones.");
    }
    return localData.endPlanAssignment(ownerUid, patientId, type, expectedCurrentId, effectiveTo);
  }

  async function deletePatientCascade(ownerUid, patientId, effectiveTo) {
    if (typeof localData.deletePatientCascade !== "function") {
      throw new Error("El adaptador local no admite borrar pacientes con sus datos relacionados.");
    }
    return localData.deletePatientCascade(ownerUid, patientId, effectiveTo);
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
    savePlanTemplate,
    setPlanTemplateStatus,
    transitionPlanAssignment,
    endPlanAssignment,
    deletePatientCascade,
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
