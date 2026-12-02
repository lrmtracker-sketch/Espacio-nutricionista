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

## Enviar planes PDF a n8n

El botón **Enviar a formato automático** genera un PDF centrado en los planes
nutricionales del paciente y lo envía como `multipart/form-data` al Form Trigger
existente. Los campos son `Nombre del paciente`, `Correo del paciente` y
`Plan en PDF`; sus nombres se centralizan en `src/services/n8nFormService.js`.
No se envían la ficha clínica ni los seguimientos como documentos, para que el
workflow reciba un plan y no lo clasifique como una guía.

Configura `VITE_N8N_FORM_URL` en `.env.local` y en las variables de entorno de
Cloudflare Pages, y vuelve a desplegar. Usa la URL de producción del workflow
original activo; `/form-test/` solo funciona mientras el Form Trigger está
escuchando. La aplicación acepta respuestas HTTP 200 o 302 y muestra el estado y
cuerpo de error de otras respuestas. El PDF final se envía por correo después
de la aprobación. Para leer la respuesta desde el navegador, n8n también debe
permitir por CORS el origen de la aplicación.

The portal starts with an empty Firestore workspace. Existing browser `localStorage`
demo records are not uploaded or changed automatically.
After signing in with an empty workspace, use **Cargar datos ficticios** on the
dashboard to add the former demo set once: 21 patients (the sample patient plus
the 20 requested), 21 appointments, two recipes, and one activity. This does not
modify existing records.

## Collections

- `users/{uid}`: the signed-in professional's profile
- `patients/{id}`: patient clinical records
- `appointments/{id}`: appointments, notes, and plan-change annotations
- `plans/{id}`: patient plans with recipe and exercise IDs
- `recipes/{id}` and `exercises/{id}`: the professional's libraries

Do not store real patient information until the Firebase project region, access
rules, backups, and applicable privacy requirements have been reviewed.
