import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from "@firebase/rules-unit-testing";
import { doc, getDoc, runTransaction, setDoc } from "firebase/firestore";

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
