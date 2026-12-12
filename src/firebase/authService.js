import {
  signInWithEmailAndPassword,
  signOut
} from "firebase/auth";
import { Capacitor } from "@capacitor/core";
import { auth } from "./config.js";
import {
  authenticateNative,
  requestNativeSync,
  scheduleNativeSync,
  signOutNative
} from "../sync/nativeBackgroundSync.js";
import { createSignIn } from "./createSignIn.js";

function requireAuth() {
  if (!auth) throw new Error("Firebase Authentication no está configurado.");
  return auth;
}

export const signIn = createSignIn({
  auth,
  signInWithEmailAndPassword,
  isNativePlatform: () => Capacitor.isNativePlatform(),
  authenticateNative,
  scheduleNativeSync,
  requestNativeSync,
  signOutNative
});

export async function signOutUser() {
  await signOut(requireAuth());
  if (Capacitor.isNativePlatform()) await signOutNative();
}

export function getAuthErrorMessage(error) {
  const nestedErrors = error instanceof AggregateError ? error.errors : [];
  const sourceError = nestedErrors.find(item => item?.code) || error;
  const messages = {
    "auth/invalid-email": "El correo electrónico no tiene un formato válido.",
    "auth/invalid-credential": "Correo o contraseña incorrectos.",
    "auth/invalid-login-credentials": "Correo o contraseña incorrectos.",
    "auth/wrong-password": "Correo o contraseña incorrectos.",
    "auth/user-not-found": "Correo o contraseña incorrectos.",
    "auth/user-disabled": "Esta cuenta está desactivada.",
    "auth/operation-not-allowed": "El acceso con correo y contraseña no está habilitado. Contacta al administrador.",
    "auth/configuration-not-found": "El acceso no está configurado correctamente. Contacta al administrador.",
    "auth/too-many-requests": "Demasiados intentos. Espera un momento e inténtalo de nuevo.",
    "auth/network-request-failed": "No se pudo conectar. Revisa tu conexión."
  };
  return messages[sourceError?.code] || "No se pudo completar la autenticación. Inténtalo de nuevo.";
}
