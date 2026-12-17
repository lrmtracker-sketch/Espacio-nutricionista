# Arquitectura actual de Espacio - Nutricionista

Fecha de auditoría: 11 de diciembre de 2026.

## Resumen ejecutivo

Espacio - Nutricionista es una aplicación web estática construida con Vite. El portal profesional es una SPA monolítica implementada dentro de `portal.html`, mientras que la lógica reutilizable está organizada en servicios JavaScript bajo `src/`.

El estado operativo se mantiene en memoria y se carga desde Firebase Firestore después del inicio de sesión. Firebase Authentication controla el acceso. Las fotografías se almacenan en Supabase Storage, no en Firebase Storage. El portal usa tokens de Firebase para autenticar las solicitudes a Supabase.

No existe una API propia, backend de aplicación, persistencia local, Service Worker, PWA, sincronización offline ni suscripción a cambios en tiempo real. La aplicación actual depende de Internet para cargar y guardar datos.

## Framework, lenguaje y construcción

- Vite 6.4 como herramienta de desarrollo y build.
- JavaScript ES Modules (`"type": "module"`).
- HTML con JavaScript inline para el portal.
- CSS embebido o incluido por las páginas.
- Node.js 22 recomendado por README y la configuración de build de Cloudflare Pages.
- Build estático a `dist/`.
- Entradas Vite: `index.html`, `landing.html`, `portal.html`, `odonto.html`.

La aplicación no usa React, Vue, Angular ni otro framework de componentes. El portal genera HTML con plantillas de cadenas y actualiza `content.innerHTML`.

Archivos principales:

- `vite.config.js`: entradas de build.
- `package.json`: scripts y dependencias.
- `portal.html`: UI, vistas, estado, eventos y lógica de negocio del portal.
- `src/firebase/config.js`: inicialización de Firebase.
- `src/firebase/authService.js`: inicio/cierre de sesión.
- `src/services/portalDataService.js`: acceso a Firestore y semillas.
- `src/services/patientPhotoService.js`: acceso a Supabase Storage.
- `src/services/patientPdfService.js`: generación de PDF.
- `src/services/n8nFormService.js`: envío de PDF mediante n8n.
- `src/services/demoData.js`: datos ficticios.

## Estructura del repositorio

```text
.
├── index.html              # Página pública
├── landing.html            # Segunda página pública
├── portal.html             # Portal SPA profesional
├── odonto.html / odonto.js # Demo odontológica independiente y estática
├── src/
│   ├── firebase/
│   │   ├── config.js
│   │   └── authService.js
│   └── services/
│       ├── portalDataService.js
│       ├── patientPhotoService.js
│       ├── patientPdfService.js
│       ├── n8nFormService.js
│       └── demoData.js
├── supabase/patient-images.sql
├── scripts/setSupabaseRoleClaim.js
├── firestore.rules
├── firebase.json
├── public/_redirects
├── README.md
└── .env.example
```

`dist/` existe como salida de build, pero no es la fuente de desarrollo. `n8n/` está presente como carpeta, pero no contiene en el repositorio una configuración verificable de workflows.

## Páginas y componentes

### Página pública

`index.html` y `landing.html` contienen una página pública con contenido, navegación y scripts inline. No usan Firebase ni el portal.

### Portal profesional

`portal.html` contiene:

- Pantalla de acceso.
- Navegación lateral móvil/escritorio.
- Dashboard y calendario.
- Listado y ficha de pacientes.
- Historial clínico.
- Citas y seguimiento.
- Medidas morfológicas.
- Galería de fotografías.
- Bibliotecas de recetas y actividades.
- Editor de planes nutricionales.
- Generación y envío de PDF.
- Dialogo de detalle de cita.

Las vistas se renderizan mediante funciones como `dashboard()`, `patientsPage()`, `patientDetailPage()`, `recipesPage()`, `exercisesPage()` y `followupsPage()`. No hay componentes reutilizables con estado independiente.

### Demo odontológica

`odonto.html` y `odonto.js` forman una demo distinta, basada en datos ficticios en memoria. No utiliza Firebase, Firestore ni Supabase. Su funcionalidad no pertenece al portal nutricionista y no debe confundirse con una API o persistencia compartida.

