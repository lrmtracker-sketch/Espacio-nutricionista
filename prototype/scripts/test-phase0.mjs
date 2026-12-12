import { createServer } from "vite";
import { fileURLToPath } from "node:url";

process.env.VITE_FIREBASE_API_KEY = "demo-key";
process.env.VITE_FIREBASE_AUTH_DOMAIN = "demo-espace.firebaseapp.com";
process.env.VITE_FIREBASE_PROJECT_ID = "demo-espace";
process.env.VITE_FIREBASE_STORAGE_BUCKET = "demo-espace.appspot.com";
process.env.VITE_FIREBASE_MESSAGING_SENDER_ID = "123456";
process.env.VITE_FIREBASE_APP_ID = "1:123456:web:demo";
process.env.VITE_AUTH_EMULATOR_HOST = "127.0.0.1";
process.env.VITE_FIRESTORE_EMULATOR_HOST = "127.0.0.1";

const server = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)),
  server: { middlewareMode: true },
  appType: "custom"
});

try {
  const firebase = await server.ssrLoadModule("/src/firebase.js");
  await firebase.signIn("phase0@example.com", "password123");

  const operation = {
    id: "phase0-operation",
    entityId: "phase0-patient",
    localPath: "photos/phase0.jpg"
  };
  await firebase.syncPhotoOperation(operation);
  await firebase.syncPhotoOperation(operation);

  const response = await fetch(
    "http://127.0.0.1:8080/v1/projects/demo-espace/databases/(default)/documents/patients/phase0-patient"
  );
  if (!response.ok) throw new Error(`Firestore emulator: ${response.status}`);
  const document = await response.json();
  const version = Number(document.fields.version.integerValue);
  const operationId = document.fields.operationId.stringValue;
  if (version !== 1 || operationId !== operation.id) {
    throw new Error(`Idempotencia fallida: version=${version}, operationId=${operationId}`);
  }
  console.log(`idempotencia OK: operationId=${operationId}, version=${version}`);
  process.exit(0);
} finally {
  await server.close();
}
