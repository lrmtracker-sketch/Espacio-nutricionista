const DATABASE_NAME = "espacio-nutricionista";
const DATABASE_VERSION = 3;

const COLLECTION_STORES = Object.freeze({
  patients: "patients",
  followups: "consultations",
  planTemplates: "planTemplates",
  planAssignments: "planAssignments",
  recipes: "recipes",
  exercises: "exercises"
});

const STORE_NAMES = Object.freeze([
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

function getDatabaseName(databaseName) {
  return databaseName || DATABASE_NAME;
}

function requireIndexedDb(indexedDB) {
  if (!indexedDB) throw new Error("IndexedDB no está disponible en este navegador.");
  return indexedDB;
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
  });
}

function transactionToPromise(transaction) {
  return new Promise((resolve, reject) => {
    transaction.addEventListener("complete", () => resolve());
    transaction.addEventListener("abort", () => reject(transaction.error));
    transaction.addEventListener("error", () => reject(transaction.error));
  });
}

function openDatabase(indexedDB, databaseName) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(getDatabaseName(databaseName), DATABASE_VERSION);
    request.addEventListener("upgradeneeded", () => {
      const database = request.result;
      Array.from(database.objectStoreNames).forEach(storeName => database.deleteObjectStore(storeName));
      STORE_NAMES.filter(storeName => storeName !== "sync_meta").forEach(storeName => {
        const store = database.createObjectStore(storeName, { keyPath: "id" });
        store.createIndex("ownerUid", "ownerUid", { unique: false });
      });
      database.createObjectStore("sync_meta", { keyPath: "ownerUid" });
    });
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
  });
}

function getStoreName(type) {
  const storeName = COLLECTION_STORES[type];
  if (!storeName) throw new Error(`Tipo de registro no válido: ${type}`);
  return storeName;
}

function normalizeRecord(ownerUid, id, data, existing) {
  return {
    ...existing,
    ...data,
    id,
    ownerUid,
    version: Number(existing?.version || 0) + 1,
    updatedAt: Date.now()
  };
}

function getAllByOwner(store, ownerUid) {
  return requestToPromise(store.index("ownerUid").getAll(ownerUid));
}

async function clearOwnerRecords(store, ownerUid) {
  const records = await getAllByOwner(store, ownerUid);
  records.forEach(record => store.delete(record.id));
}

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
  ownerUid,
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
    ownerUid,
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

function assignmentSlotId(patientId, type) {
  return `__assignment_slot__${encodeURIComponent(patientId)}__${type}`;
}

