import {
  addDemoLibraryExamples,
  commitPortalChanges,
  ensureUserProfile,
  loadPortalData,
  newRecordId,
  seedDemoWorkspace
} from "../services/portalDataService.js";
import {
  createPatientPhotoSignedUrl,
  deletePatientPhoto,
  patientPhotoStorageConfigured,
  uploadPatientPhoto
} from "../services/patientPhotoService.js";
import { selectLocalPortalData } from "../local/selectLocalPortalData.js";
import { createLocalFirstPortalData } from "../local/createLocalFirstPortalData.js";
import { createPortalRepository } from "./createPortalRepository.js";
import { createSyncEngine } from "../sync/createSyncEngine.js";
import { createFirestoreSyncAdapter } from "../sync/firestoreSyncAdapter.js";
import { createRemoteSyncAdapter } from "../sync/createRemoteSyncAdapter.js";
import { createLocalFirstPhotoStorage } from "../photos/createLocalFirstPhotoStorage.js";
import { createCapacitorPhotoCapture } from "../photos/createCapacitorPhotoCapture.js";
import { createPhotoSyncAdapter } from "../photos/createPhotoSyncAdapter.js";
import { requestNativeSync } from "../sync/nativeBackgroundSync.js";

const remotePortalData = {
  loadPortalData,
  ensureUserProfile,
  newRecordId,
  commitPortalChanges,
  seedDemoWorkspace,
  addDemoLibraryExamples
};

const localPortalData = selectLocalPortalData();
const localFirstPortalData = createLocalFirstPortalData({
  localData: localPortalData,
  remoteData: remotePortalData
});
const remotePhotoStorage = {
  patientPhotoStorageConfigured,
  uploadPatientPhoto,
  createPatientPhotoSignedUrl,
  deletePatientPhoto
};
const capturePhotoAdapter = createCapacitorPhotoCapture({
  localData: localPortalData
});
const localFirstPhotoStorage = createLocalFirstPhotoStorage({
  localData: localPortalData,
  remoteStorage: remotePhotoStorage,
  capturePhotoAdapter
});
const dataSync = createFirestoreSyncAdapter();
const photoSync = createPhotoSyncAdapter({
  localData: localPortalData,
  remoteStorage: remotePhotoStorage
});
const remoteSync = createRemoteSyncAdapter({ dataSync, photoSync });
const syncEngine = createSyncEngine({
  localData: localPortalData,
  remoteSync
});

export const portalRepository = createPortalRepository({
  portalData: localFirstPortalData,
  syncEngine,
  photoStorage: localFirstPhotoStorage,
  requestBackgroundSync: requestNativeSync
});
