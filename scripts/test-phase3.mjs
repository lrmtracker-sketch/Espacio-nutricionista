import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, getDocs, query, where } from "firebase/firestore";

process.env.VITE_FIREBASE_API_KEY = "demo-key";
process.env.VITE_FIREBASE_AUTH_DOMAIN = "demo-phase3.firebaseapp.com";
process.env.VITE_FIREBASE_PROJECT_ID = "demo-phase3";
process.env.VITE_FIREBASE_STORAGE_BUCKET = "demo-phase3.appspot.com";
process.env.VITE_FIREBASE_MESSAGING_SENDER_ID = "123456";
process.env.VITE_FIREBASE_APP_ID = "1:123456:web:demo";

let server;
let testEnvironment;
try {
  testEnvironment = await initializeTestEnvironment({
    projectId: "demo-phase3",
    firestore: {
      rules: await readFile(new URL("../firestore.rules", import.meta.url), "utf8")
    }
  });
  const firestore = testEnvironment.authenticatedContext("phase3-owner").firestore();
  const ownerUid = "phase3-owner";
  server = await createServer({
    root: fileURLToPath(new URL("../", import.meta.url)),
    server: { middlewareMode: true },
    appType: "custom"
  });

  const syncModule = await server.ssrLoadModule("/src/sync/firestoreSyncAdapter.js");
  const adapter = syncModule.createFirestoreSyncAdapter({ firestore });
  const operations = Array.from({ length: 20 }, (_, index) => ({
    operationId: `phase3-operation-${index}`,
    entityType: "patients",
    entityId: `phase3-patient-${index}`,
    action: "create",
    payload: { name: `Paciente ${index}` },
    baseVersion: 0
  }));

  await Promise.all(operations.map(operation => adapter.syncOperation(ownerUid, operation)));
  await Promise.all(operations.map(operation => adapter.syncOperation(ownerUid, operation)));

  const snapshot = await getDocs(query(
    collection(firestore, "patients"),
    where("ownerUid", "==", ownerUid)
  ));
  const documents = snapshot.docs.map(document => document.data());
  const operationIds = new Set(documents.map(document => document.operationId));
  if (documents.length !== 20 || operationIds.size !== 20) {
    throw new Error(`Se esperaban 20 documentos idempotentes, se recibieron ${documents.length}`);
  }
  console.log(`fase 3 OK: ${documents.length} documentos, idempotencia verificada`);
} finally {
  if (server) await server.close();
  if (testEnvironment) await testEnvironment.cleanup();
}
