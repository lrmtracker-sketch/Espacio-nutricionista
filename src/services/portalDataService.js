import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  writeBatch,
  where
} from "firebase/firestore";
import { db } from "../firebase/config.js";
import { createDemoRecords } from "./demoData.js";

const COLLECTIONS = Object.freeze({
  patients: "patients",
  followups: "appointments",
  planTemplates: "planTemplates",
  planAssignments: "planAssignments",
  recipes: "recipes",
  exercises: "exercises"
});

function requireDatabase() {
  if (!db) throw new Error("Firebase no está configurado. Completa las variables VITE_FIREBASE_*.");
  return db;
}

function getCollection(type) {
  const collectionName = COLLECTIONS[type];
  if (!collectionName) throw new Error(`Tipo de registro no válido: ${type}`);
  return collectionName;
}

function validatePlanSnapshot(snapshot, type) {
  if (!snapshot || snapshot.type !== type || typeof snapshot.name !== "string" || !snapshot.name.trim()) {
    throw new Error("El snapshot del plan debe incluir un nombre y coincidir con su tipo.");
  }
  if (type === "nutrition") {
    if (!Array.isArray(snapshot.meals) || snapshot.meals.some(meal =>
      !meal || typeof meal.id !== "string" || typeof meal.name !== "string"
      || !Number.isInteger(meal.order) || !Array.isArray(meal.recipeIds)
      || meal.recipeIds.some(id => typeof id !== "string")
    )) {
      throw new Error("El snapshot nutricional tiene comidas o referencias de recetas inválidas.");
    }
    return;
  }
  if (type === "training") {
    if (!Array.isArray(snapshot.activities) || snapshot.activities.some(activity =>
      !activity || typeof activity.activityId !== "string"
      || !Number.isInteger(activity.order)
    )) {
      throw new Error("El snapshot de entrenamiento tiene actividades inválidas.");
    }
    return;
  }
  throw new Error(`Tipo de plan no válido: ${type}`);
}

function assignmentSlotId(patientId, type) {
  return `__assignment_slot__${encodeURIComponent(patientId)}__${type}`;
}

export async function endPlanAssignment(ownerUid, patientId, type, expectedCurrentId, effectiveTo) {
  const firestore = requireDatabase();
  if (!ownerUid || typeof patientId !== "string" || !patientId
    || (type !== "nutrition" && type !== "training")
    || typeof expectedCurrentId !== "string" || !expectedCurrentId
    || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveTo)) {
    throw new Error("Los datos para terminar la asignación no son válidos.");
  }

  const assignmentCollection = getCollection("planAssignments");
  const patientRef = doc(firestore, getCollection("patients"), patientId);
  const slotRef = doc(firestore, assignmentCollection, assignmentSlotId(patientId, type));
  const assignmentRef = doc(firestore, assignmentCollection, expectedCurrentId);
  let ended;

  await runTransaction(firestore, async transaction => {
    const [patientSnapshot, slotSnapshot, assignmentSnapshot] = await Promise.all([
      transaction.get(patientRef),
      transaction.get(slotRef),
      transaction.get(assignmentRef)
    ]);
    if (!patientSnapshot.exists() || patientSnapshot.data().ownerUid !== ownerUid) {
      throw new Error("No se encontró un paciente de esta cuenta.");
    }
    if (!slotSnapshot.exists() || slotSnapshot.data().ownerUid !== ownerUid
      || slotSnapshot.data().recordKind !== "assignment-slot"
      || slotSnapshot.data().patientId !== patientId || slotSnapshot.data().type !== type
      || slotSnapshot.data().currentAssignmentId !== expectedCurrentId) {
      const error = new Error("La asignación vigente cambió; vuelve a cargar el paciente.");
      error.code = "plan-assignment/current-conflict";
      throw error;
    }
    if (!assignmentSnapshot.exists()) {
      throw new Error("No se encontró la asignación vigente.");
    }
    const assignment = assignmentSnapshot.data();
    if (assignment.ownerUid !== ownerUid || assignment.patientId !== patientId
      || assignment.type !== type || assignment.status !== "current") {
      throw new Error("La asignación vigente no coincide con el paciente y tipo.");
    }
    if (effectiveTo < assignment.effectiveFrom) {
      throw new Error("La fecha de término no puede ser anterior al inicio de la asignación.");
    }

    ended = {
      id: expectedCurrentId,
      ...assignment,
      status: "ended",
      effectiveTo
    };
    transaction.update(assignmentRef, {
      status: "ended",
      effectiveTo,
      version: Number(assignment.version || 0) + 1,
      updatedAt: serverTimestamp()
    });
    transaction.update(slotRef, {
      currentAssignmentId: null,
      updatedAt: serverTimestamp()
    });
  });

  return ended;
}

