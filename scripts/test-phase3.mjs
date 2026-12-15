import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, query, setDoc, where } from "firebase/firestore";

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

  const endPatientId = "phase3-end-patient";
  const endAssignmentId = "phase3-end-assignment";
  const endSlotId = `__assignment_slot__${endPatientId}__nutrition`;
  await testEnvironment.withSecurityRulesDisabled(async context => {
    const database = context.firestore();
    await setDoc(doc(database, "patients", endPatientId), { ownerUid });
    await setDoc(doc(database, "planAssignments", endAssignmentId), {
      id: endAssignmentId,
      ownerUid,
      patientId: endPatientId,
      type: "nutrition",
      templateVersion: 1,
      planSnapshot: { type: "nutrition", name: "Plan", meals: [] },
      status: "current",
      assignedAt: new Date(),
      effectiveFrom: "2026-01-01",
      version: 1
    });
    await setDoc(doc(database, "planAssignments", endSlotId), {
      recordKind: "assignment-slot",
      ownerUid,
      patientId: endPatientId,
      type: "nutrition",
      currentAssignmentId: endAssignmentId
    });
  });
  await adapter.syncOperation(ownerUid, {
    operationId: "phase3-end-operation",
    entityType: "planAssignments",
    entityId: endAssignmentId,
    action: "end",
    payload: {
      patientId: endPatientId,
      type: "nutrition",
      expectedCurrentId: endAssignmentId,
      effectiveTo: "2026-01-02"
    },
    baseVersion: 1
  });
  const endedAssignment = (await getDoc(doc(firestore, "planAssignments", endAssignmentId))).data();
  const endedSlot = (await getDoc(doc(firestore, "planAssignments", endSlotId))).data();
  if (endedAssignment.status !== "ended" || endedSlot.currentAssignmentId !== null) {
    throw new Error("Terminar una asignación no actualizó su estado y control atómicamente.");
  }

  const deletePatientId = "phase3-delete-patient";
  const deleteAssignmentId = "phase3-delete-assignment";
  const deleteFollowupId = "phase3-delete-followup";
  const deleteSlotId = `__assignment_slot__${deletePatientId}__training`;
  await testEnvironment.withSecurityRulesDisabled(async context => {
    const database = context.firestore();
    await setDoc(doc(database, "patients", deletePatientId), { ownerUid });
    await setDoc(doc(database, "planAssignments", deleteAssignmentId), {
      ownerUid,
      patientId: deletePatientId,
      type: "training",
      templateVersion: 1,
      planSnapshot: { type: "training", name: "Plan", activities: [] },
      status: "current",
      assignedAt: new Date(),
      effectiveFrom: "2026-01-01",
      version: 1
    });
    await setDoc(doc(database, "planAssignments", deleteSlotId), {
      recordKind: "assignment-slot",
      ownerUid,
      patientId: deletePatientId,
      type: "training",
      currentAssignmentId: deleteAssignmentId
    });
    await setDoc(doc(database, "appointments", deleteFollowupId), {
      ownerUid,
      patientId: deletePatientId
    });
  });
  await adapter.syncOperation(ownerUid, {
    operationId: "phase3-delete-operation",
    entityType: "patients",
    entityId: deletePatientId,
    action: "delete-cascade",
    payload: {
      patientId: deletePatientId,
      effectiveTo: "2026-01-02",
      assignmentIds: [deleteAssignmentId],
      followupIds: [deleteFollowupId],
      slotTypes: ["nutrition", "training"],
      endedCurrentAssignments: [{ id: deleteAssignmentId, effectiveTo: "2026-01-02" }]
    },
    baseVersion: 1
  });
  const cascadeRecords = await Promise.all([
    getDoc(doc(firestore, "patients", deletePatientId)),
    getDoc(doc(firestore, "planAssignments", deleteAssignmentId)),
    getDoc(doc(firestore, "planAssignments", deleteSlotId)),
    getDoc(doc(firestore, "appointments", deleteFollowupId))
  ]);
  if (cascadeRecords.some(snapshot => snapshot.exists())) {
    throw new Error("El borrado en cascada dejó documentos relacionados.");
  }
  console.log(`fase 3 OK: ${documents.length} documentos idempotentes, fin atómico y borrado en cascada verificados`);
} finally {
  if (server) await server.close();
  if (testEnvironment) await testEnvironment.cleanup();
}
