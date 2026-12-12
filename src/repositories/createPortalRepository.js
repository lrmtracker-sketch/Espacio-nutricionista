export function createPortalRepository({
  portalData,
  photoStorage,
  syncEngine,
  requestBackgroundSync = async () => {},
  onBackgroundSyncError = console.error
}) {
  if (!portalData || !photoStorage) {
    throw new Error("Se requieren adaptadores de datos y fotos.");
  }

  async function scheduleBackgroundSync() {
    try {
      await requestBackgroundSync();
    } catch (error) {
      onBackgroundSyncError("No se pudo programar la sincronización Android:", error);
    }
  }

  async function commitChanges(ownerUid, changes) {
    const result = await portalData.commitPortalChanges(ownerUid, changes);
    await scheduleBackgroundSync();
    return result;
  }

  return Object.freeze({
    getWorkspace(ownerUid) {
      return portalData.loadPortalData(ownerUid);
    },

    async getPatients(ownerUid) {
      const workspace = await portalData.loadPortalData(ownerUid);
      return workspace.patients;
    },

    ensureProfile(user, displayName) {
      return portalData.ensureUserProfile(user, displayName);
    },

    newRecordId(type) {
      return portalData.newRecordId(type);
    },

    commitChanges(ownerUid, changes) {
      return commitChanges(ownerUid, changes);
    },

    savePatient(ownerUid, patient) {
      return commitChanges(ownerUid, {
        create: [{ type: "patients", id: patient.id, data: patient }]
      });
    },

    saveConsultation(ownerUid, consultation, additionalCreates = []) {
      return commitChanges(ownerUid, {
        create: [
          ...additionalCreates,
          { type: "followups", id: consultation.id, data: consultation }
        ]
      });
    },

    async seedDemo(ownerUid) {
      const result = await portalData.seedDemoWorkspace(ownerUid);
      await scheduleBackgroundSync();
      return result;
    },

    async addDemoLibrary(ownerUid) {
      const result = await portalData.addDemoLibraryExamples(ownerUid);
      await scheduleBackgroundSync();
      return result;
    },

    async uploadPhoto(ownerUid, patientId, file, followupId, caption) {
      let result;
      if (followupId == null && caption == null) {
        result = await photoStorage.uploadPatientPhoto(ownerUid, patientId, file);
      } else {
        result = await photoStorage.uploadPatientPhoto(
          ownerUid,
          patientId,
          file,
          followupId,
          caption
        );
      }
      await scheduleBackgroundSync();
      return result;
    },

    async capturePhoto(ownerUid, patientId, followupId, caption) {
      const result = await photoStorage.capturePhoto(ownerUid, patientId, followupId, caption);
      await scheduleBackgroundSync();
      return result;
    },

    createPhotoSignedUrl(ownerUid, patientId, path) {
      return photoStorage.createPatientPhotoSignedUrl(ownerUid, patientId, path);
    },

    deletePhoto(ownerUid, patientId, path) {
      return photoStorage.deletePatientPhoto(ownerUid, patientId, path);
    },

    syncPending(ownerUid) {
      if (!syncEngine) throw new Error("El motor de sincronización no está disponible.");
      return syncEngine.syncPending(ownerUid);
    },

    getConflicts(ownerUid) {
      return portalData.getConflicts(ownerUid);
    },

    async resolveConflict(ownerUid, operationId, resolution) {
      await portalData.resolveConflict(ownerUid, operationId, resolution);
      await scheduleBackgroundSync();
      if (!syncEngine) throw new Error("El motor de sincronización no está disponible.");
      return syncEngine.syncPending(ownerUid);
    },

    clearLocalData(ownerUid) {
      return portalData.clearLocalData(ownerUid);
    },

    get photoStorageConfigured() {
      return photoStorage.patientPhotoStorageConfigured;
    }
  });
}
