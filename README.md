# Espacio Nutricionista

The public website is available at `/`; the professional portal is `/portal.html`.
Vite builds both pages for Netlify.

## Local setup

1. Install Node.js 22 or newer and run `npm install`.
2. Copy `.env.example` to `.env.local`.
3. Create a Firebase project and register a Web app. Use its Web app config to fill
   the `VITE_FIREBASE_*` variables in `.env.local`.
4. In Firebase Authentication, enable Email/Password.
5. Create a Cloud Firestore database and publish `firestore.rules` before creating
   users. Republish the rules after changing them.
6. Create authorized users in Firebase Authentication with Email/Password; the
   portal is sign-in only. On first sign-in, it creates each user's Firestore profile.
7. Run `npm run dev`; use `npm run build` to verify the production output.

Firebase project IDs are lowercase and globally unique. The ID in `.env.example`
is only a candidate; replace it with the ID assigned by Firebase Console.

## Netlify

Netlify reads `netlify.toml` to run `npm run build` and publish `dist/`. Add each
`VITE_FIREBASE_*` value from the Firebase Web app config to the site's environment
variables, then redeploy.

The browser Firebase config is public. Firestore security rules, not the Web API
key, restrict access: every app record is scoped to the authenticated user's
`ownerUid`. Never put a Firebase service-account key in this frontend or in a
`VITE_*` variable. The current app does not need Firebase Admin or a Netlify
Function for ordinary data access.

## Planes nutricionales en PDF

Los planes se crean y modifican desde la ficha de cada paciente, combinando
recetas y actividades de las bibliotecas. **Descargar planes en PDF** genera en
el navegador un documento con los planes guardados del paciente y el diseño de
la marca del sitio. El envío a n8n está desactivado por ahora.

The portal starts with an empty Firestore workspace. Existing browser `localStorage`
demo records are not uploaded or changed automatically.
After signing in with an empty workspace, use **Cargar datos ficticios** on the
dashboard to add the demo set once: 21 patients (the sample patient plus 20
examples), 21 appointments, eight recipes, and six activities. This does not
modify existing records.
Accounts that loaded the earlier demo set can use **Completar biblioteca de
ejemplos** in Recipes or Exercises to add any missing sample recipes and
activities without changing patient data or existing library entries.

## Collections

- `users/{uid}`: the signed-in professional's profile
- `patients/{id}`: patient clinical records
- `appointments/{id}`: appointments, notes, and plan-change annotations
- `plans/{id}`: patient plans with recipe and exercise IDs
- `recipes/{id}` and `exercises/{id}`: the professional's libraries

Do not store real patient information until the Firebase project region, access
rules, backups, and applicable privacy requirements have been reviewed.
