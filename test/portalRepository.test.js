import test from "node:test";
import assert from "node:assert/strict";
import { createPortalRepository } from "../src/repositories/createPortalRepository.js";

function createAdapters() {
  const calls = [];
  const portalData = {
    loadPortalData: async ownerUid => {
      calls.push(["loadPortalData", ownerUid]);
      return { patients: [{ id: "patient-1" }] };
    },
    ensureUserProfile: async (user, displayName) => {
      calls.push(["ensureUserProfile", user, displayName]);
    },
    newRecordId: type => {
      calls.push(["newRecordId", type]);
      return `${type}-id`;
    },
    commitPortalChanges: async (ownerUid, changes) => {
      calls.push(["commitPortalChanges", ownerUid, changes]);
    },
    seedDemoWorkspace: async ownerUid => {
      calls.push(["seedDemoWorkspace", ownerUid]);
      return { demoSeeded: true };
    },
    addDemoLibraryExamples: async ownerUid => {
      calls.push(["addDemoLibraryExamples", ownerUid]);
      return { recipes: [], exercises: [] };
    }
  };
  const photoStorage = {
    patientPhotoStorageConfigured: true,
    uploadPatientPhoto: async (...args) => {
      calls.push(["uploadPatientPhoto", ...args]);
      return "owner/patient/photo.jpg";
    },
    createPatientPhotoSignedUrl: async (...args) => {
      calls.push(["createPatientPhotoSignedUrl", ...args]);
      return "https://example.test/photo";
    },
    deletePatientPhoto: async (...args) => {
      calls.push(["deletePatientPhoto", ...args]);
    }
  };
  return { calls, portalData, photoStorage };
}

test("repository exposes workspace and patient reads", async () => {
  const { calls, portalData, photoStorage } = createAdapters();
  const repository = createPortalRepository({ portalData, photoStorage });

  assert.deepEqual(await repository.getPatients("owner-1"), [{ id: "patient-1" }]);
  assert.deepEqual(calls, [["loadPortalData", "owner-1"]]);
});

test("repository preserves the existing create operation shape", async () => {
  const { calls, portalData, photoStorage } = createAdapters();
  const repository = createPortalRepository({ portalData, photoStorage });
  const patient = { id: "patient-1", name: "Ana" };

  await repository.savePatient("owner-1", patient);

  assert.deepEqual(calls, [[
    "commitPortalChanges",
    "owner-1",
    { create: [{ type: "patients", id: patient.id, data: patient }] }
  ]]);
});

test("repository requests native background sync after local writes", async () => {
  const { portalData, photoStorage } = createAdapters();
  const calls = [];
  const repository = createPortalRepository({
    portalData,
    photoStorage,
    requestBackgroundSync: async () => calls.push("scheduled")
  });

  await repository.savePatient("owner-1", { id: "patient-1", name: "Ana" });

  assert.deepEqual(calls, ["scheduled"]);
});

test("background scheduling failures do not undo a successful local write", async () => {
  const { calls, portalData, photoStorage } = createAdapters();
  const loggedErrors = [];
  const repository = createPortalRepository({
    portalData,
    photoStorage,
    requestBackgroundSync: async () => {
      throw new Error("work manager unavailable");
    },
    onBackgroundSyncError: (...args) => loggedErrors.push(args)
  });

  await repository.savePatient("owner-1", { id: "patient-1", name: "Ana" });

  assert.equal(calls[0][0], "commitPortalChanges");
  assert.equal(loggedErrors.length, 1);
  assert.match(loggedErrors[0][0], /sincronización Android/);
});

test("repository combines consultation and additional creates", async () => {
  const { calls, portalData, photoStorage } = createAdapters();
  const repository = createPortalRepository({ portalData, photoStorage });
  const consultation = { id: "followup-1", patientId: "patient-1" };
  const additionalCreates = [{ type: "patients", id: "patient-1", data: {} }];

  await repository.saveConsultation("owner-1", consultation, additionalCreates);

  assert.deepEqual(calls, [[
    "commitPortalChanges",
    "owner-1",
    {
      create: [
        additionalCreates[0],
        { type: "followups", id: consultation.id, data: consultation }
      ]
    }
  ]]);
});

test("repository delegates photo operations and configuration", async () => {
  const { calls, portalData, photoStorage } = createAdapters();
  const repository = createPortalRepository({ portalData, photoStorage });

  assert.equal(repository.photoStorageConfigured, true);
  assert.equal(
    await repository.uploadPhoto("owner-1", "patient-1", "file"),
    "owner/patient/photo.jpg"
  );
  assert.equal(
    await repository.createPhotoSignedUrl("owner-1", "patient-1", "path"),
    "https://example.test/photo"
  );
  await repository.deletePhoto("owner-1", "patient-1", "path");

  assert.deepEqual(calls, [
    ["uploadPatientPhoto", "owner-1", "patient-1", "file"],
    ["createPatientPhotoSignedUrl", "owner-1", "patient-1", "path"],
    ["deletePatientPhoto", "owner-1", "patient-1", "path"]
  ]);
});
