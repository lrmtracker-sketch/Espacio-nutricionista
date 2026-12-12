import { isR2PhotoPath } from "./createR2PhotoClient.js";

const BUCKET = "patient-images";
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const FILE_EXTENSIONS = Object.freeze({
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp"
});

export function createPatientPhotoStorage({
  auth,
  supabase,
  r2Client = null,
  isNativePlatform = () => false
}) {
  function requireUser(ownerUid) {
    const user = auth?.currentUser;
    if (!user || !ownerUid || user.uid !== ownerUid) {
      throw new Error("La sesión actual no puede acceder a las fotos de esta cuenta.");
    }
    return user;
  }

  function requireSupabase(ownerUid) {
    requireUser(ownerUid);
    if (!supabase) {
      throw new Error("No hay almacenamiento Supabase de respaldo configurado.");
    }
    return supabase;
  }

  function requireR2(ownerUid, patientId, path) {
    requireUser(ownerUid);
    if (!r2Client) throw new Error("El Worker de fotos R2 no está configurado.");
    if (!path.startsWith(`r2/${ownerUid}/${patientId}/`)) {
      throw new Error("La ruta de la foto no corresponde a esta cuenta y paciente.");
    }
    return r2Client;
  }

  function requireSupabasePhotoPath(ownerUid, patientId, path) {
    const expectedPrefix = `${ownerUid}/${patientId}/`;
    const filename = typeof path === "string" ? path.slice(expectedPrefix.length) : "";
    if (!filename || !path.startsWith(expectedPrefix) || filename.includes("/")) {
      throw new Error("La ruta de la foto no corresponde a este paciente.");
    }
  }

  function validateUpload(ownerUid, patientId, file) {
    requireUser(ownerUid);
    const extension = FILE_EXTENSIONS[file?.type];
    if (!extension) throw new Error("Elige una imagen JPG, PNG o WebP.");
    if (file.size === 0) throw new Error("La imagen está vacía.");
    if (file.size > MAX_FILE_SIZE) throw new Error("La imagen debe pesar 5 MB o menos.");
    if (!patientId) throw new Error("No se encontró el paciente al que pertenece esta foto.");
    return extension;
  }

  async function uploadWithSupabase(ownerUid, patientId, file, operationId, extension) {
    const client = requireSupabase(ownerUid);
    const path = `${ownerUid}/${patientId}/${operationId}.${extension}`;
    const { error } = await client.storage.from(BUCKET).upload(path, file, {
      contentType: file.type,
      upsert: false
    });
    if (error) {
      const alreadyExists = error.statusCode === "23505"
        || /already exists|duplicate/i.test(error.message || "");
      if (!alreadyExists) throw error;
    }
    return path;
  }

  async function uploadPatientPhoto(
    ownerUid,
    patientId,
    file,
    operationId = crypto.randomUUID()
  ) {
    const extension = validateUpload(ownerUid, patientId, file);
    if (r2Client && !isNativePlatform()) {
      try {
        return await r2Client.uploadPatientPhoto(ownerUid, patientId, file, operationId);
      } catch (error) {
        if (!error?.fallbackToSupabase || !supabase) throw error;
      }
    }
    return uploadWithSupabase(ownerUid, patientId, file, operationId, extension);
  }

  async function createPatientPhotoSignedUrl(ownerUid, patientId, path) {
    if (isR2PhotoPath(path)) {
      return requireR2(ownerUid, patientId, path)
        .createPatientPhotoSignedUrl(ownerUid, patientId, path);
    }
    const client = requireSupabase(ownerUid);
    requireSupabasePhotoPath(ownerUid, patientId, path);
    const { data, error } = await client.storage.from(BUCKET).createSignedUrl(path, 60 * 60);
    if (error) throw error;
    return data.signedUrl;
  }

  async function deletePatientPhoto(ownerUid, patientId, path) {
    if (isR2PhotoPath(path)) {
      await requireR2(ownerUid, patientId, path)
        .deletePatientPhoto(ownerUid, patientId, path);
      return;
    }
    const client = requireSupabase(ownerUid);
    requireSupabasePhotoPath(ownerUid, patientId, path);
    const { error } = await client.storage.from(BUCKET).remove([path]);
    if (error) throw error;
  }

  return Object.freeze({
    get patientPhotoStorageConfigured() {
      return Boolean(auth && (supabase || (r2Client && !isNativePlatform())));
    },
    uploadPatientPhoto,
    createPatientPhotoSignedUrl,
    deletePatientPhoto
  });
}
