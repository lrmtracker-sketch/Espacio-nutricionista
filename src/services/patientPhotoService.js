import { Capacitor } from "@capacitor/core";
import { createClient } from "@supabase/supabase-js";
import { auth } from "../firebase/config.js";
import { createPatientPhotoStorage } from "../photos/createPatientPhotoStorage.js";
import { createR2PhotoClient } from "../photos/createR2PhotoClient.js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const workerUrl = import.meta.env.VITE_PHOTO_WORKER_URL;

const supabase = supabaseUrl && supabasePublishableKey && auth
  ? createClient(supabaseUrl, supabasePublishableKey, {
      accessToken: async () => auth.currentUser?.getIdToken() ?? null
    })
  : null;

const r2Client = workerUrl && auth
  ? createR2PhotoClient({
      workerUrl,
      getIdToken: async () => {
        const user = auth.currentUser;
        if (!user) throw new Error("Inicia sesión para acceder a las fotos.");
        return user.getIdToken();
      }
    })
  : null;

const photoStorage = createPatientPhotoStorage({
  auth,
  supabase,
  r2Client,
  isNativePlatform: () => Capacitor.isNativePlatform()
});

export const patientPhotoStorageConfigured = photoStorage.patientPhotoStorageConfigured;
export const uploadPatientPhoto = photoStorage.uploadPatientPhoto;
export const createPatientPhotoSignedUrl = photoStorage.createPatientPhotoSignedUrl;
export const deletePatientPhoto = photoStorage.deletePatientPhoto;