export function createIndexedDbPortalData({
  indexedDB = globalThis.indexedDB,
  databaseName = DATABASE_NAME
} = {}) {
  const idb = requireIndexedDb(indexedDB);
  let databasePromise;

  function database() {
    databasePromise ||= openDatabase(idb, databaseName);
    return databasePromise;
  }

  async function loadPortalData(ownerUid) {
    if (!ownerUid) throw new Error("Se requiere una cuenta autenticada para cargar los datos.");
    const db = await database();
    const transaction = db.transaction([...STORE_NAMES], "readonly");
    const [patients, consultations, planTemplates, planAssignments, recipes, exercises, photos, syncMeta] =
      await Promise.all([
        getAllByOwner(transaction.objectStore("patients"), ownerUid),
        getAllByOwner(transaction.objectStore("consultations"), ownerUid),
        getAllByOwner(transaction.objectStore("planTemplates"), ownerUid),
        getAllByOwner(transaction.objectStore("planAssignments"), ownerUid),
        getAllByOwner(transaction.objectStore("recipes"), ownerUid),
        getAllByOwner(transaction.objectStore("exercises"), ownerUid),
        getAllByOwner(transaction.objectStore("photos"), ownerUid),
        requestToPromise(transaction.objectStore("sync_meta").get(ownerUid))
      ]);
    await transactionToPromise(transaction);

    return {
      patients: patients.filter(record => !record.deletedAt),
      followups: consultations
        .filter(record => !record.deletedAt)
        .map(record => ({ ...record, measurements: record.measurements || {} })),
      planTemplates: planTemplates.filter(record => !record.deletedAt),
      planAssignments: planAssignments.filter(record =>
        !record.deletedAt && record.recordKind !== "assignment-slot"
      ),
      recipes: recipes.filter(record => !record.deletedAt),
      exercises: exercises.filter(record => !record.deletedAt),
      photos: photos.filter(record => !record.deletedAt),
      demoSeeded: syncMeta?.demoSeeded === true,
      initialized: syncMeta?.initialized === true
    };
  }

  async function replaceWorkspace(ownerUid, workspace) {
    if (!ownerUid) throw new Error("Se requiere una cuenta autenticada para guardar los datos.");
    const db = await database();
    const transaction = db.transaction([...STORE_NAMES], "readwrite");
    const stores = Object.fromEntries(STORE_NAMES.map(name => [name, transaction.objectStore(name)]));

    await Promise.all(
      ["patients", "consultations", "planTemplates", "planAssignments", "recipes", "exercises", "photos"]
        .map(storeName => clearOwnerRecords(stores[storeName], ownerUid))
    );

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
    Object.entries(collectionRecords).forEach(([storeName, records]) => {
      records.forEach(record => {
        if (!record.deletedAt) {
          stores[storeName].put({ ...record, ownerUid, version: Number(record.version || 0) });
        }
      });
    });
    (workspace.planAssignments || [])
      .filter(record => !record.deletedAt && record.status === "current"
        && record.recordKind !== "assignment-slot")
      .forEach(record => {
        stores.planAssignments.put({
          id: assignmentSlotId(record.patientId, record.type),
          ownerUid,
          recordKind: "assignment-slot",
          patientId: record.patientId,
          type: record.type,
          currentAssignmentId: record.id,
          version: 0,
          updatedAt: Date.now()
        });
      });
    stores.sync_meta.put({
      ownerUid,
      initialized: true,
      demoSeeded: workspace.demoSeeded === true,
      updatedAt: Date.now()
    });
    await transactionToPromise(transaction);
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

    const db = await database();
    const deviceId = await getDeviceId(ownerUid);
    const transaction = db.transaction([...STORE_NAMES], "readwrite");
    const pending = [];
    const outbox = transaction.objectStore("outbox");

    create.forEach(({ type, id, data }) => {
      const store = transaction.objectStore(getStoreName(type));
      pending.push(requestToPromise(store.get(id)).then(existing => {
        const record = normalizeRecord(ownerUid, id, data, existing);
        store.put(record);
        outbox.put(createOperation({
          ownerUid,
          deviceId,
          entityType: type,
          entityId: id,
          action: "create",
          payload: data,
          baseVersion: Number(existing?.version || 0),
          baseValue: existing,
          timestamp: Date.now()
        }));
      }));
    });
    update.forEach(({ type, id, data }) => {
      const store = transaction.objectStore(getStoreName(type));
      pending.push(requestToPromise(store.get(id)).then(existing => {
        const record = normalizeRecord(ownerUid, id, data, existing);
        store.put(record);
        outbox.put(createOperation({
          ownerUid,
          deviceId,
          entityType: type,
          entityId: id,
          action: "update",
          payload: data,
          baseVersion: Number(existing?.version || 0),
          baseValue: existing,
          timestamp: Date.now()
        }));
      }));
    });
    remove.forEach(({ type, id }) => {
      const store = transaction.objectStore(getStoreName(type));
      pending.push(requestToPromise(store.get(id)).then(existing => {
        const deletedAt = Date.now();
        const record = {
          ...existing,
          id,
          ownerUid,
          deletedAt,
          version: Number(existing?.version || 0) + 1,
          updatedAt: deletedAt
        };
        store.put(record);
        outbox.put(createOperation({
          ownerUid,
          deviceId,
          entityType: type,
          entityId: id,
          action: "delete",
          payload: { deletedAt },
          baseVersion: Number(existing?.version || 0),
          baseValue: existing,
          timestamp: Date.now()
        }));
      }));
    });
    pending.push(
      requestToPromise(transaction.objectStore("sync_meta").get(ownerUid)).then(meta => {
        transaction.objectStore("sync_meta").put({
          ...meta,
          ownerUid,
          initialized: true,
          updatedAt: Date.now()
        });
      })
    );

    await Promise.all(pending);
    await transactionToPromise(transaction);
  }

  async function savePlanTemplate(ownerUid, template, expectedVersion) {
    if (!ownerUid || !template?.id || !["nutrition", "training"].includes(template.type)
      || !template.snapshot || template.snapshot.type !== template.type) {
      throw new Error("Los datos de la plantilla no son válidos.");
    }
    if (expectedVersion !== undefined && (!Number.isInteger(expectedVersion) || expectedVersion < 1)) {
      throw new Error("La versión esperada de la plantilla no es válida.");
    }

    const db = await database();
    const deviceId = await getDeviceId(ownerUid);
    const transaction = db.transaction(["planTemplates", "outbox", "sync_meta"], "readwrite");
    const templates = transaction.objectStore("planTemplates");
    const existing = await requestToPromise(templates.get(template.id));
    const timestamp = Date.now();
    let record;
    let payload;
    let baseVersion;

    if (expectedVersion === undefined) {
      if (existing) {
        transaction.abort();
        throw new Error("Ya existe una plantilla con este ID.");
      }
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
      if (!existing || existing.ownerUid !== ownerUid) {
        transaction.abort();
        throw new Error("No se encontró una plantilla de esta cuenta.");
      }
      if (existing.version !== expectedVersion) {
        transaction.abort();
        const error = new Error("La plantilla cambió desde que se abrió para editar.");
        error.code = "plan-template/version-conflict";
        throw error;
      }
      if (existing.type !== template.type) {
        transaction.abort();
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

    templates.put(record);
    transaction.objectStore("outbox").put(createOperation({
      ownerUid,
      deviceId,
      entityType: "planTemplates",
      entityId: template.id,
      action: "template-save",
      payload,
      baseVersion,
      baseValue: existing || null,
      timestamp
    }));
    transaction.objectStore("sync_meta").put({
      ownerUid,
      deviceId,
      initialized: true,
      updatedAt: timestamp
    });
    await transactionToPromise(transaction);
    return record;
  }

  async function setPlanTemplateStatus(ownerUid, templateId, status) {
    if (!ownerUid || !templateId || !["active", "archived"].includes(status)) {
      throw new Error("Los datos para cambiar el estado de la plantilla no son válidos.");
    }
    const db = await database();
    const deviceId = await getDeviceId(ownerUid);
    const transaction = db.transaction(["planTemplates", "outbox", "sync_meta"], "readwrite");
    const templates = transaction.objectStore("planTemplates");
    const existing = await requestToPromise(templates.get(templateId));
    if (!existing || existing.ownerUid !== ownerUid) {
      transaction.abort();
      throw new Error("No se encontró una plantilla de esta cuenta.");
    }
    if (existing.status === status) {
      await transactionToPromise(transaction);
      return;
    }
    const timestamp = Date.now();
    const record = {
      ...existing,
      status,
      archivedAt: status === "archived" ? timestamp : null,
      updatedAt: timestamp
    };
    templates.put(record);
    transaction.objectStore("outbox").put(createOperation({
      ownerUid,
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
    }));
    transaction.objectStore("sync_meta").put({
      ownerUid,
      deviceId,
      initialized: true,
      updatedAt: timestamp
    });
    await transactionToPromise(transaction);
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

    const db = await database();
    const deviceId = await getDeviceId(ownerUid);
    const transaction = db.transaction(
      ["patients", "planTemplates", "planAssignments", "outbox", "sync_meta"],
      "readwrite"
    );
    const patients = transaction.objectStore("patients");
    const templates = transaction.objectStore("planTemplates");
    const assignments = transaction.objectStore("planAssignments");
    const slotId = assignmentSlotId(input.patientId, input.type);
    const [patient, slot] = await Promise.all([
      requestToPromise(patients.get(input.patientId)),
      requestToPromise(assignments.get(slotId))
    ]);
    if (!patient || patient.ownerUid !== ownerUid || patient.deletedAt) {
      transaction.abort();
      throw new Error("No se encontró un paciente de esta cuenta.");
    }
    if (slot && (slot.recordKind !== "assignment-slot" || slot.ownerUid !== ownerUid
      || slot.patientId !== input.patientId || slot.type !== input.type)) {
      transaction.abort();
      throw new Error("El registro de asignación vigente no es válido.");
    }
    const currentId = slot?.currentAssignmentId || null;
    if (Object.prototype.hasOwnProperty.call(input, "expectedCurrentId")
      && input.expectedCurrentId !== undefined && input.expectedCurrentId !== currentId) {
      transaction.abort();
      const error = new Error("La asignación vigente cambió; vuelve a cargar el paciente.");
      error.code = "plan-assignment/current-conflict";
      throw error;
    }
    const current = currentId ? await requestToPromise(assignments.get(currentId)) : null;
    const sourceTemplateId = isPersonalized ? next.sourceTemplateId : next.templateId;
    const template = await requestToPromise(templates.get(sourceTemplateId));
    if (!template || template.ownerUid !== ownerUid || template.type !== input.type
      || (isDirect && (template.status !== "active" || template.version !== next.templateVersion))) {
      transaction.abort();
      throw new Error("No se encontró una plantilla válida de este tipo en esta cuenta.");
    }
    if (currentId && (!current || current.ownerUid !== ownerUid
      || current.patientId !== input.patientId || current.type !== input.type
      || current.status !== "current")) {
      transaction.abort();
      throw new Error("La asignación vigente no coincide con el paciente y tipo.");
    }
    if (currentId && input.effectiveFrom < current.effectiveFrom) {
      transaction.abort();
      throw new Error("La nueva asignación no puede comenzar antes de la vigente.");
    }
    if (next.id === currentId || await requestToPromise(assignments.get(next.id))) {
      transaction.abort();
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
      assignments.put({
        ...current,
        status: "ended",
        effectiveTo: input.effectiveFrom,
        version: Number(current.version || 0) + 1,
        updatedAt: timestamp
      });
    }
    assignments.put(assigned);
    assignments.put({
      id: slotId,
      ownerUid,
      recordKind: "assignment-slot",
      patientId: input.patientId,
      type: input.type,
      currentAssignmentId: next.id,
      version: Number(slot?.version || 0) + 1,
      updatedAt: timestamp
    });
    transaction.objectStore("outbox").put(createOperation({
      ownerUid,
      deviceId,
      entityType: "planAssignments",
      entityId: next.id,
      action: "transition",
      payload: { ...input, next: assigned },
      baseVersion: Number(current?.version || 0),
      baseValue: current || null,
      timestamp
    }));
    transaction.objectStore("sync_meta").put({
      ownerUid,
      deviceId,
      initialized: true,
      updatedAt: timestamp
    });
    await transactionToPromise(transaction);
    return assigned;
  }

  async function endPlanAssignment(ownerUid, patientId, type, expectedCurrentId, effectiveTo) {
    if (!ownerUid || !patientId || !["nutrition", "training"].includes(type)
      || !expectedCurrentId || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveTo)) {
      throw new Error("Los datos para terminar la asignación no son válidos.");
    }
    const db = await database();
    const deviceId = await getDeviceId(ownerUid);
    const transaction = db.transaction(
      ["patients", "planAssignments", "outbox", "sync_meta"],
      "readwrite"
    );
    const patients = transaction.objectStore("patients");
    const assignments = transaction.objectStore("planAssignments");
    const slotId = assignmentSlotId(patientId, type);
    const [patient, slot, current] = await Promise.all([
      requestToPromise(patients.get(patientId)),
      requestToPromise(assignments.get(slotId)),
      requestToPromise(assignments.get(expectedCurrentId))
    ]);
    if (!patient || patient.ownerUid !== ownerUid || patient.deletedAt) {
      transaction.abort();
      throw new Error("No se encontró un paciente de esta cuenta.");
    }
    if (!slot || slot.ownerUid !== ownerUid || slot.recordKind !== "assignment-slot"
      || slot.patientId !== patientId || slot.type !== type
      || slot.currentAssignmentId !== expectedCurrentId) {
      transaction.abort();
      const error = new Error("La asignación vigente cambió; vuelve a cargar el paciente.");
      error.code = "plan-assignment/current-conflict";
      throw error;
    }
    if (!current || current.ownerUid !== ownerUid || current.patientId !== patientId
      || current.type !== type || current.status !== "current") {
      transaction.abort();
      throw new Error("La asignación vigente no coincide con el paciente y tipo.");
    }
    if (effectiveTo < current.effectiveFrom) {
      transaction.abort();
      throw new Error("La fecha de término no puede ser anterior al inicio de la asignación.");
    }

    const timestamp = Date.now();
    const ended = {
      ...current,
      status: "ended",
      effectiveTo,
      version: Number(current.version || 0) + 1,
      updatedAt: timestamp
    };
    assignments.put(ended);
    assignments.put({
      ...slot,
      currentAssignmentId: null,
      version: Number(slot.version || 0) + 1,
      updatedAt: timestamp
    });
    transaction.objectStore("outbox").put(createOperation({
      ownerUid,
      deviceId,
      entityType: "planAssignments",
      entityId: expectedCurrentId,
      action: "end",
      payload: { patientId, type, expectedCurrentId, effectiveTo },
      baseVersion: Number(current.version || 0),
      baseValue: current,
      timestamp
    }));
    transaction.objectStore("sync_meta").put({
      ownerUid,
      deviceId,
      initialized: true,
      updatedAt: timestamp
    });
    await transactionToPromise(transaction);
    return ended;
  }

  async function deletePatientCascade(ownerUid, patientId, effectiveTo) {
    if (!ownerUid || !patientId || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveTo)) {
      throw new Error("Los datos para eliminar al paciente no son válidos.");
    }
    const db = await database();
    const deviceId = await getDeviceId(ownerUid);
    const transaction = db.transaction(
      ["patients", "consultations", "planAssignments", "outbox", "sync_meta"],
      "readwrite"
    );
    const patients = transaction.objectStore("patients");
    const consultations = transaction.objectStore("consultations");
    const assignments = transaction.objectStore("planAssignments");
    const [patient, allConsultations, allAssignments] = await Promise.all([
      requestToPromise(patients.get(patientId)),
      getAllByOwner(consultations, ownerUid),
      getAllByOwner(assignments, ownerUid)
    ]);
    if (!patient || patient.ownerUid !== ownerUid || patient.deletedAt) {
      transaction.abort();
      throw new Error("No se encontró un paciente de esta cuenta.");
    }
    const patientAssignments = allAssignments.filter(record => record.patientId === patientId);
    const patientFollowups = allConsultations.filter(record => record.patientId === patientId);
    const endedCurrentAssignments = patientAssignments
      .filter(record => record.recordKind !== "assignment-slot" && record.status === "current")
      .map(record => ({
        id: record.id,
        effectiveTo: effectiveTo < record.effectiveFrom ? record.effectiveFrom : effectiveTo
      }));
    for (const { id, effectiveTo: assignmentEndDate } of endedCurrentAssignments) {
      const current = patientAssignments.find(record => record.id === id);
      assignments.put({
        ...current,
        status: "ended",
        effectiveTo: assignmentEndDate,
        version: Number(current.version || 0) + 1,
        updatedAt: Date.now()
      });
    }
    patientAssignments.forEach(record => assignments.delete(record.id));
    patientFollowups.forEach(record => consultations.delete(record.id));
    patients.delete(patientId);
    const timestamp = Date.now();
    transaction.objectStore("outbox").put(createOperation({
      ownerUid,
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
      baseVersion: Number(patient.version || 0),
      baseValue: patient,
      timestamp
    }));
    transaction.objectStore("sync_meta").put({
      ownerUid,
      deviceId,
      initialized: true,
      updatedAt: timestamp
    });
    await transactionToPromise(transaction);
    return { assignmentIds: patientAssignments.map(record => record.id), followupIds: patientFollowups.map(record => record.id) };
  }

  async function getDeviceId(ownerUid) {
    const db = await database();
    const transaction = db.transaction("sync_meta", "readwrite");
    const meta = await requestToPromise(transaction.objectStore("sync_meta").get(ownerUid));
    if (meta?.deviceId) {
      await transactionToPromise(transaction);
      return meta.deviceId;
    }
    const deviceId = createId();
    transaction.objectStore("sync_meta").put({
      ...meta,
      ownerUid,
      deviceId,
      updatedAt: Date.now()
    });
    await transactionToPromise(transaction);
    return deviceId;
  }

  async function getPendingOperations(ownerUid, limit = 20) {
    const db = await database();
    const transaction = db.transaction("outbox", "readonly");
    const operations = await getAllByOwner(transaction.objectStore("outbox"), ownerUid);
    await transactionToPromise(transaction);
    const now = Date.now();
    return operations
      .filter(operation => operation.status === "pending" && operation.nextAttemptAt <= now)
      .sort((left, right) => left.timestamp - right.timestamp)
      .slice(0, limit);
  }

  async function savePhoto(ownerUid, patientId, file, followupId = "", caption = "") {
    if (!ownerUid || !patientId) throw new Error("Se requiere paciente y cuenta para guardar la foto.");
    const db = await database();
    const deviceId = await getDeviceId(ownerUid);
    const transaction = db.transaction(["photos", "outbox", "sync_meta"], "readwrite");
    const id = createId();
    const timestamp = Date.now();
    const photo = {
      id,
      ownerUid,
      patientId,
      followupId,
      caption,
      blob: file,
      mime: file.type,
      size: file.size,
      status: "pending",
      createdAt: timestamp
    };
    transaction.objectStore("photos").put(photo);
    const operation = createOperation({
      ownerUid,
      deviceId,
      entityType: "photos",
      entityId: id,
      action: "upload",
      payload: {
        photoId: id,
        patientId,
        followupId,
        caption,
        mime: file.type,
        size: file.size
      },
      baseVersion: 0,
      baseValue: null,
      timestamp
    });
    transaction.objectStore("outbox").put(operation);
    transaction.objectStore("sync_meta").put({
      ownerUid,
      deviceId,
      initialized: true,
      updatedAt: timestamp
    });
    await transactionToPromise(transaction);
    return photo;
  }

  async function getPhoto(ownerUid, photoId) {
    const db = await database();
    const transaction = db.transaction("photos", "readonly");
    const photo = await requestToPromise(transaction.objectStore("photos").get(photoId));
    await transactionToPromise(transaction);
    if (!photo || photo.ownerUid !== ownerUid) return null;
    return photo;
  }

  async function getPhotoBlob(ownerUid, photoId) {
    const photo = await getPhoto(ownerUid, photoId);
    return photo?.blob || null;
  }

  async function getPhotoUrl(ownerUid, patientId, path) {
    const photoId = path?.startsWith("local://") ? path.slice("local://".length) : path;
    const photo = await getPhoto(ownerUid, photoId);
    if (!photo || photo.patientId !== patientId) return null;
    return URL.createObjectURL(photo.blob);
  }

  async function markPhotoUploaded(ownerUid, photoId, remotePath, remoteUrl) {
    const db = await database();
    const transaction = db.transaction("photos", "readwrite");
    const photo = await requestToPromise(transaction.objectStore("photos").get(photoId));
    if (photo?.ownerUid === ownerUid) {
      transaction.objectStore("photos").put({
        ...photo,
        status: "synced",
        remotePath,
        remoteUrl,
        syncedAt: Date.now()
      });
    }
    await transactionToPromise(transaction);
  }

  async function deletePhoto(ownerUid, patientId, path) {
    const photoId = path?.startsWith("local://") ? path.slice("local://".length) : path;
    const db = await database();
    const transaction = db.transaction("photos", "readwrite");
    const photo = await requestToPromise(transaction.objectStore("photos").get(photoId));
    if (photo?.ownerUid === ownerUid && photo.patientId === patientId) {
      transaction.objectStore("photos").delete(photoId);
    }
    await transactionToPromise(transaction);
  }

  async function markOperationSynced(operationId, ack) {
    const db = await database();
    const transaction = db.transaction("outbox", "readwrite");
    const operation = await requestToPromise(transaction.objectStore("outbox").get(operationId));
    if (operation) {
      transaction.objectStore("outbox").put({
        ...operation,
        status: "synced",
        synced: true,
        syncedAt: Date.now(),
        ack
      });
    }
    await transactionToPromise(transaction);
  }

  async function markOperationFailed(operationId, error, nextAttemptAt) {
    const db = await database();
    const transaction = db.transaction("outbox", "readwrite");
    const operation = await requestToPromise(transaction.objectStore("outbox").get(operationId));
    if (operation) {
      transaction.objectStore("outbox").put({
        ...operation,
        status: "pending",
        retryCount: Number(operation.retryCount || 0) + 1,
        lastError: error.message,
        nextAttemptAt
      });
    }
    await transactionToPromise(transaction);
  }

  async function markOperationConflict(operationId, conflict) {
    const db = await database();
    const transaction = db.transaction("outbox", "readwrite");
    const operation = await requestToPromise(transaction.objectStore("outbox").get(operationId));
    if (operation) {
      transaction.objectStore("outbox").put({
        ...operation,
        status: "conflict",
        conflict
      });
    }
    await transactionToPromise(transaction);
  }

  async function getConflicts(ownerUid) {
    const db = await database();
    const transaction = db.transaction("outbox", "readonly");
    const operations = await getAllByOwner(transaction.objectStore("outbox"), ownerUid);
    await transactionToPromise(transaction);
    return operations.filter(operation => operation.status === "conflict");
  }

  async function resolveConflict(ownerUid, operationId, resolution) {
    const db = await database();
    const deviceId = await getDeviceId(ownerUid);
    const transaction = db.transaction("outbox", "readwrite");
    const operation = await requestToPromise(transaction.objectStore("outbox").get(operationId));
    if (!operation || operation.status !== "conflict") {
      throw new Error("No se encontró el conflicto que intentas resolver.");
    }
    const resolvedOperation = createOperation({
      ownerUid,
      deviceId,
      entityType: operation.entityType,
      entityId: operation.entityId,
      action: "update",
      payload: resolution,
      baseVersion: operation.conflict.serverVersion,
      baseValue: operation.conflict.serverValue,
      timestamp: Date.now()
    });
    transaction.objectStore("outbox").put({
      ...operation,
      status: "resolved",
      resolvedAt: Date.now()
    });
    transaction.objectStore("outbox").put(resolvedOperation);
    await transactionToPromise(transaction);
    return resolvedOperation;
  }

  async function close() {
    const db = await database();
    db.close();
    databasePromise = undefined;
  }

  async function clearLocalData(ownerUid) {
    const db = await database();
    const transaction = db.transaction([...STORE_NAMES], "readwrite");
    await Promise.all(
      STORE_NAMES.filter(storeName => storeName !== "sync_meta")
        .map(storeName => clearOwnerRecords(transaction.objectStore(storeName), ownerUid))
    );
    transaction.objectStore("sync_meta").delete(ownerUid);
    await transactionToPromise(transaction);
  }

  async function seedDemoWorkspace(ownerUid) {
    if (!ownerUid) throw new Error("Se requiere una cuenta autenticada para cargar los datos.");
    const current = await loadPortalData(ownerUid);
    if (current.demoSeeded) {
      const error = new Error("Los datos de ejemplo ya fueron cargados para esta cuenta.");
      error.code = "demo/already-seeded";
      throw error;
    }
    if (Object.keys(COLLECTION_STORES).some(type => current[type]?.length > 0)) {
      const error = new Error("La carga de ejemplo solo está disponible en un espacio de trabajo vacío.");
      error.code = "demo/workspace-not-empty";
      throw error;
    }

    const fixtures = createDemoRecords();
    const patientRecords = fixtures.patients.map(record => ({
      id: createId(),
      ...record
    }));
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
    const db = await database();
    const transaction = db.transaction("sync_meta", "readwrite");
    transaction.objectStore("sync_meta").put({
      ownerUid,
      initialized: true,
      demoSeeded: true,
      updatedAt: Date.now()
    });
    await transactionToPromise(transaction);
    return { ...records, demoSeeded: true };
  }

  async function addDemoLibraryExamples(ownerUid) {
    if (!ownerUid) throw new Error("Se requiere una cuenta autenticada para agregar ejemplos.");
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

import { createDemoRecords } from "../services/demoData.js";

