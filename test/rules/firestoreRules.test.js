import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from "@firebase/rules-unit-testing";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  setDoc,
  where
} from "firebase/firestore";

const projectId = "demo-espacio-nutricionista";
let testEnvironment;

before(async () => {
  const rules = await readFile(new URL("../../firestore.rules", import.meta.url), "utf8");
  testEnvironment = await initializeTestEnvironment({
    projectId,
    firestore: { rules }
  });
});

after(async () => {
  await testEnvironment?.cleanup();
});

test("owner can sync a new record when the transaction reads it first", async () => {
  const ownerUid = "test-owner";
  const database = testEnvironment.authenticatedContext(ownerUid).firestore();
  const record = doc(database, "patients", "new-offline-record");

  await assertSucceeds(runTransaction(database, async transaction => {
    const snapshot = await transaction.get(record);
    assert.equal(snapshot.exists(), false);
    transaction.set(record, { ownerUid, name: "Synthetic test record" }, { merge: true });
  }));
});

test("owner cannot read or update another owner's record", async () => {
  await testEnvironment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "patients", "another-owner-record"), {
      ownerUid: "different-owner"
    });
  });

  const database = testEnvironment.authenticatedContext("test-owner").firestore();
  const record = doc(database, "patients", "another-owner-record");

  await assertFails(runTransaction(database, async transaction => {
    const snapshot = await transaction.get(record);
    transaction.set(record, { ownerUid: "test-owner" }, { merge: true });
    return snapshot.exists();
  }));
});

test("unauthenticated users cannot read missing records", async () => {
  const database = testEnvironment.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(database, "patients", "missing-record")));
});

test("owner can load every portal collection with owner-scoped queries", async () => {
  const ownerUid = "workspace-loader";
  const collectionNames = [
    "patients",
    "appointments",
    "planTemplates",
    "planAssignments",
    "recipes",
    "exercises"
  ];
  await testEnvironment.withSecurityRulesDisabled(async context => {
    const database = context.firestore();
    await setDoc(doc(database, "users", ownerUid), { uid: ownerUid });
    for (const [index, collectionName] of collectionNames.entries()) {
      await setDoc(doc(database, collectionName, `owned-${index}`), { ownerUid });
    }
    await setDoc(doc(database, "planAssignments", "assignment-control"), {
      ownerUid,
      recordKind: "assignment-slot"
    });
  });

  const database = testEnvironment.authenticatedContext(ownerUid).firestore();
  const reads = await assertSucceeds(Promise.all([
    ...collectionNames.map(collectionName => getDocs(query(
      collection(database, collectionName),
      where("ownerUid", "==", ownerUid)
    ))),
    getDoc(doc(database, "users", ownerUid))
  ]));
  assert.equal(reads[reads.length - 1].exists(), true);
  assert.deepEqual(reads.slice(0, -1).map(snapshot => snapshot.size), [1, 1, 1, 2, 1, 1]);
});

test("owner can end the current assignment and clear its control slot atomically", async () => {
  const ownerUid = "assignment-owner";
  const patientId = "assignment-patient";
  const assignmentId = "assignment-current";
  const slotId = `__assignment_slot__${patientId}__nutrition`;
  await testEnvironment.withSecurityRulesDisabled(async context => {
    const database = context.firestore();
    await setDoc(doc(database, "patients", patientId), { ownerUid });
    await setDoc(doc(database, "planAssignments", assignmentId), {
      id: assignmentId,
      ownerUid,
      patientId,
      type: "nutrition",
      templateVersion: 1,
      planSnapshot: { type: "nutrition", name: "Plan", meals: [] },
      status: "current",
      assignedAt: new Date(),
      effectiveFrom: "2026-01-01",
      version: 1
    });
    await setDoc(doc(database, "planAssignments", slotId), {
      recordKind: "assignment-slot",
      ownerUid,
      patientId,
      type: "nutrition",
      currentAssignmentId: assignmentId
    });
  });

  const database = testEnvironment.authenticatedContext(ownerUid).firestore();
  await assertSucceeds(runTransaction(database, async transaction => {
    const assignmentRef = doc(database, "planAssignments", assignmentId);
    const slotRef = doc(database, "planAssignments", slotId);
    const [assignment, slot] = await Promise.all([
      transaction.get(assignmentRef),
      transaction.get(slotRef)
    ]);
    assert.equal(assignment.data().status, "current");
    assert.equal(slot.data().currentAssignmentId, assignmentId);
    transaction.update(assignmentRef, {
      status: "ended",
      effectiveTo: "2026-01-02",
      version: 2
    });
    transaction.update(slotRef, { currentAssignmentId: null });
  }));
});

test("owner can atomically delete a patient, its assignment, and its control slot", async () => {
  const ownerUid = "cascade-owner";
  const patientId = "cascade-patient";
  const assignmentId = "cascade-assignment";
  const slotId = `__assignment_slot__${patientId}__training`;
  await testEnvironment.withSecurityRulesDisabled(async context => {
    const database = context.firestore();
    await setDoc(doc(database, "patients", patientId), { ownerUid });
    await setDoc(doc(database, "planAssignments", assignmentId), {
      ownerUid, patientId, type: "training", status: "ended"
    });
    await setDoc(doc(database, "planAssignments", slotId), {
      recordKind: "assignment-slot",
      ownerUid,
      patientId,
      type: "training",
      currentAssignmentId: null
    });
  });

  const database = testEnvironment.authenticatedContext(ownerUid).firestore();
  await assertSucceeds(runTransaction(database, async transaction => {
    const patientRef = doc(database, "patients", patientId);
    const assignmentRef = doc(database, "planAssignments", assignmentId);
    const slotRef = doc(database, "planAssignments", slotId);
    await Promise.all([
      transaction.get(patientRef),
      transaction.get(assignmentRef),
      transaction.get(slotRef)
    ]);
    transaction.delete(assignmentRef);
    transaction.delete(slotRef);
    transaction.delete(patientRef);
  }));
});

test("client cannot read or create patient share documents", async () => {
  const database = testEnvironment.authenticatedContext("share-owner").firestore();
  const share = doc(database, "planShares", "private-share");
  await assertFails(getDoc(share));
  await assertFails(setDoc(share, { ownerUid: "share-owner" }));
});
