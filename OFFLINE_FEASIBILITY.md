# Viabilidad de funcionamiento offline

## Respuesta corta

Sí es viable, pero no basta con habilitar la caché de Firestore. El portal necesita:

- una PWA con Service Worker;
- persistencia local de datos;
- una cola de cambios;
- sincronización incremental;
- persistencia local de fotos;
- una estrategia de conflictos.

El código actual tiene una buena separación parcial para agregar una capa de repositorio, pero `portal.html` contiene la lógica de UI y persistencia mezclada.

## Tecnología recomendada

### IndexedDB

Recomendado para el portal web actual.

Ventajas:

- disponible en navegadores modernos y PWA;
- puede almacenar datos estructurados y `Blob`/`File`;
- reutiliza el portal web;
- no requiere migrar a SQLite.

Desventajas:

- API más compleja;
- requiere una capa de acceso;
- no ofrece sincronización por sí misma.

### SQLite

Puede ser apropiado para Android mediante Capacitor o un plugin, pero no es la primera opción para el navegador. En un PWA, IndexedDB es más natural.

### Capacitor

Puede empaquetar la aplicación web para Android y usar SQLite mediante plugin. No requiere reconstruir el portal. La app web sigue siendo la fuente principal.

## Arquitectura offline mínima

La UI debe usar un repositorio con operaciones:

- `loadWorkspace()`
- `create/update/remove`
- `listPendingChanges()`
- `sync()`
- `savePhoto/getPhoto`

El repositorio debe devolver primero datos locales y sincronizar en segundo plano.

```text
UI (portal.html)
  ↓
Repository
  ↓
IndexedDB (datos + fotos + cola)
  ↓
Sync engine
  ↓
Firestore / API
```

## Qué puede conservarse

- `portal.html` como UI.
- `src/firebase/authService.js`.
- Firebase Auth.
- `portalDataService.js` como adaptador remoto.
- Reglas de Firestore.
- modelos actuales de pacientes, citas, planes y bibliotecas.

## Qué debe cambiarse

### 1. Repositorio

Crear una capa que no sea llamada directamente desde `portal.html`. Los métodos actuales de `portalDataService.js` deben quedar como adaptador remoto.

Archivos afectados:

- `portal.html`
- `src/services/portalDataService.js`
- nuevos archivos de repositorio/local/sync.

### 2. Persistencia local

Guardar en IndexedDB:

- snapshot de cada colección;
- metadatos de sincronización;
- cola de cambios;
- archivos temporales;
- estado de usuario;
- clave de último cambio recibido.

No guardar datos clínicos sin cifrado local si el dispositivo puede ser compartido o perdido.

### 3. Service Worker

Necesario para:

- cargar el shell de la app sin Internet;
- cachear assets;
- mostrar una UI de estado offline.

No debe usar una estrategia de cache que sirva HTML antiguo sin control.

### 4. Cola de cambios

Cada operación local debe crear una operación:

- `operationId`
- `entityType`
- `entityId`
- `action`
- `payload`
- `baseVersion`
- `createdAt`
- `attemptCount`
- `status`
- `lastError`

No debe depender de `createdAt` de Firestore para identificar la operación.

### 5. Fotos locales

Guardar el archivo `Blob` en IndexedDB o en el filesystem de Capacitor. La cola debe contener:

- `photoId`
- `patientId`
- `fileKey`
- `mime`
- `size`
- `checksum`
- `remotePath`
- `uploadStatus`.

La UI debe poder seguir mostrando fotos locales antes de subirlas.

## Sincronización compatible con el esquema actual

### Identificadores únicos

Los IDs actuales de Firestore son adecuados como IDs de entidad, pero `newRecordId()` debe dejar de depender de una conexión. Puede generar un UUID local o usar `doc(collection(...)).id` con la configuración local. El ID debe ser estable y no cambiar durante el sync.

### Cambios pendientes

Cada modificación local debe registrar una operación idempotente. Una operación puede reintentarse sin crear duplicados.

### Sincronización incremental

No usar la carga completa de todas las colecciones. En la primera sincronización:

- descargar snapshot completo;
- registrar una marca de sincronización.

En siguientes:

- pedir documentos modificados desde `updatedAt` o un cursor;
- descargar solo cambios;
- confirmar la marca recibida.

