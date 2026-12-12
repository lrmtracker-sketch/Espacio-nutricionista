import { initializeApp } from "firebase/app";
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword
} from "firebase/auth";
import {
  connectFirestoreEmulator,
  doc,
  getFirestore,
  runTransaction,
  serverTimestamp
} from "firebase/firestore";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

let auth;
let db;

function initializeFirebase() {
  if (auth && db) return { auth, db };
  if (!Object.values(firebaseConfig).every(Boolean)) {
    throw new Error("Configura las variables VITE_FIREBASE_* para el prototipo.");
  }

  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);

  const authHost = import.meta.env.VITE_AUTH_EMULATOR_HOST;
  const firestoreHost = import.meta.env.VITE_FIRESTORE_EMULATOR_HOST;
  if (authHost) connectAuthEmulator(auth, `http://${authHost}:9099`, { disableWarnings: true });
  if (firestoreHost) connectFirestoreEmulator(db, firestoreHost, 8080);
  return { auth, db };
}

export async function signIn(email, password) {
  const firebase = initializeFirebase();
  try {
    return await signInWithEmailAndPassword(firebase.auth, email, password);
  } catch (error) {
    if (error.code !== "auth/user-not-found") throw error;
    return createUserWithEmailAndPassword(firebase.auth, email, password);
  }
}

export async function syncPhotoOperation(operation) {
  const firebase = initializeFirebase();
  const uid = firebase.auth.currentUser?.uid;
  if (!uid) throw new Error("Inicia sesión antes de sincronizar.");

  const patientRef = doc(firebase.db, "patients", operation.entityId);
  await runTransaction(firebase.db, async transaction => {
    const snapshot = await transaction.get(patientRef);
    const current = snapshot.data();
    if (snapshot.exists() && current.ownerUid !== uid) {
      throw new Error("El registro no pertenece a la cuenta actual.");
    }
    if (current?.operationId === operation.id) return;

    transaction.set(patientRef, {
      ownerUid: uid,
      prototypePhotoPath: operation.localPath,
      operationId: operation.id,
      version: (current?.version || 0) + 1,
      updatedAt: serverTimestamp()
    }, { merge: true });
  });
}
