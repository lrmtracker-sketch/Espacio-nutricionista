# Espacio Nutricionista

The professional portal opens at `/` and supports direct routes such as
`/pacientes`, `/pacientes/:id`, `/planes`, `/recetas`, `/ejercicios`, and
`/conflictos`. The public website is available at `/landing.html`. Vite builds
the static pages into `dist/` for Cloudflare Pages.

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

## Patient progress photo storage

Progress photos are attached to a patient's appointment, alongside weight,
waist, hip, and body-fat measurements. Supabase Storage remains the default
provider and serves existing photo paths. The optional R2 pilot routes new
browser uploads through a private Cloudflare Worker; Android uploads continue
using Supabase so its native background worker keeps one provider.

Create a Supabase project, then:

1. In Supabase Authentication > Third-Party Auth, add Firebase and enter the
   Firebase project ID.
2. Open `supabase/patient-images.sql`, replace `YOUR_FIREBASE_PROJECT_ID` with
   the Firebase project ID, and run the script in the Supabase SQL Editor. It
   creates a private bucket with a 5 MB per-file limit and owner-only policies.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to `.env.local`.
   Add the same values to Cloudflare Pages build variables and redeploy. The
   publishable key is intended for browser use; never expose a Supabase
   `service_role` key.
4. Supabase requires Firebase ID tokens to include the `role: authenticated`
   custom claim. Using Firebase Admin credentials kept outside the repository,
   run this PowerShell setup for existing Firebase users:

   ```powershell
   $env:FIREBASE_PROJECT_ID = "your-firebase-project-id"
   $env:GOOGLE_APPLICATION_CREDENTIALS = "C:\secure\firebase-admin.json"
   node scripts/setSupabaseRoleClaim.js
   ```

   Sign out and back in to refresh the Firebase ID token. Run the script again
   when you add Firebase users, or configure a Firebase sign-in function to set
   the claim automatically.

