import { Capacitor } from "@capacitor/core";
import { CapacitorSQLite, SQLiteConnection } from "@capacitor-community/sqlite";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { createDemoRecords } from "../services/demoData.js";
import { ensurePhotoDirectory } from "../photos/ensurePhotoDirectory.js";
import { NativePhotoCrypto } from "../photos/nativePhotoCrypto.js";
import { initializeEncryptedSqliteDatabase } from "./initializeEncryptedSqliteDatabase.js";

const DATABASE_NAME = "espacio_nutricionista";
const DATABASE_VERSION = 3;
const DATABASE_MIGRATION_LOCK = "sqlite-encryption-migration.lock";

const COLLECTION_TABLES = Object.freeze({
  patients: "patients",
  followups: "consultations",
  planTemplates: "planTemplates",
  planAssignments: "planAssignments",
  recipes: "recipes",
  exercises: "exercises"
});

const TABLES = Object.freeze([
  "patients",
  "consultations",
  "planTemplates",
  "planAssignments",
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
  DROP TABLE IF EXISTS plans;
  CREATE TABLE IF NOT EXISTS planTemplates (
    id TEXT PRIMARY KEY NOT NULL,
    ownerUid TEXT NOT NULL,
    recordJson TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS planTemplates_owner ON planTemplates(ownerUid);
  CREATE TABLE IF NOT EXISTS planAssignments (
    id TEXT PRIMARY KEY NOT NULL,
    ownerUid TEXT NOT NULL,
    recordJson TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS planAssignments_owner ON planAssignments(ownerUid);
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

function assignmentSlotId(patientId, type) {
  return `__assignment_slot__${encodeURIComponent(patientId)}__${type}`;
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
        if (typeof sqliteConnection.isDatabase === "function") {
          const databaseNames = isNativePlatform()
            ? [databaseName, encryptedDatabaseName]
            : [databaseName];
          for (const name of databaseNames) {
            if ((await sqliteConnection.isDatabase(name)).result === true) {
              await CapacitorSQLite.deleteDatabase({ database: name });
            }
          }
        }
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
    const [patients, consultations, planTemplates, planAssignments, recipes, exercises, photos, syncMeta] =
      await Promise.all([
        db.query("SELECT recordJson FROM patients WHERE ownerUid=?", [ownerUid]),
        db.query("SELECT recordJson FROM consultations WHERE ownerUid=?", [ownerUid]),
        db.query("SELECT recordJson FROM planTemplates WHERE ownerUid=?", [ownerUid]),
        db.query("SELECT recordJson FROM planAssignments WHERE ownerUid=?", [ownerUid]),
        db.query("SELECT recordJson FROM recipes WHERE ownerUid=?", [ownerUid]),
        db.query("SELECT recordJson FROM exercises WHERE ownerUid=?", [ownerUid]),
        db.query("SELECT recordJson FROM photos WHERE ownerUid=?", [ownerUid]),
        db.query("SELECT initialized, demoSeeded FROM sync_meta WHERE ownerUid=?", [ownerUid])
      ]);

    return {
      patients: parseRecords(patients.values),
      followups: parseRecords(consultations.values)
        .map(record => ({ ...record, measurements: record.measurements || {} })),
      planTemplates: parseRecords(planTemplates.values),
      planAssignments: parseRecords(planAssignments.values)
        .filter(record => record.recordKind !== "assignment-slot"),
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
        planTemplates: workspace.planTemplates || [],
        planAssignments: (workspace.planAssignments || []).filter(record =>
          record.recordKind !== "assignment-slot"
        ),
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
      for (const record of (workspace.planAssignments || []).filter(record =>
        !record.deletedAt && record.status === "current" && record.recordKind !== "assignment-slot"
      )) {
        const slot = {
          id: assignmentSlotId(record.patientId, record.type),
          ownerUid,
          recordKind: "assignment-slot",
          patientId: record.patientId,
          type: record.type,
          currentAssignmentId: record.id,
          version: 0,
          updatedAt: Date.now()
        };
        await runWithinTransaction(db,
          "INSERT OR REPLACE INTO planAssignments (id, ownerUid, recordJson, version) VALUES (?, ?, ?, 0)",
          [slot.id, ownerUid, JSON.stringify(slot)]
        );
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
    if ([...create, ...update].some(change => change.type === "planAssignments")) {
      throw new Error("Las asignaciones deben guardarse mediante transitionPlanAssignment.");
    }
    if (remove.some(change => change.type === "planTemplates")) {
      throw new Error("Las plantillas no se borran; archívalas en su lugar.");
    }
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

  async function savePlanTemplate(ownerUid, template, expectedVersion) {
    if (!ownerUid || !template?.id || !["nutrition", "training"].includes(template.type)
      || !template.snapshot || template.snapshot.type !== template.type) {
      throw new Error("Los datos de la plantilla no son válidos.");
    }
    if (expectedVersion !== undefined && (!Number.isInteger(expectedVersion) || expectedVersion < 1)) {
      throw new Error("La versión esperada de la plantilla no es válida.");
    }

    const db = await connection();
    const deviceId = await getDeviceId(ownerUid);
    await db.beginTransaction();
    try {
      const result = await db.query(
        "SELECT recordJson, version FROM planTemplates WHERE id=? AND ownerUid=?",
        [template.id, ownerUid]
      );
      const existing = result.values?.[0] ? JSON.parse(result.values[0].recordJson) : null;
      const timestamp = Date.now();
      let record;
      let payload;
      let baseVersion;

      if (expectedVersion === undefined) {
        const collision = await db.query("SELECT id FROM planTemplates WHERE id=?", [template.id]);
        if (collision.values?.length) throw new Error("Ya existe una plantilla con este ID.");
        record = {
          id: template.id,
          ownerUid,
          type: template.type,
          version: 1,
          status: "active",
          snapshot: template.snapshot,
          createdAt: timestamp,
          updatedAt: timestamp
        };
        payload = { ...record };
        delete payload.id;
        baseVersion = 0;
      } else {
        if (!existing) throw new Error("No se encontró una plantilla de esta cuenta.");
        if (existing.version !== expectedVersion) {
          const error = new Error("La plantilla cambió desde que se abrió para editar.");
          error.code = "plan-template/version-conflict";
          throw error;
        }
        if (existing.type !== template.type) {
          throw new Error("No se puede cambiar el tipo de una plantilla existente.");
        }
        record = {
          ...existing,
          snapshot: template.snapshot,
          version: expectedVersion + 1,
          updatedAt: timestamp
        };
        payload = {
          snapshot: record.snapshot,
          version: record.version,
          updatedAt: timestamp
        };
        baseVersion = expectedVersion;
      }

      await runWithinTransaction(db,
        "INSERT OR REPLACE INTO planTemplates (id, ownerUid, recordJson, version) VALUES (?, ?, ?, ?)",
        [template.id, ownerUid, JSON.stringify(record), record.version]
      );
      const operation = createOperation({
        deviceId,
        entityType: "planTemplates",
        entityId: template.id,
        action: "template-save",
        payload,
        baseVersion,
        baseValue: existing,
        timestamp
      });
      await runWithinTransaction(db,
        "INSERT OR REPLACE INTO outbox (id, ownerUid, operationJson, status, retryCount, createdAt) VALUES (?, ?, ?, 'pending', 0, ?)",
        [operation.id, ownerUid, JSON.stringify(operation), timestamp]
      );
      await runWithinTransaction(db,
        "INSERT OR REPLACE INTO sync_meta (ownerUid, deviceId, initialized, demoSeeded, updatedAt) VALUES (?, ?, 1, COALESCE((SELECT demoSeeded FROM sync_meta WHERE ownerUid=?), 0), ?)",
        [ownerUid, deviceId, ownerUid, timestamp]
      );
      await db.commitTransaction();
      return record;
    } catch (error) {
      await db.rollbackTransaction();
      throw error;
    }
  }

  async function setPlanTemplateStatus(ownerUid, templateId, status) {
    if (!ownerUid || !templateId || !["active", "archived"].includes(status)) {
      throw new Error("Los datos para cambiar el estado de la plantilla no son válidos.");
    }
    const db = await connection();
    const deviceId = await getDeviceId(ownerUid);
    await db.beginTransaction();
    try {
      const result = await db.query(
        "SELECT recordJson, version FROM planTemplates WHERE id=? AND ownerUid=?",
        [templateId, ownerUid]
      );
      const existing = result.values?.[0] ? JSON.parse(result.values[0].recordJson) : null;
      if (!existing) throw new Error("No se encontró una plantilla de esta cuenta.");
      if (existing.status === status) {
        await db.commitTransaction();
        return;
      }
      const timestamp = Date.now();
      const record = {
        ...existing,
        status,
        archivedAt: status === "archived" ? timestamp : null,
        updatedAt: timestamp
      };
      await runWithinTransaction(db,
        "INSERT OR REPLACE INTO planTemplates (id, ownerUid, recordJson, version) VALUES (?, ?, ?, ?)",
        [templateId, ownerUid, JSON.stringify(record), record.version]
      );
      const operation = createOperation({
        deviceId,
        entityType: "planTemplates",
        entityId: templateId,
        action: "template-status",
        payload: {
          status,
          archivedAt: record.archivedAt,
          updatedAt: timestamp
        },
        baseVersion: existing.version,
        baseValue: existing,
        timestamp
      });
      await runWithinTransaction(db,
        "INSERT OR REPLACE INTO outbox (id, ownerUid, operationJson, status, retryCount, createdAt) VALUES (?, ?, ?, 'pending', 0, ?)",
        [operation.id, ownerUid, JSON.stringify(operation), timestamp]
      );
      await runWithinTransaction(db,
        "INSERT OR REPLACE INTO sync_meta (ownerUid, deviceId, initialized, demoSeeded, updatedAt) VALUES (?, ?, 1, COALESCE((SELECT demoSeeded FROM sync_meta WHERE ownerUid=?), 0), ?)",
        [ownerUid, deviceId, ownerUid, timestamp]
      );
      await db.commitTransaction();
    } catch (error) {
      await db.rollbackTransaction();
      throw error;
    }
  }

  async function transitionPlanAssignment(ownerUid, input) {
    if (!ownerUid) throw new Error("Se requiere una cuenta autenticada para guardar la asignación.");
    if (!input || typeof input.patientId !== "string" || !input.patientId
      || (input.type !== "nutrition" && input.type !== "training")
      || !/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveFrom)) {
      throw new Error("Los datos del paciente, tipo o fecha de vigencia no son válidos.");
    }
    const next = input.next;
    if (!next || typeof next.id !== "string" || !next.id
      || next.patientId !== input.patientId || next.type !== input.type
      || next.status !== "current" || next.effectiveFrom !== input.effectiveFrom
      || next.effectiveTo != null || !next.planSnapshot || next.planSnapshot.type !== input.type) {
      throw new Error("La nueva asignación no coincide con los datos de la transición.");
    }
    const isPersonalized = typeof next.sourceTemplateId === "string" && Boolean(next.sourceTemplateId);
    const isDirect = typeof next.templateId === "string" && Boolean(next.templateId);
    if (isPersonalized === isDirect) {
      throw new Error("La asignación debe ser directa o personalizada, pero no ambas.");
    }

    const db = await connection();
    const deviceId = await getDeviceId(ownerUid);
    await db.beginTransaction();
    try {
      const slotId = assignmentSlotId(input.patientId, input.type);
      const [patientResult, slotResult] = await Promise.all([
        db.query("SELECT recordJson FROM patients WHERE id=? AND ownerUid=?", [input.patientId, ownerUid]),
        db.query("SELECT recordJson, version FROM planAssignments WHERE id=? AND ownerUid=?", [slotId, ownerUid])
      ]);
      const patient = patientResult.values?.[0]
        ? JSON.parse(patientResult.values[0].recordJson)
        : null;
      const slot = slotResult.values?.[0] ? JSON.parse(slotResult.values[0].recordJson) : null;
      if (!patient || patient.deletedAt) throw new Error("No se encontró un paciente de esta cuenta.");
      if (slot && (slot.recordKind !== "assignment-slot" || slot.patientId !== input.patientId
        || slot.type !== input.type)) {
        throw new Error("El registro de asignación vigente no es válido.");
      }
      const currentId = slot?.currentAssignmentId || null;
      if (Object.prototype.hasOwnProperty.call(input, "expectedCurrentId")
        && input.expectedCurrentId !== undefined && input.expectedCurrentId !== currentId) {
        const error = new Error("La asignación vigente cambió; vuelve a cargar el paciente.");
        error.code = "plan-assignment/current-conflict";
        throw error;
      }
      const currentResult = currentId
        ? await db.query("SELECT recordJson, version FROM planAssignments WHERE id=? AND ownerUid=?", [currentId, ownerUid])
        : null;
      const current = currentResult?.values?.[0]
        ? JSON.parse(currentResult.values[0].recordJson)
        : null;
      const sourceTemplateId = isPersonalized ? next.sourceTemplateId : next.templateId;
      const templateResult = await db.query(
        "SELECT recordJson, version FROM planTemplates WHERE id=? AND ownerUid=?",
        [sourceTemplateId, ownerUid]
      );
      const template = templateResult.values?.[0]
        ? JSON.parse(templateResult.values[0].recordJson)
        : null;
      if (!template || template.type !== input.type
        || (isDirect && (template.status !== "active" || template.version !== next.templateVersion))) {
        throw new Error("No se encontró una plantilla válida de este tipo en esta cuenta.");
      }
      if (currentId && (!current || current.patientId !== input.patientId
        || current.type !== input.type || current.status !== "current")) {
        throw new Error("La asignación vigente no coincide con el paciente y tipo.");
      }
      if (currentId && input.effectiveFrom < current.effectiveFrom) {
        throw new Error("La nueva asignación no puede comenzar antes de la vigente.");
      }
      const duplicate = await db.query(
        "SELECT id FROM planAssignments WHERE id=? AND ownerUid=?",
        [next.id, ownerUid]
      );
      if (next.id === currentId || duplicate.values?.length) {
        throw new Error("El ID de la nueva asignación ya está en uso.");
      }

      const timestamp = Date.now();
      const assigned = {
        ...next,
        ownerUid,
        planSnapshot: isDirect ? template.snapshot : next.planSnapshot,
        version: 1,
        updatedAt: timestamp
      };
      if (current) {
        const ended = {
          ...current,
          status: "ended",
          effectiveTo: input.effectiveFrom,
          version: Number(currentResult.values[0].version || 0) + 1,
          updatedAt: timestamp
        };
        await runWithinTransaction(db,
          "INSERT OR REPLACE INTO planAssignments (id, ownerUid, recordJson, version) VALUES (?, ?, ?, ?)",
          [current.id, ownerUid, JSON.stringify(ended), ended.version]
        );
      }
      const control = {
        id: slotId,
        ownerUid,
        recordKind: "assignment-slot",
        patientId: input.patientId,
        type: input.type,
        currentAssignmentId: next.id,
        version: Number(slotResult.values?.[0]?.version || 0) + 1,
        updatedAt: timestamp
      };
      await runWithinTransaction(db,
        "INSERT INTO planAssignments (id, ownerUid, recordJson, version) VALUES (?, ?, ?, 1)",
        [assigned.id, ownerUid, JSON.stringify(assigned)]
      );
      await runWithinTransaction(db,
        "INSERT OR REPLACE INTO planAssignments (id, ownerUid, recordJson, version) VALUES (?, ?, ?, ?)",
        [control.id, ownerUid, JSON.stringify(control), control.version]
      );
      const operation = createOperation({
        deviceId,
        entityType: "planAssignments",
        entityId: next.id,
        action: "transition",
        payload: { ...input, next: assigned },
        baseVersion: Number(currentResult?.values?.[0]?.version || 0),
        baseValue: current || null,
        timestamp
      });
      await runWithinTransaction(db,
        "INSERT OR REPLACE INTO outbox (id, ownerUid, operationJson, status, retryCount, createdAt) VALUES (?, ?, ?, 'pending', 0, ?)",
        [operation.id, ownerUid, JSON.stringify(operation), timestamp]
      );
      await runWithinTransaction(db,
        "INSERT OR REPLACE INTO sync_meta (ownerUid, deviceId, initialized, demoSeeded, updatedAt) VALUES (?, ?, 1, COALESCE((SELECT demoSeeded FROM sync_meta WHERE ownerUid=?), 0), ?)",
        [ownerUid, deviceId, ownerUid, timestamp]
      );
      await db.commitTransaction();
      return assigned;
    } catch (error) {
      await db.rollbackTransaction();
      throw error;
    }
  }

  async function endPlanAssignment(ownerUid, patientId, type, expectedCurrentId, effectiveTo) {
    if (!ownerUid || !patientId || !["nutrition", "training"].includes(type)
      || !expectedCurrentId || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveTo)) {
      throw new Error("Los datos para terminar la asignación no son válidos.");
    }
    const db = await connection();
    const deviceId = await getDeviceId(ownerUid);
    await db.beginTransaction();
    try {
      const slotId = assignmentSlotId(patientId, type);
      const [patientResult, slotResult, currentResult] = await Promise.all([
        db.query("SELECT recordJson FROM patients WHERE id=? AND ownerUid=?", [patientId, ownerUid]),
        db.query("SELECT recordJson, version FROM planAssignments WHERE id=? AND ownerUid=?", [slotId, ownerUid]),
        db.query("SELECT recordJson, version FROM planAssignments WHERE id=? AND ownerUid=?", [expectedCurrentId, ownerUid])
      ]);
      const patient = patientResult.values?.[0]
        ? JSON.parse(patientResult.values[0].recordJson)
        : null;
      const slot = slotResult.values?.[0] ? JSON.parse(slotResult.values[0].recordJson) : null;
      const current = currentResult.values?.[0]
        ? JSON.parse(currentResult.values[0].recordJson)
        : null;
      if (!patient || patient.deletedAt) throw new Error("No se encontró un paciente de esta cuenta.");
      if (!slot || slot.recordKind !== "assignment-slot" || slot.patientId !== patientId
        || slot.type !== type || slot.currentAssignmentId !== expectedCurrentId) {
        const error = new Error("La asignación vigente cambió; vuelve a cargar el paciente.");
        error.code = "plan-assignment/current-conflict";
        throw error;
      }
      if (!current || current.patientId !== patientId || current.type !== type
        || current.status !== "current") {
        throw new Error("La asignación vigente no coincide con el paciente y tipo.");
      }
      if (effectiveTo < current.effectiveFrom) {
        throw new Error("La fecha de término no puede ser anterior al inicio de la asignación.");
      }

      const timestamp = Date.now();
      const ended = {
        ...current,
        status: "ended",
        effectiveTo,
        version: Number(currentResult.values[0].version || 0) + 1,
        updatedAt: timestamp
      };
      const updatedSlot = {
        ...slot,
        currentAssignmentId: null,
        version: Number(slotResult.values[0].version || 0) + 1,
        updatedAt: timestamp
      };
      await runWithinTransaction(db,
        "INSERT OR REPLACE INTO planAssignments (id, ownerUid, recordJson, version) VALUES (?, ?, ?, ?)",
        [expectedCurrentId, ownerUid, JSON.stringify(ended), ended.version]
      );
      await runWithinTransaction(db,
        "INSERT OR REPLACE INTO planAssignments (id, ownerUid, recordJson, version) VALUES (?, ?, ?, ?)",
        [slotId, ownerUid, JSON.stringify(updatedSlot), updatedSlot.version]
      );
      const operation = createOperation({
        deviceId,
        entityType: "planAssignments",
        entityId: expectedCurrentId,
        action: "end",
        payload: { patientId, type, expectedCurrentId, effectiveTo },
        baseVersion: Number(currentResult.values[0].version || 0),
        baseValue: current,
        timestamp
      });
      await runWithinTransaction(db,
        "INSERT OR REPLACE INTO outbox (id, ownerUid, operationJson, status, retryCount, createdAt) VALUES (?, ?, ?, 'pending', 0, ?)",
        [operation.id, ownerUid, JSON.stringify(operation), timestamp]
      );
      await runWithinTransaction(db,
        "INSERT OR REPLACE INTO sync_meta (ownerUid, deviceId, initialized, demoSeeded, updatedAt) VALUES (?, ?, 1, COALESCE((SELECT demoSeeded FROM sync_meta WHERE ownerUid=?), 0), ?)",
        [ownerUid, deviceId, ownerUid, timestamp]
      );
      await db.commitTransaction();
      return ended;
    } catch (error) {
      await db.rollbackTransaction();
      throw error;
    }
  }

  async function deletePatientCascade(ownerUid, patientId, effectiveTo) {
    if (!ownerUid || !patientId || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveTo)) {
      throw new Error("Los datos para eliminar al paciente no son válidos.");
    }
    const db = await connection();
    const deviceId = await getDeviceId(ownerUid);
    await db.beginTransaction();
    try {
      const [patientResult, assignmentResult, followupResult] = await Promise.all([
        db.query("SELECT recordJson, version FROM patients WHERE id=? AND ownerUid=?", [patientId, ownerUid]),
        db.query("SELECT id, recordJson, version FROM planAssignments WHERE ownerUid=?", [ownerUid]),
        db.query("SELECT id, recordJson FROM consultations WHERE ownerUid=?", [ownerUid])
      ]);
      const patientRow = patientResult.values?.[0];
      const patient = patientRow ? JSON.parse(patientRow.recordJson) : null;
      if (!patient || patient.deletedAt) throw new Error("No se encontró un paciente de esta cuenta.");

      const patientAssignments = (assignmentResult.values || [])
        .map(row => ({ id: row.id, ...JSON.parse(row.recordJson), storageVersion: row.version }))
        .filter(record => record.patientId === patientId);
      const patientFollowups = (followupResult.values || [])
        .map(row => ({ id: row.id, ...JSON.parse(row.recordJson) }))
        .filter(record => record.patientId === patientId);
      const endedCurrentAssignments = patientAssignments
        .filter(record => record.recordKind !== "assignment-slot" && record.status === "current")
        .map(record => ({
          id: record.id,
          effectiveTo: effectiveTo < record.effectiveFrom ? record.effectiveFrom : effectiveTo
        }));
      const timestamp = Date.now();

      for (const { id, effectiveTo: assignmentEndDate } of endedCurrentAssignments) {
        const current = patientAssignments.find(record => record.id === id);
        const ended = {
          ...current,
          status: "ended",
          effectiveTo: assignmentEndDate,
          version: Number(current.storageVersion || 0) + 1,
          updatedAt: timestamp
        };
        await runWithinTransaction(db,
          "INSERT OR REPLACE INTO planAssignments (id, ownerUid, recordJson, version) VALUES (?, ?, ?, ?)",
          [id, ownerUid, JSON.stringify(ended), ended.version]
        );
      }
      for (const assignment of patientAssignments) {
        await runWithinTransaction(db, "DELETE FROM planAssignments WHERE id=? AND ownerUid=?", [assignment.id, ownerUid]);
      }
      for (const followup of patientFollowups) {
        await runWithinTransaction(db, "DELETE FROM consultations WHERE id=? AND ownerUid=?", [followup.id, ownerUid]);
      }
      await runWithinTransaction(db, "DELETE FROM patients WHERE id=? AND ownerUid=?", [patientId, ownerUid]);

      const operation = createOperation({
        deviceId,
        entityType: "patients",
        entityId: patientId,
        action: "delete-cascade",
        payload: {
          patientId,
          effectiveTo,
          assignmentIds: patientAssignments
            .filter(record => record.recordKind !== "assignment-slot")
            .map(record => record.id),
          slotTypes: ["nutrition", "training"],
          followupIds: patientFollowups.map(record => record.id),
          endedCurrentAssignments
        },
        baseVersion: Number(patientRow.version || 0),
        baseValue: patient,
        timestamp
      });
      await runWithinTransaction(db,
        "INSERT OR REPLACE INTO outbox (id, ownerUid, operationJson, status, retryCount, createdAt) VALUES (?, ?, ?, 'pending', 0, ?)",
        [operation.id, ownerUid, JSON.stringify(operation), timestamp]
      );
      await runWithinTransaction(db,
        "INSERT OR REPLACE INTO sync_meta (ownerUid, deviceId, initialized, demoSeeded, updatedAt) VALUES (?, ?, 1, COALESCE((SELECT demoSeeded FROM sync_meta WHERE ownerUid=?), 0), ?)",
        [ownerUid, deviceId, ownerUid, timestamp]
      );
      await db.commitTransaction();
      return {
        assignmentIds: patientAssignments.map(record => record.id),
        followupIds: patientFollowups.map(record => record.id)
      };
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
      planTemplates: fixtures.planTemplates,
      planAssignments: []
    };
    await commitPortalChanges(ownerUid, {
      create: Object.entries(records).flatMap(([type, collectionRecords]) =>
        type === "planAssignments"
          ? []
          : collectionRecords.map(({ id, ...data }) => ({ type, id, data }))
      )
    });
    const planAssignments = [];
    for (const assignment of fixtures.planAssignments) {
      planAssignments.push(await transitionPlanAssignment(ownerUid, {
        patientId: assignment.patientId,
        type: assignment.type,
        effectiveFrom: assignment.effectiveFrom,
        expectedCurrentId: null,
        next: assignment
      }));
    }
    records.planAssignments = planAssignments;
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
    savePlanTemplate,
    setPlanTemplateStatus,
    transitionPlanAssignment,
    endPlanAssignment,
    deletePatientCascade,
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