## Estado y lógica de negocio

El estado principal está en `portal.html`:

- `data`: objeto con `patients`, `followups`, `plans`, `recipes`, `exercises` y `demoSeeded`.
- `currentUser`: usuario autenticado.
- `activeView`, `selectedPatientId`, `editingPlanId`.
- borradores de plan y selección de calendario.

Al autenticar:

1. `onAuthStateChanged` recibe el usuario.
2. `ensureUserProfile()` crea/actualiza `users/{uid}`.
3. `loadPortalData(uid)` carga las cinco colecciones de datos.
4. El resultado reemplaza `data`.
5. `navTo("inicio")` renderiza el dashboard.

Las operaciones de UI hacen una llamada remota y, si termina bien, modifican el objeto `data` en memoria. No hay caché local ni reconciliación con servidor.

La lógica de negocio está mezclada con la UI en `portal.html`: validaciones, cálculos, generación de HTML, eventos y decisiones de persistencia. Los servicios externos están separados, pero no existe una capa de repositorio general para la aplicación.

## Modelo de datos real

El esquema está implícito en los objetos creados por `portal.html` y `portalDataService.js`. No existen modelos TypeScript ni validaciones de esquema.

### `users/{uid}`

Campos creados/actualizados por `ensureUserProfile()`:

- `uid`
- `email`
- `displayName`
- `createdAt`
- `updatedAt`
- `demoSeeded`

### `patients/{id}`

- `name`, `birthDate`, `email`
- `schedule`, `conditions`, `familyHistory`, `surgeries`
- `childrenBirths`, `eatingMode`, `dislikes`, `allergies`
- `ownerUid`, `createdAt`, `updatedAt`
- `photoPath` legacy opcional

### `appointments/{id}` (`followups` en la UI)

- `patientId`, `date`, `topic`, `notes`, `planChanges`, `status`
- `morphology`: `weightKg`, `waistCm`, `hipCm`, `bodyFatPercent`
- `progressPhotos`: lista de objetos `{id, path, caption}` o rutas antiguas
- `ownerUid`, `createdAt`, `updatedAt`

### `plans/{id}`

- `patientId`, `date`
- `recipeIds`, `exerciseIds`
- `notes`
- `ownerUid`, `createdAt`, `updatedAt`

### `recipes/{id}`

- `name`, `category`, `ingredients`, `instructions`
- metadatos de propietario y timestamps.

### `exercises/{id}`

- `name`, `frequency`, `notes`
- metadatos de propietario y timestamps.

Los IDs se generan con `doc(collection(...)).id`, es decir, IDs aleatorios de Firestore. No hay identificadores de dispositivo, versión, vector de reloj, operación ni marca de sincronización.

## Firebase

`src/firebase/config.js` inicializa Firebase si todas las variables `VITE_FIREBASE_*` están presentes. Inicializa:

- Firebase Auth.
- Cloud Firestore.

No inicializa Firebase Storage. `VITE_FIREBASE_STORAGE_BUCKET` está definido en el entorno, pero no se usa en el código.

Firebase Authentication usa correo y contraseña mediante `signInWithEmailAndPassword`. El portal escucha `onAuthStateChanged`.

### Acceso a Firestore

`portalDataService.js`:

- carga todos los documentos de cada colección donde `ownerUid == uid`;
- crea IDs;
- aplica cambios con `writeBatch`;
- usa `runTransaction` para semillas;
- usa `serverTimestamp()`;
- impone un máximo de 500 cambios por lote.

No usa `onSnapshot`, persistencia Firestore, consultas incrementales, cursores ni un campo de actualización incremental.

### Reglas de seguridad

`firestore.rules` permite:

- lectura de `users/{uid}` solo al propio usuario;
- escritura de perfil con campos limitados;
- CRUD en colecciones de datos solo si `ownerUid == request.auth.uid`;
- actualización solo si el propietario no cambia.

Las reglas son una separación básica por cuenta. No existen roles profesionales adicionales, permisos por paciente, compartición ni auditoría.

## Supabase Storage

Las fotografías no se guardan en Firebase Storage. `patientPhotoService.js` crea un cliente Supabase con:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `accessToken` que obtiene el ID token actual de Firebase.