Firestore no tiene un `updatedAt` de servidor que se pueda consultar con una versión de sincronización si no se añade el campo. El código actual ya escribe `updatedAt` en serverTimestamp, pero no tiene consultas incrementales.

### Reintentos

- usar backoff exponencial;
- limitar reintentos consecutivos;
- reintentar al recuperar conexión;
- reintentar al abrir la app;
- no eliminar una operación hasta recibir confirmación.

### Idempotencia

- `operationId` único;
- el servidor debe registrar operaciones procesadas;
- el mismo `operationId` no debe aplicar dos veces;
- una operación de creación debe usar el mismo ID de documento.

### Conflictos

No sobrescribir silenciosamente.

Usar una versión por documento:

- `revision` o `version`;
- `updatedAt` de servidor;
- `updatedByDevice`.

Antes de aplicar una modificación:

1. leer la versión remota;
2. comparar con `baseVersion`;
3. si coincide, aplicar;
4. si no coincide, marcar conflicto;
5. presentar opciones al usuario o una regla explícita.

Para el escenario actual, una política segura es:

- el último escritor no gana automáticamente;
- conflicto exige revisión;
- preservar ambas versiones;
- no perder notas clínicas.

### Recuperación de interrupciones

- guardar el estado antes de enviar;
- confirmar el servidor;
- guardar el ACK local;
- si se pierde el ACK, el reintento debe ser idempotente;
- no borrar la cola mientras el servidor no confirme.

### Confirmación recibida

El servidor debe devolver:

- `operationId`;
- `entityId`;
- `newVersion`;
- `serverUpdatedAt`;
- `status`;
- conflicto, si existe.

El cliente aplica el ACK y elimina la operación pendiente.

## Estrategia de conflictos por entidad

### Pacientes y fichas

Conflicto a nivel de documento. El usuario debe elegir qué campos conservar. Las notas clínicas no deben fusionarse automáticamente.

### Citas

El campo `notes`, `planChanges`, `morphology` y `progressPhotos` pueden tener cambios independientes. Se recomienda fusionar por campo solo si se registran versiones por campo.

### Planes

`recipeIds` y `exerciseIds` son arrays. Una fusión automática puede perder cambios. Marcar conflicto si la versión base difiere.

### Fotos

Las fotos deben tratarse como objetos añadidos, no como reemplazo del documento. Subir con un `photoId` estable. Si el mismo objeto se reintenta, usar `upsert: false` y la misma ruta.

## Flujo offline de una consulta

1. El usuario abre la app con PWA.
2. El repositorio carga pacientes desde IndexedDB.
3. Modifica ficha, notas o medidas.
4. La operación se guarda en IndexedDB y la UI se actualiza.
5. Se guarda el archivo local si hay foto.
6. Se marca la operación como pendiente.
7. La UI muestra "pendiente de sincronización".
8. Cuando hay Internet, el sincronizador:
   - sube fotos;
   - envía operaciones;
   - recibe ACK;
   - elimina pendientes;
   - descarga cambios remotos.

## Cómo integrar sin reconstruir

Fase 1:

- extraer `portalDataService.js` a adaptador remoto;
- crear `localRepository.js`;
- hacer que `portal.html` use `workspaceRepository`;
- mantener el comportamiento remoto durante el desarrollo.

Fase 2:

- añadir IndexedDB de lectura;
- mantener Firestore como escritura;
- probar la UI sin red.

Fase 3:

- añadir cola y sync;
- añadir Service Worker;
- probar interrupciones y conflictos.

No se recomienda empezar por migrar el portal a React/Flutter.

## Riesgos

- datos clínicos en el dispositivo;
- pérdida por limpieza del navegador;
- falta de espacio;
- conflicto de edición;
- fotos huérfanas;
- cola bloqueada por una operación inválida;
- sincronización con reloj incorrecto;
- uso de `updatedAt` como única versión;
- borrado de datos locales sin backup.

## Criterios de aceptación

- abrir pacientes descargados sin Internet;
- editar fichas y citas sin Internet;
- guardar fotos sin Internet;
- cerrar/reabrir la app sin perder pendientes;
- reintentar automáticamente;
- no duplicar documentos;
- no sobrescribir cambios remotos;
- mostrar conflictos;
- confirmar cambios con el servidor;
- recuperar tras interrupción de subida.
