import assert from "node:assert/strict";
import test from "node:test";
import { initializeEncryptedSqliteDatabase } from "../src/local/initializeEncryptedSqliteDatabase.js";

const LEGACY_NAME = "portal_local";
const SECURE_NAME = "portal_local_encrypted";
const VERSION = 1;
const SCHEMA = "CREATE TABLE IF NOT EXISTS patients (id TEXT PRIMARY KEY);";
const SCHEMA_EXPORT = {
  database: LEGACY_NAME,
  version: VERSION,
  encrypted: false,
  mode: "full",
  tables: [
    {
      name: "patients",
      schema: [{ column: "recordJson", value: "TEXT" }],
      indexes: [],
      values: [["patient-1", "owner-1", "{\"name\":\"QA patient\"}", 1]]
    },
    {
      name: "outbox",
      schema: [{ column: "operationJson", value: "TEXT" }],
      indexes: [],
      values: [["operation-1", "owner-1", "{\"status\":\"pending\"}", "pending", 0, 1]]
    }
  ]
};

function createSqliteMock({ mismatchOnImport = false, hasLegacy = true } = {}) {
  const databases = new Map();
  if (hasLegacy) {
    databases.set(LEGACY_NAME, { exported: structuredClone(SCHEMA_EXPORT), encrypted: false });
  }
  const calls = [];
  const connections = new Map();
  let secret;
  const sqliteConnection = {
    async isInConfigEncryption() {
      return { result: true };
    },
    async isSecretStored() {
      return { result: Boolean(secret) };
    },
    async setEncryptionSecret(value) {
      secret = value;
      calls.push(["setEncryptionSecret", value]);
    },
    async isDatabase(name) {
      return { result: databases.has(name) };
    },
    async isDatabaseEncrypted(name) {
      return { result: databases.get(name)?.encrypted === true };
    },
    async closeAllConnections() {
      for (const connection of connections.values()) connection.isOpen = false;
      calls.push(["closeAllConnections"]);
    },
    async closeConnection(name) {
      const connection = connections.get(name);
      if (connection) connection.isOpen = false;
      calls.push(["closeConnection", name]);
    },
    async importFromJson(json) {
      const imported = JSON.parse(json);
      if (mismatchOnImport) imported.tables[0].values[0][2] = "changed";
      databases.set(imported.database, { exported: imported, encrypted: imported.encrypted });
      calls.push(["importFromJson", imported]);
    },
    async createConnection(name, encrypted, mode, version) {
      calls.push(["createConnection", name, encrypted, mode, version]);
      if (!databases.has(name)) {
        databases.set(name, { exported: { ...SCHEMA_EXPORT, database: name }, encrypted });
      }
      const database = databases.get(name);
      const connection = {
        isOpen: false,
        async open() {
          connection.isOpen = true;
          calls.push(["open", name]);
        },
        async execute() {
          calls.push(["execute", name]);
        },
        async exportToJson() {
          return { export: database.exported };
        },
        async delete() {
          if (!connection.isOpen) throw new Error("Cannot delete a closed connection.");
          calls.push(["delete", name]);
          databases.delete(name);
          connection.isOpen = false;
        }
      };
      connections.set(name, connection);
      return connection;
    }
  };
  return { calls, databases, sqliteConnection };
}

test("migrates the plaintext database to encrypted storage before removing the source", async () => {
  const { calls, databases, sqliteConnection } = createSqliteMock();
  const migrationEvents = [];
  const connection = await initializeEncryptedSqliteDatabase({
    sqliteConnection,
    legacyDatabaseName: LEGACY_NAME,
    encryptedDatabaseName: SECURE_NAME,
    databaseVersion: VERSION,
    schema: SCHEMA,
    migrationGuard: {
      begin: async () => migrationEvents.push("begin"),
      complete: async () => {
        migrationEvents.push("complete");
        calls.push(["complete"]);
      }
    },
    cryptoApi: { getRandomValues: bytes => bytes.fill(9) }
  });

  assert.ok(calls.find(([name]) => name === "setEncryptionSecret")[1].length >= 40);
  assert.equal(calls.find(([name]) => name === "importFromJson")[1].encrypted, true);
  assert.equal(calls.find(([name]) => name === "importFromJson")[1].overwrite, true);
  assert.equal(databases.has(LEGACY_NAME), false);
  assert.equal(databases.get(SECURE_NAME).encrypted, true);
  assert.deepEqual(migrationEvents, ["begin", "complete"]);
  assert.ok(
    calls.findIndex(([name, databaseName]) =>
      name === "execute" && databaseName === SECURE_NAME
    ) < calls.findIndex(([name]) => name === "complete")
  );
  assert.equal(
    calls.filter(([name, databaseName]) =>
      name === "createConnection" && databaseName === SECURE_NAME
    ).at(-1)[2],
    true
  );
  assert.ok(connection);
});

test("keeps the plaintext source if encrypted import verification fails", async () => {
  const { databases, sqliteConnection } = createSqliteMock({ mismatchOnImport: true });
  let migrationCompleted = false;

  await assert.rejects(
    initializeEncryptedSqliteDatabase({
      sqliteConnection,
      legacyDatabaseName: LEGACY_NAME,
      encryptedDatabaseName: SECURE_NAME,
      databaseVersion: VERSION,
      schema: SCHEMA,
      migrationGuard: {
        begin: async () => {},
        complete: async () => { migrationCompleted = true; }
      },
      cryptoApi: { getRandomValues: bytes => bytes.fill(9) }
    }),
    /verificación de datos/
  );

  assert.equal(databases.has(LEGACY_NAME), true);
  assert.equal(migrationCompleted, false);
});

test("refuses a legacy migration if background sync cannot be guarded", async () => {
  const { databases, sqliteConnection } = createSqliteMock();

  await assert.rejects(
    initializeEncryptedSqliteDatabase({
      sqliteConnection,
      legacyDatabaseName: LEGACY_NAME,
      encryptedDatabaseName: SECURE_NAME,
      databaseVersion: VERSION,
      schema: SCHEMA,
      cryptoApi: { getRandomValues: bytes => bytes.fill(9) }
    }),
    /bloquear la sincronización/
  );

  assert.equal(databases.has(LEGACY_NAME), true);
  assert.equal(databases.has(SECURE_NAME), false);
});

test("refuses to open SQLite if native encryption is not enabled", async () => {
  const { sqliteConnection } = createSqliteMock();
  sqliteConnection.isInConfigEncryption = async () => ({ result: false });

  await assert.rejects(
    initializeEncryptedSqliteDatabase({
      sqliteConnection,
      legacyDatabaseName: LEGACY_NAME,
      encryptedDatabaseName: SECURE_NAME,
      databaseVersion: VERSION,
      schema: SCHEMA,
      cryptoApi: { getRandomValues: bytes => bytes.fill(9) }
    }),
    /androidIsEncryption/
  );
});