El bucket privado `patient-images` tiene:

- límite de 5 MB por archivo;
- MIME permitidos: JPEG, PNG y WebP;
- rutas `${ownerUid}/${patientId}/${uuid}.${extension}`;
- URLs firmadas de una hora.

`supabase/patient-images.sql` crea el bucket y políticas RLS que exigen:

- `auth.jwt().sub` igual al primer segmento de la ruta;
- issuer de Firebase;
- audience del proyecto Firebase.

El almacenamiento actual está separado de Firestore: Firestore guarda la ruta privada, no el archivo.

## Servicios externos y backend

### n8n

`n8nFormService.js` envía por `fetch()` un `multipart/form-data` a `VITE_N8N_FORM_URL`. Envía nombre/correo del paciente y el PDF. No existe en el repositorio el workflow n8n ni una API backend propia.

### PDF

`patientPdfService.js` usa `html2pdf.js` dinámicamente para crear un `File` PDF desde HTML generado en el navegador.

### Scripts administrativos

`scripts/setSupabaseRoleClaim.js` usa Firebase Admin y credenciales externas para añadir `role: authenticated` a todos los usuarios. Este script no se ejecuta en el navegador.

## Despliegue

El README indica Cloudflare Pages:

- build: `npm run build`;
- output: `dist`;
- variables `VITE_*` en Cloudflare Pages.

Cloudflare Pages publica las reglas de `public/_redirects` junto con el build de Vite en `dist/`. `firebase.json` solo apunta a `firestore.rules`. No existe `vercel.json` ni configuración de Vercel en el repositorio.

El despliegue es estático. No hay Workers, funciones servidor, endpoints API ni configuración de PWA.

## Dependencias

Dependencias de runtime:

- `firebase` 12: Auth y Firestore.
- `@supabase/supabase-js` 2.120: Storage.
- `html2pdf.js` 0.14: PDF.

Desarrollo:

- `vite` 6.4.
- `firebase-admin` 14.6 para script administrativo.

## Desacoplamiento actual

### Bien desacoplado

- Auth está aislada en `authService.js`.
- Inicialización Firebase está aislada en `config.js`.
- Firestore está concentrado en `portalDataService.js`.
- Supabase Storage está concentrado en `patientPhotoService.js`.
- PDF y n8n tienen servicios separados.

### Dependencias directas de Firebase

- `portal.html` importa `onAuthStateChanged` y `auth`.
- `portalDataService.js` importa directamente Firestore.
- `patientPhotoService.js` usa un token de Firebase.
- Las reglas y el script administrativo dependen del proyecto Firebase.
- Los datos y IDs están definidos por Firestore.

### Acoplamiento que limita el offline

- `portal.html` usa un único objeto `data` en memoria.
- `commitPortalChanges()` no tiene abstracción de persistencia local.
- `newRecordId()` genera IDs mediante Firestore.
- Los formularios esperan que cada operación remota termine.
- Las fotos se suben directamente a Supabase.
- No hay un servicio de repositorio que pueda seleccionar Firestore, IndexedDB o otra fuente.

## Limitaciones reales

1. Sin persistencia local ni cache de datos.
2. Sin Service Worker; no se puede abrir la app sin Internet.
3. Sin sincronización incremental ni cambios pendientes.
4. Sin detección de conflictos ni control de versiones.
5. Sin modo offline para fotos.
6. Firestore se consulta completo en cada inicio de sesión.
7. No hay suscripción en tiempo real.
8. El estado de la UI no se separa de la persistencia.
9. Las operaciones de foto y registro Firestore no son transaccionales.
10. El modelo de datos no tiene versionado ni esquema explícito.
11. No se ha documentado una estrategia de backups, retención o auditoría.

## Información no verificable en este repositorio

- Proyecto Firebase/Cloudflare real y regiones.
- Estado de producción de reglas y usuarios.
- Configuración real de Cloudflare Pages.
- Workflow n8n real.
- Datos de facturación y uso.
- Copias de seguridad de Firestore/Supabase.
- Política de consentimiento, retención y residencia de datos.
- Aplicación Android publicada.