Appointment records store only private object paths for photos. The portal uses
short-lived signed URLs to display them; supported formats are JPG, PNG, and
WebP, with a 5 MB limit per image. Review the [Supabase Free plan](https://supabase.com/pricing)
and your privacy, consent, retention, and data-region requirements before
uploading identifiable patient images.

### Optional private R2 photo pilot

The pilot is opt-in. Leave `VITE_PHOTO_WORKER_URL` empty to keep uploads on
Supabase. It does not migrate existing photos or change Android uploads.

Cloudflare is asking this account for a credit card to enable R2. Do not add a
card if you want to avoid billing setup for now; keep using Supabase and defer
the remote R2 pilot until production readiness. The local Worker tests do not
require an R2 account or payment method.

When you decide to enable R2, first confirm the account's billing terms and
whether you are comfortable providing the requested payment method. Only then
continue with the deployment steps below.

1. In `cloudflare/photo-worker/wrangler.toml`, replace the Firebase project ID
   and `ALLOWED_ORIGINS` with the exact production/preview portal origins you
   intend to allow. Create the private bucket configured there:

   ```powershell
   Set-Location cloudflare\photo-worker
   npx wrangler login
   npx wrangler r2 bucket create espacio-patient-photos
   ```

2. Set a random `PHOTO_URL_SECRET` of at least 32 bytes through Wrangler's
   secret prompt, then deploy the Worker:

   ```powershell
   npx wrangler secret put PHOTO_URL_SECRET
   npx wrangler deploy
   ```

   Do not put this secret in `.env.local`, Pages variables, or source control.
   The Worker uses the Firebase ID token to read the user's profile and patient
   from Firestore, so the existing `ownerUid` rules remain authoritative.
3. Set `VITE_PHOTO_WORKER_URL` to the deployed Worker URL in `.env.local` and
   Cloudflare Pages build variables, then rebuild/redeploy the SPA. This URL is
   public by design; authentication is performed per request. Worker URLs for
   R2 photos expire after five minutes. Existing Supabase paths continue to
   use Supabase signed URLs.
4. Validate with synthetic data before using real patient photos. The Worker
   checks image signatures, limits files to 5 MB, and uses an operation ID for
   retry-safe uploads. A configured Worker with a missing R2 binding falls
   back to Supabase; transient network/server failures do not silently fall
   back, so the local outbox can retry without splitting one upload.

The R2 pilot is not deployed or provisioned. Its remote setup is intentionally
deferred until production readiness; do not start bulk migration until a
synthetic upload, signed read, deletion, and retry have been verified against
the configured Cloudflare account.

## Cloudflare Pages (Workers & Pages)

This project is a static Vite site. In Cloudflare, create a **Pages** project
from the repository under **Workers & Pages** and configure:

- Build command: `npm run build`
- Build output directory: `dist`
- Root directory: the repository root

In the Pages project's **Settings → Environment variables**, add all
`VITE_FIREBASE_*` values from the Firebase Web app config and
`VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY`. If using R2, also add
`VITE_PHOTO_WORKER_URL`. If using the n8n option, add `VITE_N8N_FORM_URL`. Set
them for each environment you use (Production and Preview), then trigger a new
deployment. Vite embeds these `VITE_*` values during the build, so changing
them requires redeploying.

The browser Firebase config is public. Firestore security rules, not the Web API
key, restrict access: every app record is scoped to the authenticated user's
`ownerUid`. The Supabase publishable key is also public; Storage RLS policies
restrict photos to their owner's Firebase UID. Never put a Firebase service-account
key or Supabase `service_role` key in this frontend or in a `VITE_*` variable.

## Android local-data protection

On Android, the portal uses SQLCipher for its SQLite database. The database key
is generated locally and stored in Android Keystore-protected encrypted
preferences; the background sync worker uses the same protected key. On first
startup, an existing plaintext database is exported, imported into an encrypted
database, and verified before the old database is deleted. If migration or
verification fails, startup reports an error and the old database is retained.

Automatic Android backup is disabled so the database cannot be restored without
its Keystore key. This also means clearing app data or uninstalling the app can
permanently remove local-only records, pending sync operations, and photos.
Reconnect and wait for pending changes to sync before clearing or reinstalling.
Photos are stored in the app's private filesystem directory, but their image
bytes are not individually encrypted by this SQLite protection.

## Planes nutricionales en PDF

Los planes se crean y modifican desde la ficha de cada paciente, combinando
recetas y actividades de las bibliotecas. Desde la ficha se puede escoger entre
generar y descargar el PDF en la app, o enviarlo al workflow de n8n.

### Opción de envío a n8n

Configura `VITE_N8N_FORM_URL` en `.env.local` y en las variables de build de
Cloudflare Pages, y vuelve a desplegar. Debe ser la URL del Form Trigger de n8n;
`/form-test/` solo funciona mientras el trigger está escuchando. El navegador
envía `multipart/form-data` con los campos `Nombre del paciente`, `Correo del
paciente`, `cliente_nombre`, `cliente_email` y `Plan en PDF`. Los dos campos
`cliente_*` son alias para workflows que ya usan esos nombres en sus expresiones
de Gmail. Se incluyen únicamente el PDF de los planes guardados, el nombre y el
correo; las notas de seguimiento y la ficha clínica no se envían.

El navegador requiere que n8n permita CORS para el origen de Cloudflare Pages.
Como `VITE_N8N_FORM_URL` queda visible en el código descargado por el navegador,
no la trates como una clave secreta. Revisa el control de acceso y la privacidad
del workflow antes de enviar datos reales de pacientes.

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
- `appointments/{id}`: appointments, notes, plan changes, morphology measurements,
  and progress-photo object paths
- `plans/{id}`: patient plans with recipe and exercise IDs
- `recipes/{id}` and `exercises/{id}`: the professional's libraries
- `patients/{id}.photoPath`: legacy private object path for photos uploaded before
  progress photos were attached to appointments

Do not store real patient information or photos until the Firebase and Supabase
project regions, access rules, backups, consent, and applicable privacy
requirements have been reviewed.
