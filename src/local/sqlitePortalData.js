import { Capacitor } from "@capacitor/core";
import { CapacitorSQLite, SQLiteConnection } from "@capacitor-community/sqlite";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { createDemoRecords } from "../services/demoData.js";
import { ensurePhotoDirectory } from "../photos/ensurePhotoDirectory.js";
import { NativePhotoCrypto } from "../photos/nativePhotoCrypto.js";
import { initializeEncryptedSqliteDatabase } from "./initializeEncryptedSqliteDatabase.js";

const DATABASE_NAME = "espacio_nutricionista";
const DATABASE_VERSION = 1;
const DATABASE_MIGRATION_LOCK = "sqlite-encryption-migration.lock";

const COLLECTION_TABLES = Object.freeze({
  patients: "patients",
  followups: "consultations",
  plans: "plans",
  recipes: "recipes",
  exercises: "exercises"
});

const TABLES = Object.freeze([
  "patients",
  "consultations",
  "plans",
  "recipes",
  "exercises",
  "photos",
  "outbox",
  "sync_meta"
]);

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS patients (
    id TEXT PRIMARY KEY NOT NULL,
    ownerUid TEXT NOT NULL,
    recordJson TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS patients_owner ON patients(ownerUid);
  CREATE TABLE IF NOT EXISTS consultations (
    id TEXT PRIMARY KEY NOT NULL,
    ownerUid TEXT NOT NULL,
    recordJson TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS consultations_owner ON consultations(ownerUid);
  CREATE TABLE IF NOT EXISTS plans (
    id TEXT PRIMARY KEY NOT NULL,
    ownerUid TEXT NOT NULL,
    recordJson TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS plans_owner ON plans(ownerUid);
  CREATE TABLE IF NOT EXISTS recipes (
    id TEXT PRIMARY KEY NOT NULL,
    ownerUid TEXT NOT NULL,
    recordJson TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS recipes_owner ON recipes(ownerUid);
  CREATE TABLE IF NOT EXISTS exercises (
    id TEXT PRIMARY KEY NOT NULL,
    ownerUid TEXT NOT NULL,
    recordJson TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS exercises_owner ON exercises(ownerUid);
  CREATE TABLE IF NOT EXISTS photos (
    id TEXT PRIMARY KEY NOT NULL,
    ownerUid TEXT NOT NULL,
    recordJson TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS photos_owner ON photos(ownerUid);
  CREATE TABLE IF NOT EXISTS outbox (
    id TEXT PRIMARY KEY NOT NULL,
    ownerUid TEXT NOT NULL,
    operationJson TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    retryCount INTEGER NOT NULL DEFAULT 0,
    createdAt INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS outbox_owner ON outbox(ownerUid);
  CREATE TABLE IF NOT EXISTS sync_meta (
    ownerUid TEXT PRIMARY KEY NOT NULL,
    deviceId TEXT,
    initialized INTEGER NOT NULL DEFAULT 0,
    demoSeeded INTEGER NOT NULL DEFAULT 0,
    updatedAt INTEGER NOT NULL
  );
`;

function createId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function createOperation({
  deviceId,
  entityType,
  entityId,
  action,
  payload,
  baseVersion,
  baseValue,
  timestamp
}) {
  const id = createId();
  return {
    id,
    operationId: id,
    deviceId,
    entityType,
    entityId,
    action,
    payload,
    baseVersion,
    baseValue,
    timestamp,
    synced: false,
    status: "pending",
    retryCount: 0,
    nextAttemptAt: 0
  };
}

function tableForType(type) {
  const table = COLLECTION_TABLES[type];
  if (!table) throw new Error(`Tipo de registro no válido: ${type}`);
  return table;
}

function parseRecords(values = []) {
  return values
    .map(row => JSON.parse(row.recordJson))
    .filter(record => !record.deletedAt);
}

function normalizeRecord(ownerUid, id, data, existing) {
  const existingRecord = existing ? JSON.parse(existing.recordJson) : {};
  return {
    ...existingRecord,
    ...data,
    id,
    ownerUid,
    version: Number(existing?.version || 0) + 1,
    updatedAt: Date.now()
  };
}

function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function base64ToBlob(base64, mime) {
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  return new Blob([bytes], { type: mime });
}

function runWithinTransaction(db, statement, values) {
  return db.run(statement, values, false);
}

export function createSqlitePortalData({
  sqliteConnection = new SQLiteConnection(CapacitorSQLite),
  databaseName = DATABASE_NAME,
  filesystem = Filesystem,
  photoCrypto = NativePhotoCrypto,
  createObjectURL = blob => URL.createObjectURL(blob),
  isNativePlatform = () => Capacitor.isNativePlatform()
} = {}) {
  let connectionPromise;
  const encryptedDatabaseName = `${databaseName}_encrypted`;
  let activeDatabaseName = databaseName;

  function connection() {
    if (!connectionPromise) {
      connectionPromise = (async () => {
        let database;
        if (isNativePlatform()) {
          activeDatabaseName = encryptedDatabaseName;
          database = await initializeEncryptedSqliteDatabase({
            sqliteConnection,
            legacyDatabaseName: databaseName,
            encryptedDatabaseName,
            databaseVersion: DATABASE_VERSION,
            schema: SCHEMA,
            migrationGuard: {
              begin: () => filesystem.writeFile({
                path: DATABASE_MIGRATION_LOCK,
                data: "in-progress",
                directory: Directory.Data
              }),
              complete: async () => {
                try {
                  await filesystem.stat({
                    path: DATABASE_MIGRATION_LOCK,
                    directory: Directory.Data
                  });
                } catch (error) {
                  if (error?.code === "OS-PLUG-FILE-0008") return;
                  throw error;
                }
                await filesystem.deleteFile({
                  path: DATABASE_MIGRATION_LOCK,
                  directory: Directory.Data
                });
              }
            }
          });
        } else {
          activeDatabaseName = databaseName;
          database = await sqliteConnection.createConnection(
            databaseName,
            false,
            "no-encryption",
            DATABASE_VERSION,
            false
          );
          await database.open();
          await database.execute(SCHEMA);
        }
        if (isNativePlatform()) {
          await photoCrypto.encryptDirectory({ path: "photos" });
        }
        return database;
      })().catch(error => {
        connectionPromise = undefined;
        if (isNativePlatform()) {
          const databaseError = new Error("No se pudo abrir la base local cifrada.");
          databaseError.code = "sqlite/local-database";
          databaseError.cause = error;
          throw databaseError;
        }
        throw error;
      });
    }
    return connectionPromise;
  }

  async function loadPortalData(ownerUid) {
    if (!ownerUid) throw new Error("Se requiere una cuenta autenticada para cargar los datos.");
    const db = await connection();
    const [patients, consultations, plans, recipes, exercises, photos, syncMeta] =
      await Promise.all([
        db.query("SELECT recordJson FROM patients WHERE ownerUid=?", [ownerUid]),
        db.query("SELECT recordJson FROM consultations WHERE ownerUid=?", [ownerUid]),
        db.query("SELECT recordJson FROM plans WHERE ownerUid=?", [ownerUid]),
        db.query("SELECT recordJson FROM recipes WHERE ownerUid=?", [ownerUid]),
        db.query("SELECT recordJson FROM exercises WHERE ownerUid=?", [ownerUid]),
        db.query("SELECT recordJson FROM photos WHERE ownerUid=?", [ownerUid]),
        db.query("SELECT initialized, demoSeeded FROM sync_meta WHERE ownerUid=?", [ownerUid])
      ]);

    return {
      patients: parseRecords(patients.values),
      followups: parseRecords(consultations.values),
      plans: parseRecords(plans.values),
      recipes: parseRecords(recipes.values),
      exercises: parseRecords(exercises.values),
      photos: parseRecords(photos.values),
      demoSeeded: syncMeta.values?.[0]?.demoSeeded === 1,
      initialized: syncMeta.values?.[0]?.initialized === 1
    };
  }

  async function replaceWorkspace(ownerUid, workspace) {
    if (!ownerUid) throw new Error("Se requiere una cuenta autenticada para guardar los datos.");
    const db = await connection();
    await db.beginTransaction();
    try {
      for (const table of TABLES.filter(table => !["outbox", "sync_meta"].includes(table))) {
        await runWithinTransaction(db, `DELETE FROM ${table} WHERE ownerUid=?`, [ownerUid]);
      }
      const collectionRecords = {
        patients: workspace.patients || [],
        consultations: workspace.followups || [],
        plans: workspace.plans || [],
        recipes: workspace.recipes || [],
        exercises: workspace.exercises || [],
        photos: workspace.photos || []
      };
      for (const [table, records] of Object.entries(collectionRecords)) {
        for (const record of records) {
          if (record.deletedAt) continue;
          await runWithinTransaction(db,
            `INSERT OR REPLACE INTO ${table} (id, ownerUid, recordJson, version) VALUES (?, ?, ?, ?)`,
            [record.id, ownerUid, JSON.stringify({ ...record, ownerUid }), Number(record.version || 0)]
          );
        }
      }
      await runWithinTransaction(db,
        "INSERT OR REPLACE INTO sync_meta (ownerUid, initialized, demoSeeded, updatedAt) VALUES (?, 1, ?, ?)",
        [ownerUid, workspace.demoSeeded === true ? 1 : 0, Date.now()]
      );
      await db.commitTransaction();
    } catch (error) {
      await db.rollbackTransaction();
      throw error;
    }
  }

  async function commitPortalChanges(ownerUid, { create = [], update = [], remove = [] }) {
    if (!ownerUid) throw new Error("Se requiere una cuenta autenticada para guardar los cambios.");
    if (create.length + update.length + remove.length === 0) return;

    const db = await connection();
    const deviceId = await getDeviceId(ownerUid);
    await db.beginTransaction();
    try {
      for (const change of create) {
        const table = tableForType(change.type);
        const existing = await db.query(
          `SELECT recordJson, version FROM ${table} WHERE id=?`,
          [change.id]
        );
        const record = normalizeRecord(ownerUid, change.id, change.data, existing.values?.[0]);
        await runWithinTransaction(db,
          `INSERT OR REPLACE INTO ${table} (id, ownerUid, recordJson, version) VALUES (?, ?, ?, ?)`,
          [change.id, ownerUid, JSON.stringify(record), record.version]
        );
        const operation = createOperation({
          deviceId,
          entityType: change.type,
          entityId: change.id,
          action: "create",
          payload: change.data,
          baseVersion: Number(existing.values?.[0]?.version || 0),
          baseValue: existing.values?.[0] ? JSON.parse(existing.values[0].recordJson) : null,
          timestamp: Date.now()
        });
        await runWithinTransaction(db,
          "INSERT OR REPLACE INTO outbox (id, ownerUid, operationJson, status, retryCount, createdAt) VALUES (?, ?, ?, 'pending', 0, ?)",
          [
            operation.id,
            ownerUid,
            JSON.stringify(operation),
            Date.now()
          ]
        );
      }
      for (const change of update) {
        const table = tableForType(change.type);
        const existing = await db.query(
          `SELECT recordJson, version FROM ${table} WHERE id=?`,
          [change.id]
        );
        const record = normalizeRecord(ownerUid, change.id, change.data, existing.values?.[0]);
        await runWithinTransaction(db,
          `INSERT OR REPLACE INTO ${table} (id, ownerUid, recordJson, version) VALUES (?, ?, ?, ?)`,
          [change.id, ownerUid, JSON.stringify(record), record.version]
        );
        const operation = createOperation({
          deviceId,
          entityType: change.type,
          entityId: change.id,
          action: "update",
          payload: change.data,
          baseVersion: Number(existing.values?.[0]?.version || 0),
          baseValue: existing.values?.[0] ? JSON.parse(existing.values[0].recordJson) : null,
          timestamp: Date.now()
        });
        await runWithinTransaction(db,
          "INSERT OR REPLACE INTO outbox (id, ownerUid, operationJson, status, retryCount, createdAt) VALUES (?, ?, ?, 'pending', 0, ?)",
          [operation.id, ownerUid, JSON.stringify(operation), Date.now()]
        );
      }
      for (const change of remove) {
        const table = tableForType(change.type);
        const existing = await db.query(
          `SELECT recordJson, version FROM ${table} WHERE id=?`,
          [change.id]
        );
        const existingRecord = existing.values?.[0]
          ? JSON.parse(existing.values[0].recordJson)
          : {};
        const deletedAt = Date.now();
        const record = {
          ...existingRecord,
          id: change.id,
          ownerUid,
          deletedAt,
          version: Number(existing.values?.[0]?.version || 0) + 1,
          updatedAt: deletedAt
        };
        await runWithinTransaction(db,
          `INSERT OR REPLACE INTO ${table} (id, ownerUid, recordJson, version) VALUES (?, ?, ?, ?)`,
          [change.id, ownerUid, JSON.stringify(record), record.version]
        );
        const operation = createOperation({
          deviceId,
          entityType: change.type,
          entityId: change.id,
          action: "delete",
          payload: { deletedAt },
          baseVersion: Number(existing.values?.[0]?.version || 0),
          baseValue: existing.values?.[0] ? JSON.parse(existing.values[0].recordJson) : null,
          timestamp: Date.now()
        });
        await runWithinTransaction(db,
          "INSERT OR REPLACE INTO outbox (id, ownerUid, operationJson, status, retryCount, createdAt) VALUES (?, ?, ?, 'pending', 0, ?)",
          [
            operation.id,
            ownerUid,
            JSON.stringify(operation),
            Date.now()
          ]
        );
      }
      await runWithinTransaction(db,
        "INSERT OR REPLACE INTO sync_meta (ownerUid, deviceId, initialized, demoSeeded, updatedAt) VALUES (?, ?, 1, COALESCE((SELECT demoSeeded FROM sync_meta WHERE ownerUid=?), 0), ?)",
        [ownerUid, deviceId, ownerUid, Date.now()]
      );
      await db.commitTransaction();
    } catch (error) {
      await db.rollbackTransaction();
      throw error;
    }
  }

  async function getDeviceId(ownerUid) {
      const db = await connection();
      const result = await db.query(
        "SELECT deviceId FROM sync_meta WHERE ownerUid=?",
        [ownerUid]
      );
      if (result.values?.[0]?.deviceId) return result.values[0].deviceId;
      const deviceId = createId();
      await db.run(
        "INSERT OR REPLACE INTO sync_meta (ownerUid, deviceId, initialized, demoSeeded, updatedAt) VALUES (?, ?, COALESCE((SELECT initialized FROM sync_meta WHERE ownerUid=?), 0), COALESCE((SELECT demoSeeded FROM sync_meta WHERE ownerUid=?), 0), ?)",
        [ownerUid, deviceId, ownerUid, ownerUid, Date.now()]
      );
      return deviceId;
    }

  async function getPendingOperations(ownerUid, limit = 20) {
      const db = await connection();
      const result = await db.query(
        "SELECT operationJson FROM outbox WHERE ownerUid=? AND status='pending'",
        [ownerUid]
      );
      const now = Date.now();
      return (result.values || [])
        .map(row => JSON.parse(row.operationJson))
        .filter(operation => operation.nextAttemptAt <= now)
        .sort((left, right) => left.timestamp - right.timestamp)
        .slice(0, limit);
    }

  async function savePhoto(ownerUid, patientId, file, followupId = "", caption = "") {
      if (!ownerUid || !patientId) throw new Error("Se requiere paciente y cuenta para guardar la foto.");
      const db = await connection();
      const deviceId = await getDeviceId(ownerUid);
      const id = createId();
      const timestamp = Date.now();
      let localFile = file;
      if (file instanceof Blob) {
        const localPath = `photos/${id}.jpg`;
        await ensurePhotoDirectory(filesystem);
        await filesystem.writeFile({
          path: localPath,
          data: bytesToBase64(new Uint8Array(await file.arrayBuffer())),
          directory: Directory.Data
        });
        localFile = { localPath, mime: file.type || "image/jpeg", size: file.size };
      }
      if (isNativePlatform() && localFile.localPath) {
        await photoCrypto.encryptFile({ path: localFile.localPath });
      }
      const photo = {
        id,
        ownerUid,
        patientId,
        followupId,
        caption,
        localPath: localFile.localPath,
        mime: localFile.mime,
        size: localFile.size,
        status: "pending",
        createdAt: timestamp
      };
      await db.run(
        "INSERT OR REPLACE INTO photos (id, ownerUid, recordJson, version) VALUES (?, ?, ?, 0)",
        [id, ownerUid, JSON.stringify(photo)]
      );
      const operation = createOperation({
        deviceId,
        entityType: "photos",
        entityId: id,
        action: "upload",
        payload: {
          photoId: id,
          patientId,
          followupId,
          caption,
          mime: file.mime,
          size: file.size
        },
        baseVersion: 0,
        baseValue: null,
        timestamp
      });
      await db.run(
        "INSERT OR REPLACE INTO outbox (id, ownerUid, operationJson, status, retryCount, createdAt) VALUES (?, ?, ?, 'pending', 0, ?)",
        [operation.id, ownerUid, JSON.stringify(operation), timestamp]
      );
      return photo;
    }

  async function getPhoto(ownerUid, photoId) {
      const db = await connection();
      const result = await db.query(
        "SELECT recordJson FROM photos WHERE id=? AND ownerUid=?",
        [photoId, ownerUid]
      );
      return result.values?.[0] ? JSON.parse(result.values[0].recordJson) : null;
    }

  async function getPhotoBlob(ownerUid, photoId) {
      const photo = await getPhoto(ownerUid, photoId);
      if (!photo) return null;
      if (photo.blob instanceof Blob) return photo.blob;
      if (photo.localPath) {
        const result = isNativePlatform()
          ? await photoCrypto.readDecryptedFile({ path: photo.localPath })
          : await filesystem.readFile({
            path: photo.localPath,
            directory: Directory.Data
          });
        return base64ToBlob(result.data, photo.mime || "image/jpeg");
      }
      if (photo.base64) return base64ToBlob(photo.base64, photo.mime || "image/jpeg");
      return null;
    }

  async function getPhotoUrl(ownerUid, patientId, path) {
      const photoId = path?.startsWith("local://") ? path.slice("local://".length) : path;
      const photo = await getPhoto(ownerUid, photoId);
      if (!photo || photo.patientId !== patientId) return null;
      const blob = await getPhotoBlob(ownerUid, photoId);
      return blob ? createObjectURL(blob) : null;
    }

  async function markPhotoUploaded(ownerUid, photoId, remotePath, remoteUrl) {
      const photo = await getPhoto(ownerUid, photoId);
      if (!photo) return;
      const db = await connection();
      await db.run(
        "INSERT OR REPLACE INTO photos (id, ownerUid, recordJson, version) VALUES (?, ?, ?, ?)",
        [
          photoId,
          ownerUid,
          JSON.stringify({
            ...photo,
            status: "synced",
            remotePath,
            remoteUrl,
            syncedAt: Date.now()
          }),
          photo.version || 0
        ]
      );
    }

  async function deletePhoto(ownerUid, patientId, path) {
      const photoId = path?.startsWith("local://") ? path.slice("local://".length) : path;
      const db = await connection();
      await db.run(
        "DELETE FROM photos WHERE id=? AND ownerUid=?",
        [photoId, ownerUid]
      );
    }

  async function updateOperation(operationId, updater) {
      const db = await connection();
      const result = await db.query(
        "SELECT operationJson FROM outbox WHERE id=?",
        [operationId]
      );
      const operation = result.values?.[0] ? JSON.parse(result.values[0].operationJson) : null;
      if (!operation) return;
      const updated = updater(operation);
      await db.run(
        "UPDATE outbox SET operationJson=?, status=?, retryCount=? WHERE id=?",
        [
          JSON.stringify(updated),
          updated.status,
          updated.retryCount || 0,
          operationId
        ]
      );
    }

  async function markOperationSynced(operationId, ack) {
      await updateOperation(operationId, operation => ({
        ...operation,
        status: "synced",
        synced: true,
        syncedAt: Date.now(),
        ack
      }));
    }

  async function markOperationFailed(operationId, error, nextAttemptAt) {
      await updateOperation(operationId, operation => ({
        ...operation,
        status: "pending",
        retryCount: Number(operation.retryCount || 0) + 1,
        lastError: error.message,
        nextAttemptAt
      }));
    }

  async function markOperationConflict(operationId, conflict) {
      await updateOperation(operationId, operation => ({
        ...operation,
        status: "conflict",
        conflict
      }));
    }

  async function getConflicts(ownerUid) {
      const db = await connection();
      const result = await db.query(
        "SELECT operationJson FROM outbox WHERE ownerUid=? AND status='conflict'",
        [ownerUid]
      );
      return (result.values || []).map(row => JSON.parse(row.operationJson));
    }

  async function resolveConflict(ownerUid, operationId, resolution) {
      const db = await connection();
      const result = await db.query(
        "SELECT operationJson FROM outbox WHERE id=?",
        [operationId]
      );
      const operation = result.values?.[0]
        ? JSON.parse(result.values[0].operationJson)
        : null;
      if (!operation || operation.status !== "conflict") {
        throw new Error("No se encontró el conflicto que intentas resolver.");
      }
      const deviceId = await getDeviceId(ownerUid);
      const resolvedOperation = createOperation({
        deviceId,
        entityType: operation.entityType,
        entityId: operation.entityId,
        action: "update",
        payload: resolution,
        baseVersion: operation.conflict.serverVersion,
        baseValue: operation.conflict.serverValue,
        timestamp: Date.now()
      });
      await db.run(
        "UPDATE outbox SET operationJson=?, status='resolved' WHERE id=?",
        [JSON.stringify({ ...operation, status: "resolved", resolvedAt: Date.now() }), operationId]
      );
      await db.run(
        "INSERT OR REPLACE INTO outbox (id, ownerUid, operationJson, status, retryCount, createdAt) VALUES (?, ?, ?, 'pending', 0, ?)",
        [
          resolvedOperation.id,
          ownerUid,
          JSON.stringify(resolvedOperation),
          Date.now()
        ]
      );
      return resolvedOperation;
    }
  async function seedDemoWorkspace(ownerUid) {
    const current = await loadPortalData(ownerUid);
    if (current.demoSeeded) {
      const error = new Error("Los datos de ejemplo ya fueron cargados para esta cuenta.");
      error.code = "demo/already-seeded";
      throw error;
    }
    if (Object.keys(COLLECTION_TABLES).some(type => current[type]?.length > 0)) {
      const error = new Error("La carga de ejemplo solo está disponible en un espacio de trabajo vacío.");
      error.code = "demo/workspace-not-empty";
      throw error;
    }

    const fixtures = createDemoRecords();
    const patientRecords = fixtures.patients.map(record => ({ id: createId(), ...record }));
    const records = {
      patients: patientRecords,
      followups: fixtures.followups.map(({ patientIndex, ...record }) => ({
        id: createId(),
        ...record,
        patientId: patientRecords[patientIndex].id
      })),
      recipes: fixtures.recipes.map(record => ({ id: createId(), ...record })),
      exercises: fixtures.exercises.map(record => ({ id: createId(), ...record })),
      plans: []
    };
    await commitPortalChanges(ownerUid, {
      create: Object.entries(records).flatMap(([type, collectionRecords]) =>
        collectionRecords.map(({ id, ...data }) => ({ type, id, data }))
      )
    });
    const db = await connection();
    await db.run(
      "UPDATE sync_meta SET demoSeeded=1 WHERE ownerUid=?",
      [ownerUid]
    );
    return { ...records, demoSeeded: true };
  }

  async function addDemoLibraryExamples(ownerUid) {
    const current = await loadPortalData(ownerUid);
    if (!current.demoSeeded) {
      throw new Error("Esta opción solo está disponible para espacios con datos ficticios.");
    }
    const fixtures = createDemoRecords();
    const recipeNames = new Set(current.recipes.map(recipe => String(recipe.name || "").trim().toLowerCase()));
    const exerciseNames = new Set(current.exercises.map(exercise => String(exercise.name || "").trim().toLowerCase()));
    const recipes = fixtures.recipes
      .filter(recipe => !recipeNames.has(recipe.name.trim().toLowerCase()))
      .map(record => ({ id: createId(), ...record }));
    const exercises = fixtures.exercises
      .filter(exercise => !exerciseNames.has(exercise.name.trim().toLowerCase()))
      .map(record => ({ id: createId(), ...record }));
    await commitPortalChanges(ownerUid, {
      create: [
        ...recipes.map(({ id, ...data }) => ({ type: "recipes", id, data })),
        ...exercises.map(({ id, ...data }) => ({ type: "exercises", id, data }))
      ]
    });
    return { recipes, exercises };
  }

  async function close() {
    await connection();
    await sqliteConnection.closeConnection(activeDatabaseName, false);
    connectionPromise = undefined;
  }

  async function clearLocalData(ownerUid) {
    const db = await connection();
    await db.beginTransaction();
    try {
      for (const table of TABLES) {
        await runWithinTransaction(db, `DELETE FROM ${table} WHERE ownerUid=?`, [ownerUid]);
      }
      await db.commitTransaction();
    } catch (error) {
      await db.rollbackTransaction();
      throw error;
    }
  }

  return Object.freeze({
    loadPortalData,
    replaceWorkspace,
    commitPortalChanges,
    newRecordId: createId,
    seedDemoWorkspace,
    addDemoLibraryExamples,
    getPendingOperations,
    markOperationSynced,
    markOperationFailed,
    markOperationConflict,
    getConflicts,
    resolveConflict,
    savePhoto,
    getPhoto,
    getPhotoBlob,
    getPhotoUrl,
    markPhotoUploaded,
    deletePhoto,
    clearLocalData,
    close
  });
}
