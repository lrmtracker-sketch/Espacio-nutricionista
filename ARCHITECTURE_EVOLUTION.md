# Evolución de arquitectura

## Principios

1. Preservar el portal web actual.
2. Introducir una capa de repositorio antes de cambiar proveedores.
3. Mantener Firebase mientras se valida el offline.
4. Migrar solo la parte que justifique una ventaja real.
5. No asumir que una migración completa a Cloudflare reduce costes o riesgo.

## Alternativa A: mantener Firebase y añadir offline

### Qué conserva

- Firebase Authentication.
- Firestore y las reglas actuales.
- `portalDataService.js`.
- Datos y IDs existentes.
- Seguridad por `ownerUid`.
- Usuarios y perfiles.

### Cambios principales

- habilitar persistencia Firestore;
- implementar una cola local para operaciones;
- almacenar el snapshot de datos en IndexedDB;
- almacenar fotos localmente;
- introducir un repositorio que abstraiga remoto/local;
- añadir sincronización incremental y conflictos;
- mantener el Service Worker para la aplicación.

### Costes

Para una profesional con 50 pacientes, el uso estará probablemente dentro de los límites gratuitos de Firebase Firestore y Authentication. El coste depende más de cuántas lecturas se hagan y de las fotografías que se almacenen.

Firebase Storage puede ser económico para pocos GB, pero el proyecto actual no lo usa. El plan actual de Supabase Storage tiene 1 GB gratis y pausa proyectos inactivos.

### Complejidad

Media-alta. El offline requiere diseño de sincronización, no solo habilitar persistencia. Firestore ofrece cache local y reintentos, pero el modelo actual no incluye versionado ni conflictos.

### Seguridad

Buena base: Auth, reglas y propietario. Debe añadirse App Check, MFA, protección local y auditoría. El offline aumenta el riesgo de datos en el dispositivo.

### Rendimiento

Bueno para una profesional. Firestore puede devolver datos rápidos desde cache. El modelo actual carga todas las colecciones al iniciar.

### Mantenimiento

Menor que una migración: mismo proveedor, SDK y reglas.

### Escalabilidad

Adecuada para una profesional y crecimiento moderado. Para expansión a muchos profesionales/paises habrá que diseñar tenancy, regiones y backups.

### Migración

La menor dificultad. Puede hacerse progresivamente.

### Multiplataforma

El mismo web/SDK puede llegar a PWA y Capacitor. Firebase Auth y Firestore funcionan en navegador y Android.

## Alternativa B: mantener la app actual y migrar progresivamente a Cloudflare

### Qué cambia

- Workers para API.
- D1 para datos.
- R2 para archivos.
- Auth propia o integración con otro proveedor.
- reglas de acceso reimplementadas.
- migración de documentos Firestore.

### Costes

Cloudflare Workers/D1/R2 pueden quedar gratis para el escenario de una profesional. R2 incluye 10 GB-mes y egress gratuito. D1 incluye 5 GB y 5 millones de lecturas/día en Workers Free. Workers Free incluye 100K solicitudes/día.

El coste real aparece al necesitar Workers Paid ($5/mes mínimo), backups, observabilidad, seguridad y una solución de autenticación. No se debe comparar solo el precio de D1/R2.

### Complejidad

Alta. Hay que construir API, autenticación, autorización, migración, backups y consistencia. La app actual usa SDK Firestore directamente; no existe una API de dominio.

### Seguridad

Requiere diseñar desde cero sesiones, CSRF, rotación, autorización, RLS-equivalente, límites de subida, logs y cifrado. Cloudflare no convierte automáticamente datos clínicos en una solución conforme.

### Rendimiento

Puede ser bueno con D1 y Workers en el borde. La latencia desde Venezuela depende de región y diseño de API. D1 no ofrece el mismo modelo de sincronización offline que Firestore.

### Mantenimiento

Mayor inicialmente: más servicios y operación.

### Escalabilidad

Potencialmente buena para muchos profesionales y regiones, pero requiere diseño de tenancy y datos.

### Migración

Alta dificultad y alto riesgo. La migración de Firestore a SQL cambia el modelo y la semántica de consultas.

### Multiplataforma

Workers/D1/R2 pueden servir a web y Android, pero la app debe cambiar la capa de datos.

## Alternativa C: mantener Firebase para ciertas funciones y usar R2 para fotografías

### Qué conserva

- Firebase Auth.
- Firestore.
- Reglas de Firestore.
- perfil y datos actuales.

### Qué cambia

- archivos pasan de Supabase a R2;
- se crea una API/Worker para URLs temporales y subida;
- Firestore conserva rutas/metadata;
- se implementa sincronización offline de fotos.

### Costes

