# Análisis de almacenamiento de fotografías

## Estado actual

Las fotografías se almacenan en Supabase Storage, no en Firebase Storage.

- bucket privado `patient-images`;
- límite de 5 MB;
- JPEG, PNG y WebP;
- ruta `${ownerUid}/${patientId}/${uuid}.${extension}`;
- URL firmada de una hora;
- Firestore guarda solo la ruta.

El proyecto actual usa el token de Firebase como `accessToken` de Supabase. Las políticas RLS usan `sub`, `iss` y `aud`.

## Firebase Storage

### Ventajas

- mismo proveedor que Auth/Firestore;
- SDK web conocido;
- reglas de Storage;
- URLs y tokens;
- integración con Firebase.

### Limitaciones

- el proyecto actual no usa Firebase Storage;
- `VITE_FIREBASE_STORAGE_BUCKET` está declarado pero no usado;
- habría que introducir reglas de Storage;
- el modelo de acceso puede requerir una migración de rutas;
- la free quota de Firebase Storage depende del tipo de bucket y región.

### Coste

Firebase pricing indica:

- legacy `*.appspot.com`: 5 GB almacenados y 1 GB/día descargado en Blaze;
- buckets `*.firebasestorage.app` y adicionales: cuotas gratuitas solo en regiones determinadas; revisar precios por región.

No se puede afirmar que Firebase Storage será gratuito para el proyecto actual sin verificar el bucket y su región.

## Cloudflare R2

### Ventajas

- 10 GB-mes gratuitos;
- egress gratuito;
- buen precio por GB después del free tier;
- compatible con web y Android mediante API;
- integración con Workers;
- bucket privado posible.

### Limitaciones

- R2 no ofrece autenticación por sí solo;
- necesita Worker/API para verificar Firebase Auth;
- el navegador no debe recibir credenciales R2;
- el Worker debe validar owner/patient;
- requiere observabilidad y control de costes.

### Coste

R2 Free incluye 10 GB-mes, 1M operaciones Clase A y 10M Clase B. El egress es gratuito. Para 50 pacientes:

- 1 foto por paciente a 5 MB: ~250 MB;
- 5 fotos por paciente: ~1.25 GB;
- 10 fotos por paciente: ~2.5 GB.

El escenario debería quedar dentro del free tier si no hay mucho más contenido.

## Estrategia R2 recomendada

### Estado del piloto implementado

- `cloudflare/photo-worker/` contiene un Worker sin dependencias y una
  configuración Wrangler de ejemplo sin secretos.
- El Worker consulta Firestore con el ID token Firebase recibido; las reglas
  existentes verifican el perfil y `ownerUid` del paciente.
- Las fotos usan claves `r2/{uid}/{patientId}/{operationId}.{extension}` y
  checksum SHA-256. El Worker valida firma binaria, tipo y límite de 5 MB.
- Las lecturas usan enlaces HMAC de cinco minutos. Firestore conserva rutas,
  nunca enlaces temporales.
- El navegador sube fotos nuevas a R2 solo si se configuró el Worker. Las
  rutas antiguas se resuelven en Supabase. Android sigue subiendo por Supabase
  para evitar cambiar el sincronizador nativo durante el piloto.
- Las pruebas unitarias cubren autorización, idempotencia, validación, firmas,
  CORS y selección/fallback de proveedores.
- El bucket y Worker aún no se han provisionado/desplegado porque Cloudflare
  solicita una tarjeta para habilitar R2 en esta cuenta; el usuario decidió
  diferirlo hasta producción. La prueba con Cloudflare real y datos sintéticos
  es requisito antes de la Fase 8.

### Bucket privado

- no publicar el bucket;
- crear un bucket dedicado;
- aplicar lifecycle y retención;
- habilitar CORS solo para dominios autorizados;
- no exponer claves R2 al navegador.

### API/Worker

El Worker implementado consulta Firestore con el ID token Firebase para que
Firestore valide la sesión y aplique sus reglas. También verifica el perfil,
`ownerUid`, MIME, firma binaria y tamaño; genera una ruta por `operationId`,
almacena checksum y metadata de propietario, y firma temporalmente las lecturas.

El Worker no debe aceptar rutas arbitrarias.

### URLs temporales

- crear URL de lectura corta;
- no guardar URL firmada en Firestore;
- guardar únicamente la clave del objeto;
- evitar URLs permanentes.

### Subidas desde navegador y Android

El navegador puede subir a un endpoint presignado o a un Worker. Android puede usar el mismo endpoint HTTP.

Para archivos de hasta 5 MB:

- una subida directa es suficiente;
- usar `multipart` o presigned URL;
- validar tamaño y MIME tanto en cliente como servidor;
- usar `Content-MD5` o checksum si se requiere integridad.

### Almacenamiento local temporal

Antes de subir:

- guardar `Blob` en IndexedDB;
- registrar `photoId`, checksum y estado;
- mostrar la foto desde el objeto local;
- subir al recuperar Internet;
- conservar local hasta recibir ACK.

### Integridad

- calcular SHA-256;
- enviar checksum;
- verificar tamaño;
- usar un ID de archivo estable;
- comparar el checksum remoto si el Worker lo soporta.

### Evitar duplicados

- usar `photoId` como nombre de objeto;
- usar la misma ruta en reintentos;
- aplicar `If-None-Match` o una operación idempotente;
- no crear una nueva UUID en cada reintento;
- registrar `photoId` en Firestore solo después de confirmar.

### Migración segura

1. Crear bucket R2 privado.
2. Crear Worker de autorización.
3. Añadir un adaptador de fotos que use R2.
4. Mantener Supabase como fallback.
5. Subir nuevas fotos a R2.
6. Migrar fotos antiguas en lotes.
7. Verificar checksum y referencia.
8. Cambiar lectura a R2.
9. Mantener Supabase temporalmente.
10. Eliminar archivos antiguos solo después de una ventana de reversión.

No cambiar todas las fotos en una sola operación.

## Comparación

| Criterio | Supabase actual | Firebase Storage | R2 |
|---|---|---|---|
| Acceso privado | RLS + JWT Firebase | Reglas Storage | Worker/API |
| Costo pequeño | 1 GB free | Depende de bucket/región | 10 GB-mes free |
| Egress | Incluido con límites | Tarifado | Gratuito |
| SDK navegador | Supabase JS | Firebase SDK | Worker/API |
| Android | SDK/HTTP | Firebase SDK | HTTP/Worker |
| Complejidad | Baja | Baja-media | Media |
| Riesgo de proveedor | Proyecto puede pausarse | Bajo dentro Firebase | Medio por Worker |

## Seguridad de fotografías

- cifrado en tránsito: HTTPS;
- cifrado en reposo: depender del proveedor, verificar términos y región;
- acceso con URLs temporales;
- validación de owner/patient;
- límites de tamaño/MIME;
- no usar URLs permanentes;
- no guardar claves R2;
- retención y eliminación documentadas;
- auditoría de acceso;
- consentimiento del paciente;
- protección local de fotos.

## Puntos no resueltos

- región de los proveedores;
- política de retención;
- consentimiento;
- requisitos legales por país;
- backup de fotos;
- restauración;
- límite de fotos por paciente;
- formato de metadata;
- compatibilidad con datos heredados;
- costo real de operaciones en R2.
