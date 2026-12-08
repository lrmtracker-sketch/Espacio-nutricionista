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
  plans: "plans",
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
      return [type, snapshot.docs.map(record => ({ id: record.id, ...record.data() }))];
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

  return runTransaction(firestore, async transaction => {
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
      plans: []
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

    return { ...records, demoSeeded: true };
  });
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
