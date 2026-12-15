import test from "node:test";
import assert from "node:assert/strict";
import { createSqlitePortalData } from "../src/local/sqlitePortalData.js";

function createMemorySqlite() {
  const tables = Object.fromEntries([
    "patients", "consultations", "planTemplates", "planAssignments", "outbox"
  ].map(name => [name, new Map()]));
  const syncMeta = new Map();
  const database = {
    open: async () => {},
    execute: async () => {},
    beginTransaction: async () => {},
    commitTransaction: async () => {},
    rollbackTransaction: async () => {},
    close: async () => {},
    query: async (statement, values = []) => {
      if (statement.includes("FROM sync_meta")) {
        const meta = syncMeta.get(values[0]);
        if (statement.includes("SELECT deviceId")) {
          return { values: meta ? [{ deviceId: meta.deviceId }] : [] };
        }
        return { values: meta ? [{ initialized: meta.initialized, demoSeeded: false }] : [] };
      }
      const tableName = statement.match(/FROM (\w+)/)?.[1];
      const table = tables[tableName];
      if (!table) return { values: [] };
      let rows = [...table.values()];
      if (statement.includes("WHERE id=? AND ownerUid=?")) {
        rows = rows.filter(row => row.id === values[0] && row.ownerUid === values[1]);
      } else if (statement.includes("WHERE id=?")) {
        rows = rows.filter(row => row.id === values[0]);
      } else if (statement.includes("WHERE ownerUid=?")) {
        rows = rows.filter(row => row.ownerUid === values[0]);
      }
      if (statement.includes("status='pending'")) rows = rows.filter(row => row.status === "pending");
      if (tableName === "outbox") return { values: rows.map(row => ({ operationJson: row.operationJson })) };
      if (/SELECT id(?:,| )/.test(statement)) {
        return { values: rows.map(({ id, recordJson, version }) => ({ id, recordJson, version })) };
      }
      if (statement.includes("SELECT recordJson")) {
        return { values: rows.map(({ recordJson, version }) => ({ recordJson, version })) };
      }
      return { values: [] };
    },
    run: async (statement, values = []) => {
      const tableName = statement.match(/(?:INTO|FROM) (\w+)/)?.[1];
      if (tableName === "sync_meta") {
        syncMeta.set(values[0], {
          deviceId: values[1],
          initialized: true
        });
      } else if (statement.startsWith("INSERT OR REPLACE INTO outbox")) {
        const operation = JSON.parse(values[2]);
        tables.outbox.set(values[0], {
          id: values[0],
          ownerUid: values[1],
          operationJson: JSON.stringify(operation),
          status: statement.includes("'pending'") ? "pending" : operation.status
        });
      } else if (/^INSERT(?: OR REPLACE)? INTO/.test(statement)) {
        const record = JSON.parse(values[2]);
        tables[tableName].set(values[0], {
          id: values[0],
          ownerUid: values[1],
          recordJson: JSON.stringify(record),
          version: values[3]
        });
      } else if (statement.startsWith("DELETE FROM")) {
        tables[tableName].delete(values[0]);
      }
    }
  };
  return { database, tables };
}

test("SQLite adapter exposes pending operations using its initialized database", async () => {
  const statements = [];
  const database = {
    open: async () => {},
    execute: async statement => statements.push(statement),
    query: async () => ({ values: [] }),
    close: async () => {}
  };
  const localData = createSqlitePortalData({
    sqliteConnection: {
      createConnection: async () => database,
      closeConnection: async () => {}
    }
  });

  assert.deepEqual(await localData.getPendingOperations("owner-1"), []);
  assert.match(statements[0], /version INTEGER NOT NULL DEFAULT 0/);
  await localData.close();
});

