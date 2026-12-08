import { createClient } from "@supabase/supabase-js";
import { auth } from "../firebase/config.js";

const BUCKET = "patient-images";
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const FILE_EXTENSIONS = Object.freeze({
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp"
});
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const patientPhotoStorageConfigured = Boolean(supabaseUrl && supabasePublishableKey && auth);

const supabase = patientPhotoStorageConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      accessToken: async () => auth.currentUser?.getIdToken() ?? null
    })
  : null;

function requireSupabase(ownerUid) {
  if (!supabase) {
    throw new Error("Configura VITE_SUPABASE_URL y VITE_SUPABASE_PUBLISHABLE_KEY para habilitar las fotos.");
  }
  if (!ownerUid || auth.currentUser?.uid !== ownerUid) {
    throw new Error("La sesión actual no puede acceder a las fotos de esta cuenta.");
  }
  return supabase;
}

function requirePatientPhotoPath(ownerUid, patientId, path) {
  const expectedPrefix = `${ownerUid}/${patientId}/`;
  const filename = typeof path === "string" ? path.slice(expectedPrefix.length) : "";
  if (!filename || !path.startsWith(expectedPrefix) || filename.includes("/")) {
    throw new Error("La ruta de la foto no corresponde a este paciente.");
  }
}

export async function uploadPatientPhoto(ownerUid, patientId, file) {
  const client = requireSupabase(ownerUid);
  const extension = FILE_EXTENSIONS[file?.type];
  if (!extension) throw new Error("Elige una imagen JPG, PNG o WebP.");
  if (file.size === 0) throw new Error("La imagen está vacía.");
  if (file.size > MAX_FILE_SIZE) throw new Error("La imagen debe pesar 5 MB o menos.");
  if (!patientId) throw new Error("No se encontró el paciente al que pertenece esta foto.");

  const path = `${ownerUid}/${patientId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await client.storage.from(BUCKET).upload(path, file, {
    contentType: file.type,
    upsert: false
  });
  if (error) throw error;
  return path;
}

export async function createPatientPhotoSignedUrl(ownerUid, patientId, path) {
  const client = requireSupabase(ownerUid);
  requirePatientPhotoPath(ownerUid, patientId, path);
  const { data, error } = await client.storage.from(BUCKET).createSignedUrl(path, 60 * 60);
  if (error) throw error;
  return data.signedUrl;
}

export async function deletePatientPhoto(ownerUid, patientId, path) {
  const client = requireSupabase(ownerUid);
  requirePatientPhotoPath(ownerUid, patientId, path);
  const { error } = await client.storage.from(BUCKET).remove([path]);
  if (error) throw error;
}
