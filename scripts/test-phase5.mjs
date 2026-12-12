import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc } from "firebase/firestore";

process.env.VITE_FIREBASE_API_KEY = "demo-key";
process.env.VITE_FIREBASE_AUTH_DOMAIN = "demo-phase5.firebaseapp.com";
process.env.VITE_FIREBASE_PROJECT_ID = "demo-phase5";
process.env.VITE_FIREBASE_STORAGE_BUCKET = "demo-phase5.appspot.com";
process.env.VITE_FIREBASE_MESSAGING_SENDER_ID = "123456";
process.env.VITE_FIREBASE_APP_ID = "1:123456:web:demo";

let server;
let testEnvironment;
try {
  testEnvironment = await initializeTestEnvironment({
    projectId: "demo-phase5",
    firestore: {
      rules: await readFile(new URL("../firestore.rules", import.meta.url), "utf8")
    }
  });
  const firestore = testEnvironment.authenticatedContext("phase5-owner").firestore();
  const ownerUid = "phase5-owner";
  await testEnvironment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "appointments", "followup-1"), {
      ownerUid,
      progressPhotos: [],
      photoOperationIds: []
    });
  });

  server = await createServer({
    root: fileURLToPath(new URL("../", import.meta.url)),
    server: { middlewareMode: true },
    appType: "custom"
  });

  const photoModule = await server.ssrLoadModule("/src/photos/createPhotoSyncAdapter.js");
  const dataSyncModule = await server.ssrLoadModule("/src/sync/firestoreSyncAdapter.js");
  let uploads = 0;
  const localData = {
    getPhoto: async () => ({
      blob: new Blob(["photo"], { type: "image/jpeg" })
    }),
    markPhotoUploaded: async () => {}
  };
  const remoteStorage = {
    uploadPatientPhoto: async (_ownerUid, _patientId, _file, operationId) => {
      uploads += 1;
      return `owner/patient/${operationId}.jpg`;
    },
    createPatientPhotoSignedUrl: async (_ownerUid, _patientId, path) =>
      `https://example.test/${path}`
  };
  const adapter = photoModule.createPhotoSyncAdapter({
    localData,
    remoteStorage,
    firestore
  });
  const operations = Array.from({ length: 5 }, (_, index) => ({
    operationId: `photo-operation-${index}`,
    entityType: "photos",
    entityId: `photo-${index}`,
    action: "upload",
    payload: {
      photoId: `photo-${index}`,
      patientId: "patient-1",
      followupId: "followup-1",
      caption: `Foto ${index}`,
      mime: "image/jpeg",
      size: 5
    }
  }));

  await Promise.all(operations.map(operation => adapter.syncOperation(ownerUid, operation)));
  await Promise.all(operations.map(operation => adapter.syncOperation(ownerUid, operation)));

  const dataSync = dataSyncModule.createFirestoreSyncAdapter({ firestore });
  await dataSync.syncOperation(ownerUid, {
    operationId: "followup-update-after-photos",
    entityType: "followups",
    entityId: "followup-1",
    action: "update",
    baseVersion: 0,
    baseValue: null,
    payload: {
      progressPhotos: operations.map(operation => ({
        id: operation.payload.photoId,
        path: `local://${operation.payload.photoId}`,
        caption: operation.payload.caption
      }))
    }
  });

  const snapshot = await getDoc(doc(firestore, "appointments", "followup-1"));
  if (!snapshot.exists()) throw new Error("No se encontró el seguimiento en Firestore.");
  const document = snapshot.data();
  const progressPhotos = document.progressPhotos || [];
  const operationIds = document.photoOperationIds || [];
  if (progressPhotos.length !== 5 || operationIds.length !== 5) {
    throw new Error("Las cinco fotos no quedaron registradas una sola vez.");
  }
  const paths = progressPhotos.map(photo => photo.path);
  const expectedPaths = operations
    .map(operation => `owner/patient/${operation.operationId}.jpg`)
    .sort();
  if (
    paths.some(path => path.startsWith("local://")) ||
    JSON.stringify([...paths].sort()) !== JSON.stringify(expectedPaths)
  ) {
    throw new Error("La actualización local reemplazó una ruta remota de foto.");
  }
  if (uploads !== 10) {
    throw new Error(`Se esperaban 10 intentos idempotentes, se recibieron ${uploads}`);
  }
  console.log("fase 5 OK: 5 fotos offline, reintento idempotente y Firestore actualizado");
  process.exit(0);
} finally {
  if (server) await server.close();
  if (testEnvironment) await testEnvironment.cleanup();
}
