import { Capacitor, registerPlugin } from "@capacitor/core";
import { firebaseConfig } from "../firebase/config.js";

const NativeSync = registerPlugin("NativeSync");
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || "";
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";

function nativeConfig() {
  return {
    firebaseConfig,
    supabaseUrl,
    supabasePublishableKey
  };
}

export async function authenticateNative(email, password) {
  if (!Capacitor.isNativePlatform()) return;
  await NativeSync.authenticate({ ...nativeConfig(), email, password });
}

export async function signOutNative() {
  if (!Capacitor.isNativePlatform()) return;
  await NativeSync.signOut();
}

export async function scheduleNativeSync() {
  if (!Capacitor.isNativePlatform()) return;
  await NativeSync.schedulePeriodicSync(nativeConfig());
}

export async function requestNativeSync() {
  if (!Capacitor.isNativePlatform()) return;
  await NativeSync.enqueueSync(nativeConfig());
}
