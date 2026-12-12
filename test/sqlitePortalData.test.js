import test from "node:test";
import assert from "node:assert/strict";
import { createSqlitePortalData } from "../src/local/sqlitePortalData.js";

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
    ["espacio_nutricionista_encrypted", true, "secret", 1, false]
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

  assert.equal(statements.length, 7);
  assert.equal(inTransaction, false);
  await localData.close();
});
