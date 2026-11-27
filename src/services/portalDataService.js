import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
  where
} from "firebase/firestore";
import { db } from "../firebase/config.js";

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

  const entries = await Promise.all(Object.entries(COLLECTIONS).map(async ([type, collectionName]) => {
    const recordsQuery = query(
      collection(firestore, collectionName),
      where("ownerUid", "==", ownerUid)
    );
    const snapshot = await getDocs(recordsQuery);
    return [type, snapshot.docs.map(record => ({ id: record.id, ...record.data() }))];
  }));

  return Object.fromEntries(entries);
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