test("SQLite saves versioned templates and preserves their version when archiving", async () => {
  const templates = new Map();
  const operations = new Map();
  const syncMeta = new Map();
  const database = {
    open: async () => {},
    execute: async () => {},
    beginTransaction: async () => {},
    commitTransaction: async () => {},
    rollbackTransaction: async () => {},
    close: async () => {},
    query: async (statement, values = []) => {
      if (statement.includes("SELECT deviceId FROM sync_meta")) {
        const meta = syncMeta.get(values[0]);
        return { values: meta ? [{ deviceId: meta.deviceId }] : [] };
      }
      if (statement.includes("SELECT recordJson, version FROM planTemplates")) {
        const template = templates.get(values[0]);
        return { values: template && template.ownerUid === values[1]
          ? [{ recordJson: JSON.stringify(template), version: template.version }]
          : [] };
      }
      if (statement.includes("SELECT id FROM planTemplates")) {
        return { values: templates.has(values[0]) ? [{ id: values[0] }] : [] };
      }
      if (statement.includes("SELECT operationJson FROM outbox")) {
        return { values: [...operations.values()]
          .filter(entry => entry.ownerUid === values[0])
          .map(entry => ({ operationJson: JSON.stringify(entry.operation) })) };
      }
      return { values: [] };
    },
    run: async (statement, values = []) => {
      if (statement.includes("INSERT OR REPLACE INTO planTemplates")) {
        templates.set(values[0], JSON.parse(values[2]));
      } else if (statement.includes("INSERT OR REPLACE INTO outbox")) {
        const operation = JSON.parse(values[2]);
        operations.set(operation.id, { ownerUid: values[1], operation });
      } else if (statement.includes("INSERT OR REPLACE INTO sync_meta")) {
        syncMeta.set(values[0], { deviceId: values[1] });
      }
    }
  };
  const localData = createSqlitePortalData({
    sqliteConnection: {
      createConnection: async () => database,
      closeConnection: async () => {}
    }
  });
  const created = await localData.savePlanTemplate("owner-1", {
    id: "training-template",
    type: "training",
    snapshot: {
      type: "training",
      name: "Movimiento inicial",
      activities: [{ activityId: "activity-1", order: 1 }]
    }
  });
  const edited = await localData.savePlanTemplate("owner-1", {
    id: created.id,
    type: "training",
    snapshot: { ...created.snapshot, name: "Movimiento actualizado" }
  }, 1);
  await localData.setPlanTemplateStatus("owner-1", created.id, "archived");
  const archived = templates.get(created.id);

  assert.equal(edited.version, 2);
  assert.equal(archived.status, "archived");
  assert.equal(archived.version, 2);
  assert.deepEqual(
    (await localData.getPendingOperations("owner-1")).map(operation => operation.action).sort(),
    ["template-save", "template-save", "template-status"].sort()
  );
  await localData.close();
});

test("SQLite ends assignments atomically and queues patient cascade deletion", async () => {
  const { database, tables } = createMemorySqlite();
  const localData = createSqlitePortalData({
    sqliteConnection: {
      createConnection: async () => database,
      closeConnection: async () => {}
    }
  });
  await localData.commitPortalChanges("owner-1", {
    create: [{ type: "patients", id: "patient-cascade", data: { name: "Ana" } }]
  });
  const template = await localData.savePlanTemplate("owner-1", {
    id: "nutrition-cascade",
    type: "nutrition",
    snapshot: { type: "nutrition", name: "Plan", meals: [] }
  });
  const assign = () => localData.transitionPlanAssignment("owner-1", {
    patientId: "patient-cascade",
    type: "nutrition",
    effectiveFrom: "2026-01-01",
    expectedCurrentId: null,
    next: {
      id: crypto.randomUUID(),
      patientId: "patient-cascade",
      type: "nutrition",
      templateId: template.id,
      templateVersion: template.version,
      planSnapshot: template.snapshot,
      status: "current",
      effectiveFrom: "2026-01-01"
    }
  });
  const first = await assign();
  assert.equal(JSON.parse(tables.planAssignments.get(first.id).recordJson).status, "current");
  const ended = await localData.endPlanAssignment(
    "owner-1", "patient-cascade", "nutrition", first.id, "2026-01-02"
  );
  const endOperations = (await localData.getPendingOperations("owner-1", 30))
    .filter(operation => operation.entityType === "planAssignments" && operation.action === "end");
  const afterEnd = await localData.loadPortalData("owner-1");

  assert.equal(ended.status, "ended");
  assert.equal(endOperations.length, 1);
  assert.deepEqual(afterEnd.planAssignments.map(item => item.id), [first.id]);
  const slot = JSON.parse(tables.planAssignments.get("__assignment_slot__patient-cascade__nutrition").recordJson);
  assert.equal(slot.currentAssignmentId, null);

  await assign();
  await localData.deletePatientCascade("owner-1", "patient-cascade", "2026-01-03");
  const workspace = await localData.loadPortalData("owner-1");
  const cascades = (await localData.getPendingOperations("owner-1", 30))
    .filter(operation => operation.entityType === "patients" && operation.action === "delete-cascade");

  assert.equal(workspace.patients.some(item => item.id === "patient-cascade"), false);
  assert.equal(workspace.planAssignments.some(item => item.patientId === "patient-cascade"), false);
  assert.equal(cascades.length, 1);
  await localData.close();
});

