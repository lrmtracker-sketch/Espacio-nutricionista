import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { createIndexedDbPortalData } from "../src/local/indexedDbPortalData.js";
import { createLocalFirstPortalData } from "../src/local/createLocalFirstPortalData.js";

function databaseName(prefix) {
  return `${prefix}-${crypto.randomUUID()}`;
}

test("IndexedDB persists a patient after closing and reopening", async () => {
  const name = databaseName("persist");
  const first = createIndexedDbPortalData({ databaseName: name });
  await first.commitPortalChanges("owner-1", {
    create: [{
      type: "patients",
      id: "patient-1",
      data: { name: "Ana" }
    }]
  });
  await first.close();

  const reopened = createIndexedDbPortalData({ databaseName: name });
  const workspace = await reopened.loadPortalData("owner-1");
  assert.equal(workspace.initialized, true);
  assert.equal(workspace.patients.length, 1);
  assert.equal(workspace.patients[0].name, "Ana");
  await reopened.close();
});

test("local-first repository keeps an offline write when remote fails", async () => {
  const name = databaseName("offline");
  const localData = createIndexedDbPortalData({ databaseName: name });
  const remoteErrors = [];
  const repositoryData = createLocalFirstPortalData({
    localData,
    remoteData: {
      loadPortalData: async () => {
        throw new Error("offline");
      },
      commitPortalChanges: async () => {
        throw new Error("offline");
      },
      ensureUserProfile: async () => {},
      seedDemoWorkspace: async () => {},
      addDemoLibraryExamples: async () => {},
      newRecordId: () => "remote-id"
    },
    onRemoteError: (_message, error) => remoteErrors.push(error.message)
  });

  const result = await repositoryData.commitPortalChanges("owner-1", {
    create: [{
      type: "patients",
      id: "patient-1",
      data: { name: "Ana" }
    }]
  });
  const workspace = await repositoryData.loadPortalData("owner-1");

  assert.deepEqual(result, { localSaved: true, remoteSynced: false });
  assert.equal(workspace.patients[0].name, "Ana");
  assert.deepEqual(remoteErrors, []);
  await localData.close();
});

test("IndexedDB persists an operation and ACKs it once", async () => {
  const name = databaseName("outbox");
  const localData = createIndexedDbPortalData({ databaseName: name });
  await localData.commitPortalChanges("owner-1", {
    create: [{
      type: "patients",
      id: "patient-1",
      data: { name: "Ana" }
    }]
  });

  const pending = await localData.getPendingOperations("owner-1", 20);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].action, "create");
  assert.equal(pending[0].baseVersion, 0);
  await localData.markOperationSynced(pending[0].id, { operationId: pending[0].id });
  assert.equal((await localData.getPendingOperations("owner-1", 20)).length, 0);
  await localData.close();
});

test("IndexedDB stores a conflict and creates a resolution operation", async () => {
  const name = databaseName("conflict");
  const localData = createIndexedDbPortalData({ databaseName: name });
  await localData.commitPortalChanges("owner-1", {
    create: [{
      type: "patients",
      id: "patient-1",
      data: { name: "Base" }
    }]
  });
  const [operation] = await localData.getPendingOperations("owner-1", 20);
  await localData.markOperationConflict(operation.id, {
    serverVersion: 2,
    serverValue: { name: "Servidor" },
    conflictFields: {
      name: { localValue: "Local", serverValue: "Servidor", baseValue: "Base" }
    }
  });

  const conflicts = await localData.getConflicts("owner-1");
  assert.equal(conflicts.length, 1);
  await localData.resolveConflict("owner-1", operation.id, { name: "Elegido" });
  const pending = await localData.getPendingOperations("owner-1", 20);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].baseVersion, 2);
  assert.equal(pending[0].payload.name, "Elegido");
  await localData.close();
});

test("IndexedDB soft-deletes a record and keeps a delete operation", async () => {
  const name = databaseName("soft-delete");
  const localData = createIndexedDbPortalData({ databaseName: name });
  await localData.commitPortalChanges("owner-1", {
    create: [{
      type: "patients",
      id: "patient-1",
      data: { name: "Ana" }
    }]
  });
  await localData.commitPortalChanges("owner-1", {
    remove: [{ type: "patients", id: "patient-1" }]
  });

  const workspace = await localData.loadPortalData("owner-1");
  const pending = await localData.getPendingOperations("owner-1", 20);
  assert.equal(workspace.patients.length, 0);
  assert.equal(pending.length, 2);
  const deleteOperation = pending.find(operation => operation.action === "delete");
  assert.ok(deleteOperation);
  assert.ok(deleteOperation.payload.deletedAt);
  await localData.close();
});

test("IndexedDB stores five photos and their pending operations", async () => {
  const name = databaseName("photos");
  const localData = createIndexedDbPortalData({ databaseName: name });
  for (let index = 0; index < 5; index += 1) {
    await localData.savePhoto(
      "owner-1",
      "patient-1",
      new Blob(["photo"], { type: "image/jpeg" }),
      "followup-1",
      `Foto ${index}`
    );
  }
  const pending = await localData.getPendingOperations("owner-1", 20);
  const photos = pending.filter(operation => operation.entityType === "photos");
  assert.equal(photos.length, 5);
  assert.equal(new Set(photos.map(operation => operation.operationId)).size, 5);
  const savedPhoto = await localData.getPhotoBlob("owner-1", photos[0].entityId);
  assert.equal(await savedPhoto.text(), "photo");
  await localData.close();
});
