import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import { connectAuthEmulator, createUserWithEmailAndPassword } from "firebase/auth";
import { connectFirestoreEmulator } from "firebase/firestore";

process.env.VITE_FIREBASE_API_KEY = "demo-key";
process.env.VITE_FIREBASE_AUTH_DOMAIN = "demo-phase4.firebaseapp.com";
process.env.VITE_FIREBASE_PROJECT_ID = "demo-phase4";
process.env.VITE_FIREBASE_STORAGE_BUCKET = "demo-phase4.appspot.com";
process.env.VITE_FIREBASE_MESSAGING_SENDER_ID = "123456";
process.env.VITE_FIREBASE_APP_ID = "1:123456:web:demo";

const server = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)),
  server: { middlewareMode: true },
  appType: "custom"
});

try {
  const firebaseConfig = await server.ssrLoadModule("/src/firebase/config.js");
  connectAuthEmulator(firebaseConfig.auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(firebaseConfig.db, "127.0.0.1", 8080);
  await createUserWithEmailAndPassword(firebaseConfig.auth, "phase4@example.com", "password123");
  const syncModule = await server.ssrLoadModule("/src/sync/firestoreSyncAdapter.js");
  const adapter = syncModule.createFirestoreSyncAdapter({ firestore: firebaseConfig.db });
  const ownerUid = firebaseConfig.auth.currentUser.uid;

  const createMerge = {
    operationId: "merge-create",
    entityType: "patients",
    entityId: "merge-patient",
    action: "create",
    payload: { name: "Base", email: "" },
    baseVersion: 0,
    baseValue: null
  };
  await adapter.syncOperation(ownerUid, createMerge);
  await adapter.syncOperation(ownerUid, {
    operationId: "merge-server",
    entityType: "patients",
    entityId: "merge-patient",
    action: "update",
    payload: { email: "server@example.test" },
    baseVersion: 1,
    baseValue: { name: "Base", email: "" }
  });
  await adapter.syncOperation(ownerUid, {
    operationId: "merge-local",
    entityType: "patients",
    entityId: "merge-patient",
    action: "update",
    payload: { name: "Local" },
    baseVersion: 1,
    baseValue: { name: "Base", email: "" }
  });

  const createConflict = {
    operationId: "conflict-create",
    entityType: "patients",
    entityId: "conflict-patient",
    action: "create",
    payload: { name: "Base" },
    baseVersion: 0,
    baseValue: null
  };
  await adapter.syncOperation(ownerUid, createConflict);
  await adapter.syncOperation(ownerUid, {
    operationId: "conflict-server",
    entityType: "patients",
    entityId: "conflict-patient",
    action: "update",
    payload: { name: "Servidor" },
    baseVersion: 1,
    baseValue: { name: "Base" }
  });

  let conflict;
  try {
    await adapter.syncOperation(ownerUid, {
      operationId: "conflict-local",
      entityType: "patients",
      entityId: "conflict-patient",
      action: "update",
      payload: { name: "Local" },
      baseVersion: 1,
      baseValue: { name: "Base" }
    });
  } catch (error) {
    conflict = error;
  }
  if (conflict?.code !== "sync/conflict" || !conflict.conflict.conflictFields.name) {
    throw new Error("No se detectó el conflicto por campo.");
  }

  const response = await fetch(
    "http://127.0.0.1:8080/v1/projects/demo-phase4/databases/(default)/documents/patients/merge-patient"
  );
  if (!response.ok) throw new Error(`Firestore emulator: ${response.status}`);
  const document = await response.json();
  const name = document.fields.name.stringValue;
  const email = document.fields.email.stringValue;
  if (name !== "Local" || email !== "server@example.test") {
    throw new Error(`Fusión incorrecta: name=${name}, email=${email}`);
  }
  console.log("fase 4 OK: fusión por campo y conflicto por campo verificados");
  process.exit(0);
} finally {
  await server.close();
}