test("native SQLite uses an encrypted database and stores its generated secret securely", async () => {
  const calls = [];
  const database = {
    open: async () => calls.push(["open"]),
    execute: async () => {},
    query: async () => ({ values: [] })
  };
  const sqliteConnection = {
    isInConfigEncryption: async () => ({ result: true }),
    isSecretStored: async () => ({ result: false }),
    setEncryptionSecret: async passphrase => calls.push(["setEncryptionSecret", passphrase]),
    isDatabase: async () => ({ result: false }),
    createConnection: async (...args) => {
      calls.push(["createConnection", ...args]);
      return database;
    },
    closeConnection: async () => {}
  };
  const localData = createSqlitePortalData({
    sqliteConnection,
    isNativePlatform: () => true,
    photoCrypto: { encryptDirectory: async () => ({ encryptedCount: 0 }) },
    filesystem: {
      stat: async () => {
        throw Object.assign(new Error("Missing"), { code: "OS-PLUG-FILE-0008" });
      }
    }
  });

  await localData.getPendingOperations("owner-1");

  assert.ok(calls.find(([name]) => name === "setEncryptionSecret")[1].length >= 40);
  assert.deepEqual(
    calls.find(([name]) => name === "createConnection").slice(1),
    ["espacio_nutricionista_encrypted", true, "secret", 3, false]
  );
  await localData.close();
});

test("native database initialization errors surface as a local-data failure", async () => {
  const initializationError = new Error("SQLCipher is unavailable.");
  const localData = createSqlitePortalData({
    sqliteConnection: {
      isInConfigEncryption: async () => {
        throw initializationError;
      }
    },
    isNativePlatform: () => true
  });

  await assert.rejects(
    localData.getPendingOperations("owner-1"),
    error => {
      assert.equal(error.code, "sqlite/local-database");
      assert.equal(error.cause, initializationError);
      return true;
    }
  );
});

test("SQLite photo uploads persist image blobs to app storage before queueing", async () => {
  const statements = [];
  let photoFile;
  let directoryCreated = false;
  const database = {
    open: async () => {},
    execute: async () => {},
    query: async () => ({ values: [] }),
    run: async (statement, values) => statements.push({ statement, values }),
    close: async () => {}
  };
  const localData = createSqlitePortalData({
    sqliteConnection: {
      createConnection: async () => database,
      closeConnection: async () => {}
    },
    filesystem: {
      stat: async ({ path }) => {
        if (path === "photos" && !directoryCreated) {
          throw Object.assign(new Error("Missing"), { code: "OS-PLUG-FILE-0008" });
        }
        return { type: "directory" };
      },
      mkdir: async () => {
        directoryCreated = true;
      },
      writeFile: async options => {
        photoFile = options;
      }
    }
  });

  const saved = await localData.savePhoto(
    "owner-1",
    "patient-1",
    new Blob(["synthetic image"], { type: "image/jpeg" }),
    "followup-1",
    "QA image"
  );
  const photoRow = statements.find(item => item.statement.includes("INTO photos"));
  const outboxRow = statements.find(item => item.statement.includes("INTO outbox"));
  const photo = JSON.parse(photoRow.values[2]);
  const operation = JSON.parse(outboxRow.values[2]);

  assert.equal(directoryCreated, true);
  assert.equal(photoFile.path, photo.localPath);
  assert.equal(Buffer.from(photoFile.data, "base64").toString(), "synthetic image");
  assert.equal(photo.localPath, `photos/${saved.id}.jpg`);
  assert.equal(photo.mime, "image/jpeg");
  assert.equal(photo.status, "pending");
  assert.equal(operation.entityType, "photos");
  assert.equal(operation.action, "upload");
  assert.equal(operation.payload.photoId, saved.id);
  await localData.close();
});

