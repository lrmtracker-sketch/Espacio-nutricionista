import { compressImage } from "./compressImage.js";

export function createLocalFirstPhotoStorage({
  localData,
  remoteStorage,
  capturePhotoAdapter,
  onRemoteError = console.error
}) {
  if (!localData || !remoteStorage) {
    throw new Error("Se requieren adaptadores local y remoto de fotos.");
  }

  async function runRemote(operation) {
    try {
      return await operation();
    } catch (error) {
      onRemoteError("No se pudo actualizar el almacenamiento remoto de fotos:", error);
      return null;
    }
  }

  async function uploadPatientPhoto(ownerUid, patientId, file, followupId = "", caption = "") {
    const compressed = await compressImage(file);
    const photo = await localData.savePhoto(
      ownerUid,
      patientId,
      compressed,
      followupId,
      caption
    );
    return photo.id;
  }

  async function createPatientPhotoSignedUrl(ownerUid, patientId, path) {
    const localUrl = await localData.getPhotoUrl(ownerUid, patientId, path);
    if (localUrl) return localUrl;
    return remoteStorage.createPatientPhotoSignedUrl(ownerUid, patientId, path);
  }

  async function deletePatientPhoto(ownerUid, patientId, path) {
    await localData.deletePhoto(ownerUid, patientId, path);
    await runRemote(() =>
      remoteStorage.deletePatientPhoto(ownerUid, patientId, path)
    );
  }

  async function capturePhoto(ownerUid, patientId, followupId = "", caption = "") {
    if (!capturePhotoAdapter) {
      throw new Error("La cámara no está disponible en este dispositivo.");
    }
    return capturePhotoAdapter.capturePhoto(
      ownerUid,
      patientId,
      followupId,
      caption
    );
  }

  return Object.freeze({
    patientPhotoStorageConfigured: remoteStorage.patientPhotoStorageConfigured,
    uploadPatientPhoto,
    createPatientPhotoSignedUrl,
    deletePatientPhoto,
    capturePhoto
  });
}