R2 tiene 10 GB-mes gratis y egress gratuito. Para el escenario de 50 pacientes, el almacenamiento de fotografías debería quedar dentro del free tier si no se acumulan grandes cantidades. Workers puede quedar en el free tier para bajo volumen, pero el acceso a R2 desde navegador suele requerir una API con autorización.

### Complejidad

Media. Menor que una migración completa, mayor que mantener Supabase. Requiere Worker o endpoint con autenticación y permisos.

### Seguridad

Firebase Auth puede seguir siendo la fuente de identidad. El Worker debe verificar el token, validar owner/patient y emitir URLs temporales. R2 no aporta por sí solo autorización.

### Rendimiento

Bueno. R2 tiene egress gratuito y distribución Cloudflare. El Worker añade un salto a las operaciones de subida/descarga.

### Mantenimiento

Moderado: dos proveedores, pero solo para archivos.

### Escalabilidad

Muy buena para archivos. Firestore sigue limitando el modelo de datos, pero no impide crecer de forma moderada.

### Migración

Media. Puede hacerse por paciente o por fotografía, conservando rutas antiguas.

### Multiplataforma

El Worker puede ser usado por web y Android. Las operaciones de archivo no dependen de un SDK web específico.

## Matriz comparativa

| Criterio | A: Firebase + offline | B: migración Cloudflare | C: Firebase + R2 |
|---|---|---|---|
| Coste inicial | Bajo | Medio | Bajo-medio |
| Complejidad | Media-alta | Alta | Media |
| Seguridad | Buena base | Diseño nuevo | Buena base + Worker |
| Rendimiento | Bueno | Potencialmente bueno | Bueno |
| Mantenimiento | Bajo | Alto | Medio |
| Escalabilidad | Buena | Muy buena | Muy buena para archivos |
| Migración | Baja | Alta | Media |
| Multiplataforma | Alta | Alta tras API | Alta |
| Riesgo de romper app | Bajo | Alto | Medio |

## Recomendación

### Camino recomendado

1. Mantener Firebase y el portal actual.
2. Introducir una capa de repositorio y almacenamiento local con IndexedDB.
3. Añadir PWA/Service Worker.
4. Implementar sincronización incremental con cambios pendientes.
5. Mantener Firestore para datos.
6. Migrar fotografías a R2 solo después de validar el Worker de autorización.

Esta combinación conserva el código que funciona, reduce el riesgo y permite ahorrar almacenamiento. No es necesario migrar Firestore a D1 para resolver el offline o el coste de fotos.

### Por qué no migrar todo a Cloudflare ahora

- La app actual depende directamente de Firestore.
- Firebase ofrece una ruta de offline mucho más directa.
- La migración a D1 cambia el modelo de datos y la semántica de conflictos.
- Authentication, reglas, backups y auditoría tendrían que reconstruirse.
- El escenario de una profesional no demuestra una necesidad de D1/Workers.

### Cuándo sí considerar Cloudflare completo

- Cuando el número de profesionales, regiones o consultas haga que Firestore sea costoso.
- Cuando se necesite SQL o reportes complejos.
- Cuando se requiera una API central con procesos asíncronos.
- Cuando exista capacidad de operación para Auth, backups y observabilidad.

## Arquitectura objetivo mínima

```text
portal.html / UI
    ↓
Repository / use cases
    ↓
Local adapter (IndexedDB)  ←→  Sync engine
    ↓                         ↓
Remote adapter (Firestore)  Worker/API
                                  ↓
                                R2 (files)
```

La UI debe hablar con el repositorio, no con Firebase/Supabase directamente. El adaptador local debe ser la fuente de lectura inmediata; el sincronizador debe enviar cambios y reconciliar respuestas.

## Costes y límites reales

Fuentes oficiales consultadas el 11-12-2026:

- Firebase pricing: https://firebase.google.com/pricing
- Firestore quotas: https://firebase.google.com/docs/firestore/quotas
- Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing/
- Cloudflare D1 pricing: https://developers.cloudflare.com/d1/platform/pricing/
- Cloudflare Workers pricing: https://developers.cloudflare.com/workers/platform/pricing/
- Supabase pricing: https://supabase.com/pricing

Límites relevantes:

- Firestore: 1 GiB, 50K lecturas/día, 20K escrituras/día, 20K borrados/día.
- R2: 10 GB-mes, 1M operaciones Clase A y 10M Clase B/mes, egress gratuito.
- D1 Free: 5 GB, 5M lecturas/día, 100K escrituras/día.
- Workers Free: 100K solicitudes/día y 10 ms CPU por invocación.
- Supabase Free: 1 GB de archivos; proyecto pausado tras una semana de inactividad.

Los límites pueden cambiar. Antes de producción deben verificarse en las páginas oficiales y en la cuenta real.
