import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const projectId = process.env.FIREBASE_PROJECT_ID;
if (!projectId) {
  throw new Error("Define FIREBASE_PROJECT_ID antes de ejecutar este script.");
}

initializeApp({ credential: applicationDefault(), projectId });

async function setRoleClaimForAllUsers() {
  const auth = getAuth();
  let pageToken;
  let updatedUsers = 0;

  do {
    const page = await auth.listUsers(1000, pageToken);
    await Promise.all(page.users.map(async user => {
      await auth.setCustomUserClaims(user.uid, {
        ...user.customClaims,
        role: "authenticated"
      });
    }));
    updatedUsers += page.users.length;
    pageToken = page.pageToken;
  } while (pageToken);

  console.log(`Se actualizó el claim de ${updatedUsers} usuarios de Firebase.`);
}

setRoleClaimForAllUsers().catch(error => {
  console.error("No se pudieron actualizar los claims de Firebase:", error);
  process.exitCode = 1;
});