test("SQLite local photos are decrypted into WebView object URLs", async () => {
  const photo = {
    id: "photo-1",
    patientId: "patient-1",
    localPath: "photos/photo-1.jpg"
  };
  const database = {
    open: async () => {},
    execute: async () => {},
    query: async (_statement, values) => {
      assert.deepEqual(values, ["photo-1", "owner-1"]);
      return { values: [{ recordJson: JSON.stringify(photo) }] };
    },
    close: async () => {}
  };
  const localData = createSqlitePortalData({
    sqliteConnection: {
      createConnection: async () => database,
      closeConnection: async () => {}
    },
    filesystem: {
      readFile: async options => {
        assert.deepEqual(options, {
          path: "photos/photo-1.jpg",
          directory: "DATA"
        });
        return { data: btoa("photo bytes") };
      },
    },
    createObjectURL: blob => {
      assert.equal(blob.type, "image/jpeg");
      return "blob:local-photo";
    }
  });

  assert.equal(
    await localData.getPhotoUrl("owner-1", "patient-1", "local://photo-1"),
    "blob:local-photo"
  );
  await localData.close();
});

test("native SQLite encrypts photo files before saving their local records", async () => {
  const calls = [];
  const statements = [];
  let storedPhoto;
  const database = {
    open: async () => {},
    execute: async () => {},
    query: async statement => ({
      values: statement.includes("FROM photos") && storedPhoto
        ? [{ recordJson: storedPhoto }]
        : []
    }),
    run: async (statement, values) => {
      statements.push({ statement, values });
      if (statement.includes("INTO photos")) storedPhoto = values[2];
    }
  };
  const cryptoCalls = [];
  const localData = createSqlitePortalData({
    sqliteConnection: {
      isInConfigEncryption: async () => ({ result: true }),
      isSecretStored: async () => ({ result: true }),
      isDatabase: async () => ({ result: false }),
      createConnection: async () => database,
      closeConnection: async () => {}
    },
    isNativePlatform: () => true,
    photoCrypto: {
      encryptDirectory: async options => calls.push(["encryptDirectory", options]),
      encryptFile: async options => calls.push(["encryptFile", options]),
      readDecryptedFile: async options => {
        cryptoCalls.push(options);
        return { data: btoa("synthetic image") };
      }
    },
    createObjectURL: blob => {
      assert.equal(blob.type, "image/jpeg");
      return "blob:decrypted-photo";
    },
    filesystem: {
      stat: async () => ({ type: "directory" }),
      writeFile: async options => calls.push(["writeFile", options]),
      deleteFile: async options => calls.push(["deleteFile", options])
    }
  });

  const saved = await localData.savePhoto(
    "owner-1",
    "patient-1",
    new Blob(["synthetic image"], { type: "image/jpeg" })
  );
  const photo = JSON.parse(
    statements.find(item => item.statement.includes("INTO photos")).values[2]
  );

  assert.deepEqual(calls.map(([name]) => name), [
    "deleteFile",
    "encryptDirectory",
    "writeFile",
    "encryptFile"
  ]);
  assert.equal(calls[2][1].path, photo.localPath);
  assert.equal(photo.id, saved.id);
  assert.equal(
    await localData.getPhotoUrl("owner-1", "patient-1", `local://${saved.id}`),
    "blob:decrypted-photo"
  );
  assert.deepEqual(cryptoCalls, [{ path: photo.localPath }]);
  await localData.close();
});

test("SQLite workspace replacement runs statements inside its explicit transaction", async () => {
  let inTransaction = false;
  const statements = [];
  const database = {
    open: async () => {},
    execute: async () => {},
    beginTransaction: async () => {
      inTransaction = true;
    },
    run: async (statement, _values, transaction) => {
      assert.equal(inTransaction, true);
      assert.equal(transaction, false);
      statements.push(statement);
    },
    query: async () => ({ values: [] }),
    commitTransaction: async () => {
      inTransaction = false;
    },
    rollbackTransaction: async () => {
      inTransaction = false;
    },
    close: async () => {}
  };
  const localData = createSqlitePortalData({
    sqliteConnection: {
      createConnection: async () => database,
      closeConnection: async () => {}
    }
  });

  await localData.replaceWorkspace("owner-1", { patients: [] });

  assert.equal(statements.length, 8);
  assert.equal(inTransaction, false);
  await localData.close();
});
