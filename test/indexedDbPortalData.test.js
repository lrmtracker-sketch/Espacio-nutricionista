import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { createIndexedDbPortalData } from "../src/local/indexedDbPortalData.js";
import { createLocalFirstPortalData } from "../src/local/createLocalFirstPortalData.js";
import { createDemoRecords } from "../src/services/demoData.js";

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

  const request = indexedDB.open(name);
  const database = await new Promise((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
  });
  assert.equal(database.version, 3);
  assert.equal(database.objectStoreNames.length, 9);
  database.close();

  const reopened = createIndexedDbPortalData({ databaseName: name });
  const workspace = await reopened.loadPortalData("owner-1");
  assert.equal(workspace.initialized, true);
  assert.equal(workspace.patients.length, 1);
  assert.equal(workspace.patients[0].name, "Ana");
  await reopened.close();
});

test("IndexedDB demo seed includes plan templates and creates assignments through transitions", async () => {
  const name = databaseName("demo-plans");
  const localData = createIndexedDbPortalData({ databaseName: name });
  const seeded = await localData.seedDemoWorkspace("owner-1");
  const workspace = await localData.loadPortalData("owner-1");
  const fixtures = createDemoRecords();
  const assignmentOperations = (await localData.getPendingOperations("owner-1", 100))
    .filter(operation => operation.entityType === "planAssignments");

  assert.equal(seeded.planTemplates.length, 2);
  assert.equal(seeded.planAssignments.length, 2);
  assert.equal(workspace.planTemplates.length, 2);
  assert.equal(workspace.planAssignments.length, 2);
  assert.equal(workspace.patients.length, fixtures.patients.length);
  assert.equal(workspace.recipes.length, fixtures.recipes.length);
  assert.equal(workspace.exercises.length, fixtures.exercises.length);
  assert.equal(workspace.followups.length, fixtures.followups.length);
  assert.equal(assignmentOperations.length, 2);
  assert.ok(assignmentOperations.every(operation => operation.action === "transition"));
  assert.ok(workspace.planAssignments.every(assignment =>
    workspace.patients.some(patient => patient.id === assignment.patientId)
      && workspace.planTemplates.some(template => template.id === assignment.templateId)
  ));
  await localData.close();
});

test("IndexedDB saves versioned templates and changes status without incrementing the content version", async () => {
  const localData = createIndexedDbPortalData({ databaseName: databaseName("plan-template-version") });
  const template = await localData.savePlanTemplate("owner-1", {
    id: "nutrition-template",
    type: "nutrition",
    snapshot: {
      type: "nutrition",
      name: "Plan inicial",
      meals: [{ id: "meal-1", name: "Desayuno", order: 1, recipeIds: ["recipe-1"] }]
    }
  });
  const edited = await localData.savePlanTemplate("owner-1", {
    id: template.id,
    type: "nutrition",
    snapshot: {
      ...template.snapshot,
      name: "Plan actualizado"
    }
  }, 1);
  await localData.setPlanTemplateStatus("owner-1", template.id, "archived");
  const archived = (await localData.loadPortalData("owner-1")).planTemplates[0];
  await localData.setPlanTemplateStatus("owner-1", template.id, "active");
  const reactivated = (await localData.loadPortalData("owner-1")).planTemplates[0];
  const operations = await localData.getPendingOperations("owner-1", 20);

  assert.equal(template.version, 1);
  assert.equal(edited.version, 2);
  assert.equal(edited.snapshot.name, "Plan actualizado");
  assert.equal(archived.status, "archived");
  assert.equal(archived.version, 2);
  assert.ok(archived.archivedAt);
  assert.equal(reactivated.status, "active");
  assert.equal(reactivated.version, 2);
  assert.equal(reactivated.archivedAt, null);
  assert.deepEqual(operations.map(operation => operation.action).sort(), [
    "template-save", "template-save", "template-status", "template-status"
  ].sort());
  await assert.rejects(
    localData.savePlanTemplate("owner-1", {
      id: template.id,
      type: "nutrition",
      snapshot: template.snapshot
    }, 1),
    error => error.code === "plan-template/version-conflict"
  );
  await localData.close();
});

test("IndexedDB ends an assignment atomically and cascades patient deletion", async () => {
  const localData = createIndexedDbPortalData({ databaseName: databaseName("assignment-end-cascade") });
  const patient = { id: "patient-cascade", name: "Ana" };
  await localData.commitPortalChanges("owner-1", {
    create: [{ type: "patients", id: patient.id, data: patient }]
  });
  const template = await localData.savePlanTemplate("owner-1", {
    id: "nutrition-cascade",
    type: "nutrition",
    snapshot: { type: "nutrition", name: "Plan", meals: [] }
  });
  const assign = async () => localData.transitionPlanAssignment("owner-1", {
    patientId: patient.id,
    type: "nutrition",
    effectiveFrom: "2026-01-01",
    expectedCurrentId: null,
    next: {
      id: crypto.randomUUID(),
      patientId: patient.id,
      type: "nutrition",
      templateId: template.id,
      templateVersion: template.version,
      planSnapshot: template.snapshot,
      status: "current",
      effectiveFrom: "2026-01-01"
    }
  });
  const first = await assign();
  const ended = await localData.endPlanAssignment(
    "owner-1", patient.id, "nutrition", first.id, "2026-01-02"
  );
  const afterEnd = await localData.loadPortalData("owner-1");

  assert.equal(ended.status, "ended");
  assert.equal(ended.effectiveTo, "2026-01-02");
  assert.equal(afterEnd.planAssignments.filter(item => item.status === "current").length, 0);
  assert.deepEqual(afterEnd.planAssignments.map(item => item.id), [first.id]);
  assert.deepEqual(
    (await localData.getPendingOperations("owner-1", 30))
      .filter(operation => operation.entityType === "planAssignments" && operation.action === "end").length,
    1
  );

  await assign();
  await localData.deletePatientCascade("owner-1", patient.id, "2026-01-03");
  const afterDelete = await localData.loadPortalData("owner-1");
  const cascadeOperations = (await localData.getPendingOperations("owner-1", 30))
    .filter(operation => operation.entityType === "patients" && operation.action === "delete-cascade");

  assert.equal(afterDelete.patients.some(item => item.id === patient.id), false);
  assert.equal(afterDelete.planAssignments.some(item => item.patientId === patient.id), false);
  assert.equal(cascadeOperations.length, 1);
  assert.deepEqual(afterDelete.planAssignments, []);
  await localData.close();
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
