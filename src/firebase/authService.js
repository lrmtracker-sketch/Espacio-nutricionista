import {
  signInWithEmailAndPassword,
  signOut
} from "firebase/auth";
import { auth } from "./config.js";

function requireAuth() {
  if (!auth) throw new Error("Firebase Authentication no está configurado.");
  return auth;
}

export async function signIn(email, password) {
  const credentials = await signInWithEmailAndPassword(requireAuth(), email, password);
  return credentials.user;
}

export async function signOutUser() {
  await signOut(requireAuth());
}

export function getAuthErrorMessage(error) {
  const messages = {
    "auth/invalid-email": "El correo electrónico no tiene un formato válido.",
    "auth/invalid-credential": "Correo o contraseña incorrectos.",
    "auth/user-disabled": "Esta cuenta está desactivada.",
    "auth/operation-not-allowed": "Activa el método Email/Password en Firebase Authentication.",
    "auth/configuration-not-found": "Configura Firebase Authentication para este proyecto.",
    "auth/too-many-requests": "Demasiados intentos. Espera un momento e inténtalo de nuevo.",
    "auth/network-request-failed": "No se pudo conectar con Firebase. Revisa tu conexión."
  };
  return messages[error.code] || "No se pudo completar la autenticación. Inténtalo de nuevo.";
}