export async function loadPortalData(ownerUid) {
  const firestore = requireDatabase();
  if (!ownerUid) throw new Error("Se requiere una cuenta autenticada para cargar los datos.");

  const [entries, profileSnapshot] = await Promise.all([
    Promise.all(Object.entries(COLLECTIONS).map(async ([type, collectionName]) => {
      const recordsQuery = query(
        collection(firestore, collectionName),
        where("ownerUid", "==", ownerUid)
      );
      const snapshot = await getDocs(recordsQuery);
      const records = snapshot.docs
        .filter(record => record.data().recordKind !== "assignment-slot")
        .map(record => ({ id: record.id, ...record.data() }));
      return [type, type === "followups"
        ? records.map(record => ({ ...record, measurements: record.measurements || {} }))
        : records];
    })),
    getDoc(doc(firestore, "users", ownerUid))
  ]);

  return {
    ...Object.fromEntries(entries),
    demoSeeded: profileSnapshot.data()?.demoSeeded === true
  };
}

export function newRecordId(type) {
  return doc(collection(requireDatabase(), getCollection(type))).id;
}

export async function commitPortalChanges(ownerUid, { create = [], update = [], remove = [] }) {
  const firestore = requireDatabase();
  if (!ownerUid) throw new Error("Se requiere una cuenta autenticada para guardar los cambios.");
  if ([...create, ...update].some(change => change.type === "planAssignments")) {
    throw new Error("Las asignaciones deben guardarse mediante transitionPlanAssignment.");
  }
  if (remove.some(change => change.type === "planTemplates")) {
    throw new Error("Las plantillas no se borran; archívalas en su lugar.");
  }

  const changeCount = create.length + update.length + remove.length;
  if (changeCount > 500) {
    throw new Error("Esta operación supera el límite de 500 cambios por lote de Firestore.");
  }
  if (changeCount === 0) return;

  const batch = writeBatch(firestore);

  create.forEach(({ type, id, data }) => {
    batch.set(doc(firestore, getCollection(type), id), {
      ...data,
      ownerUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  });

  update.forEach(({ type, id, data }) => {
    batch.update(doc(firestore, getCollection(type), id), {
      ...data,
      updatedAt: serverTimestamp()
    });
  });

  remove.forEach(({ type, id }) => {
    batch.delete(doc(firestore, getCollection(type), id));
  });

  await batch.commit();
}

export async function savePlanTemplate(ownerUid, template, expectedVersion) {
  const firestore = requireDatabase();
  if (!ownerUid) throw new Error("Se requiere una cuenta autenticada para guardar la plantilla.");
  if (!template || typeof template.id !== "string" || !template.id) {
    throw new Error("La plantilla debe tener un ID.");
  }
  validatePlanSnapshot(template.snapshot, template.type);
  if (expectedVersion !== undefined && (!Number.isInteger(expectedVersion) || expectedVersion < 1)) {
    throw new Error("La versión esperada de la plantilla no es válida.");
  }

  const templateRef = doc(firestore, getCollection("planTemplates"), template.id);
  await runTransaction(firestore, async transaction => {
    const snapshot = await transaction.get(templateRef);
    if (expectedVersion === undefined) {
      if (snapshot.exists()) {
        throw new Error("Ya existe una plantilla con este ID.");
      }
      transaction.set(templateRef, {
        ownerUid,
        type: template.type,
        version: 1,
        status: "active",
        snapshot: template.snapshot,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      return;
    }

    if (!snapshot.exists() || snapshot.data().ownerUid !== ownerUid) {
      throw new Error("No se encontró una plantilla de esta cuenta.");
    }
    const current = snapshot.data();
    if (current.version !== expectedVersion) {
      const error = new Error("La plantilla cambió desde que se abrió para editar.");
      error.code = "plan-template/version-conflict";
      throw error;
    }
    if (current.type !== template.type) {
      throw new Error("No se puede cambiar el tipo de una plantilla existente.");
    }

    transaction.update(templateRef, {
      snapshot: template.snapshot,
      version: current.version + 1,
      updatedAt: serverTimestamp()
    });
  });

  const saved = await getDoc(templateRef);
  return { id: saved.id, ...saved.data() };
}

export async function setPlanTemplateStatus(ownerUid, templateId, status) {
  const firestore = requireDatabase();
  if (!ownerUid) throw new Error("Se requiere una cuenta autenticada para cambiar la plantilla.");
  if (status !== "active" && status !== "archived") {
    throw new Error(`Estado de plantilla no válido: ${status}`);
  }

  const templateRef = doc(firestore, getCollection("planTemplates"), templateId);
  await runTransaction(firestore, async transaction => {
    const snapshot = await transaction.get(templateRef);
    if (!snapshot.exists() || snapshot.data().ownerUid !== ownerUid) {
      throw new Error("No se encontró una plantilla de esta cuenta.");
    }
    if (snapshot.data().status === status) return;

    transaction.update(templateRef, {
      status,
      archivedAt: status === "archived" ? serverTimestamp() : null,
      updatedAt: serverTimestamp()
    });
  });
}

export async function transitionPlanAssignment(ownerUid, input) {
  const firestore = requireDatabase();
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
    || next.effectiveTo != null) {
    throw new Error("La nueva asignación no coincide con los datos de la transición.");
  }
  validatePlanSnapshot(next.planSnapshot, input.type);

  const isPersonalized = typeof next.sourceTemplateId === "string" && Boolean(next.sourceTemplateId);
  const isDirect = typeof next.templateId === "string" && Boolean(next.templateId);
  if (isPersonalized === isDirect) {
    throw new Error("La asignación debe ser directa o personalizada, pero no ambas.");
  }
  if (!Number.isInteger(next.templateVersion) || next.templateVersion < 1) {
    throw new Error("La versión de origen de la asignación no es válida.");
  }

  const assignmentCollection = getCollection("planAssignments");
  const patientRef = doc(firestore, getCollection("patients"), input.patientId);
  const slotRef = doc(firestore, assignmentCollection, assignmentSlotId(input.patientId, input.type));
  const nextRef = doc(firestore, assignmentCollection, next.id);
  const sourceTemplateId = isPersonalized ? next.sourceTemplateId : next.templateId;
  const sourceTemplateRef = doc(firestore, getCollection("planTemplates"), sourceTemplateId);
  const result = { ...next, ownerUid };

  await runTransaction(firestore, async transaction => {
    const [patientSnapshot, slotSnapshot, nextSnapshot, templateSnapshot] = await Promise.all([
      transaction.get(patientRef),
      transaction.get(slotRef),
      transaction.get(nextRef),
      transaction.get(sourceTemplateRef)
    ]);

    if (!patientSnapshot.exists() || patientSnapshot.data().ownerUid !== ownerUid) {
      throw new Error("No se encontró un paciente de esta cuenta.");
    }
    if (!templateSnapshot.exists() || templateSnapshot.data().ownerUid !== ownerUid
      || templateSnapshot.data().type !== input.type) {
      throw new Error("No se encontró una plantilla de este tipo en esta cuenta.");
    }

    const slot = slotSnapshot.exists() ? slotSnapshot.data() : null;
    if (slot && (slot.recordKind !== "assignment-slot" || slot.ownerUid !== ownerUid
      || slot.patientId !== input.patientId || slot.type !== input.type)) {
      throw new Error("El registro de asignación vigente no es válido.");
    }
    const currentId = slot?.currentAssignmentId || null;
    if (Object.prototype.hasOwnProperty.call(input, "expectedCurrentId")
      && input.expectedCurrentId !== undefined
      && input.expectedCurrentId !== currentId) {
      const error = new Error("La asignación vigente cambió; vuelve a cargar el paciente.");
      error.code = "plan-assignment/current-conflict";
      throw error;
    }
    if (nextSnapshot.exists() || next.id === currentId) {
      throw new Error("El ID de la nueva asignación ya está en uso.");
    }

    let currentRef = null;
    let current = null;
    if (currentId) {
      currentRef = doc(firestore, assignmentCollection, currentId);
      const currentSnapshot = await transaction.get(currentRef);
      if (!currentSnapshot.exists()) {
        throw new Error("No se encontró la asignación vigente indicada por el registro de control.");
      }
      current = currentSnapshot.data();
      if (current.ownerUid !== ownerUid || current.patientId !== input.patientId
        || current.type !== input.type || current.status !== "current") {
        throw new Error("La asignación vigente no coincide con el paciente y tipo.");
      }
      if (input.effectiveFrom < current.effectiveFrom) {
        throw new Error("La nueva asignación no puede comenzar antes de la vigente.");
      }
    }

    const template = templateSnapshot.data();
    if (isDirect && (template.status !== "active" || template.version !== next.templateVersion)) {
      throw new Error("La plantilla directa debe estar activa y coincidir con su versión actual.");
    }

    if (currentRef) {
      transaction.update(currentRef, {
        status: "ended",
        effectiveTo: input.effectiveFrom,
        updatedAt: serverTimestamp()
      });
    }

    const assignmentData = {
      ...next,
      ownerUid,
      ...(isDirect ? { planSnapshot: template.snapshot } : {})
    };
    transaction.set(nextRef, assignmentData);
    transaction.set(slotRef, {
      recordKind: "assignment-slot",
      ownerUid,
      patientId: input.patientId,
      type: input.type,
      currentAssignmentId: next.id,
      updatedAt: serverTimestamp()
    });
    Object.assign(result, assignmentData);
  });

  return result;
}

export async function seedDemoWorkspace(ownerUid) {
  const firestore = requireDatabase();
  if (!ownerUid) throw new Error("Se requiere una cuenta autenticada para cargar los datos de ejemplo.");

  const currentData = await loadPortalData(ownerUid);
  if (currentData.demoSeeded) {
    const error = new Error("Los datos de ejemplo ya fueron cargados para esta cuenta.");
    error.code = "demo/already-seeded";
    throw error;
  }
  if (Object.keys(COLLECTIONS).some(type => currentData[type].length > 0)) {
    const error = new Error("La carga de ejemplo solo está disponible en un espacio de trabajo vacío.");
    error.code = "demo/workspace-not-empty";
    throw error;
  }

  const fixtures = createDemoRecords();
  const profileRef = doc(firestore, "users", ownerUid);

  const records = await runTransaction(firestore, async transaction => {
    const profileSnapshot = await transaction.get(profileRef);
    if (!profileSnapshot.exists()) {
      throw new Error("No se encontró el perfil de la cuenta. Cierra sesión e inténtalo de nuevo.");
    }
    if (profileSnapshot.data().demoSeeded === true) {
      const error = new Error("Los datos de ejemplo ya fueron cargados para esta cuenta.");
      error.code = "demo/already-seeded";
      throw error;
    }

    const patientRecords = fixtures.patients.map(record => ({
      id: doc(collection(firestore, getCollection("patients"))).id,
      ...record
    }));
    const records = {
      patients: patientRecords,
      followups: fixtures.followups.map(({ patientIndex, ...record }) => ({
        id: doc(collection(firestore, getCollection("followups"))).id,
        ...record,
        patientId: patientRecords[patientIndex].id
      })),
      recipes: fixtures.recipes.map(record => ({
        id: doc(collection(firestore, getCollection("recipes"))).id,
        ...record
      })),
      exercises: fixtures.exercises.map(record => ({
        id: doc(collection(firestore, getCollection("exercises"))).id,
        ...record
      })),
      planTemplates: fixtures.planTemplates,
      planAssignments: []
    };

    transaction.update(profileRef, {
      demoSeeded: true,
      updatedAt: serverTimestamp()
    });

    Object.entries(records).forEach(([type, collectionRecords]) => {
      collectionRecords.forEach(({ id, ...record }) => {
        transaction.set(doc(firestore, getCollection(type), id), {
          ...record,
          ownerUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      });
    });

    return records;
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

  return { ...records, planAssignments, demoSeeded: true };
}

export async function addDemoLibraryExamples(ownerUid) {
  if (!ownerUid) throw new Error("Se requiere una cuenta autenticada para agregar ejemplos.");
  const currentData = await loadPortalData(ownerUid);
  if (!currentData.demoSeeded) {
    throw new Error("Esta opción solo está disponible para espacios con datos ficticios.");
  }

  const fixtures = createDemoRecords();
  const recipeNames = new Set(currentData.recipes.map(recipe => String(recipe.name || "").trim().toLowerCase()));
  const exerciseNames = new Set(currentData.exercises.map(exercise => String(exercise.name || "").trim().toLowerCase()));
  const recipes = fixtures.recipes
    .filter(recipe => !recipeNames.has(recipe.name.trim().toLowerCase()))
    .map(recipe => ({ id: newRecordId("recipes"), ...recipe }));
  const exercises = fixtures.exercises
    .filter(exercise => !exerciseNames.has(exercise.name.trim().toLowerCase()))
    .map(exercise => ({ id: newRecordId("exercises"), ...exercise }));

  await commitPortalChanges(ownerUid, {
    create: [
      ...recipes.map(({ id, ...record }) => ({ type: "recipes", id, data: record })),
      ...exercises.map(({ id, ...record }) => ({ type: "exercises", id, data: record }))
    ]
  });
  return { recipes, exercises };
}

export async function ensureUserProfile(user, displayName = "") {
  const firestore = requireDatabase();
  const profileRef = doc(firestore, "users", user.uid);
  const existingProfile = await getDoc(profileRef);
  const profile = {
    uid: user.uid,
    email: user.email || "",
    displayName: displayName.trim() || user.displayName || existingProfile.data()?.displayName || "",
    updatedAt: serverTimestamp()
  };

  if (!existingProfile.exists()) profile.createdAt = serverTimestamp();
  await setDoc(profileRef, profile, { merge: true });
}
