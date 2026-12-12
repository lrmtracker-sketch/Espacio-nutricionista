# Hoja de ruta incremental

## Objetivo

Evolucionar el portal actual sin reconstruirlo ni sustituir Firebase de forma inmediata.

## Fase 0: línea base y observabilidad

Prioridad: inmediata.

- Registrar uso de Firestore, Supabase y Cloudflare Pages.
- Verificar región y plan de Firebase.
- Verificar región y estado de Supabase.
- Documentar backups.
- Medir el tamaño de datos y fotos.
- Añadir logs de errores sin datos clínicos.
- Definir criterios de éxito para offline.

Archivos afectados:

- `README.md`
- `src/firebase/config.js`
- `src/services/portalDataService.js`
- `src/services/patientPhotoService.js`

Riesgo: bajo.

## Fase 1: separar persistencia de la UI

Prioridad: alta.

- Extraer operaciones de `portal.html` a un repositorio.
- Mantener `portalDataService.js` como adaptador Firestore.
- Crear interfaces de repositorio sin cambiar comportamiento.
- Añadir pruebas de contrato para crear/actualizar/eliminar.

Archivos afectados:

- `portal.html`
- `src/services/portalDataService.js`
- nuevos `src/repositories/*`.

Riesgo: medio. Debe mantener el comportamiento remoto actual.

## Fase 2: persistencia local de datos

Prioridad: alta.

- Crear IndexedDB.
- Guardar snapshot de workspace.
- Cargar desde IndexedDB cuando esté disponible.
- Mantener Firestore como fuente remota.
- Mostrar estado de conexión.

Archivos afectados:

- `portal.html`
- nuevo adaptador IndexedDB.

Riesgo: medio. Deben probarse limpieza, cuota y datos de varias cuentas.

## Fase 3: PWA y shell offline

Prioridad: alta.

- Crear Service Worker.
- Cachear shell y assets.
- Definir estrategia de actualización.
- Crear manifiesto PWA.
- Probar instalación en Windows.

Archivos afectados:

- `index.html`, `portal.html`, `vite.config.js`
- nuevos `manifest.webmanifest`, `sw.js`.

Riesgo: medio. Una estrategia incorrecta puede servir assets antiguos.

## Fase 4: cola offline

Prioridad: alta.

- Añadir operaciones pendientes.
- Añadir `operationId`, `entityId`, `baseVersion`.
- Guardar cambios antes de enviarlos.
- Reintentos con backoff.
- Estado visual pendiente/sincronizado/conflicto.

Archivos afectados:

- `portal.html`
- `src/services/portalDataService.js`
- nuevo sincronizador.

Riesgo: alto. Debe probarse interrupción y reintento.

## Fase 5: sincronización incremental

Prioridad: alta.

- Añadir `revision`/`version` a documentos nuevos.
- Consultar cambios desde una marca.
- Registrar ACK.
- Resolver conflictos.
- Mantener compatibilidad con documentos sin versión.

Archivos afectados:

- `portalDataService.js`
- `firestore.rules`
- `portal.html`
- modelos de datos.

Riesgo: alto. No cambiar el esquema sin migración y fallback.

## Fase 6: fotos locales y cola

Prioridad: alta.

- Guardar `Blob` local.
- Añadir checksum y estado.
- Mostrar fotos locales.
- Subir al recuperar Internet.
- Conservar el objeto hasta recibir ACK.

Archivos afectados:

- `patientPhotoService.js`
- `portal.html`
- nuevo adaptador local de fotos.

Riesgo: alto. El dispositivo puede limpiar IndexedDB.

## Fase 7: R2 piloto

Prioridad: media.

- [x] Implementar Worker con verificación Firebase/Firestore `ownerUid`,
  bucket privado, enlaces firmados, validación de imagen y subida idempotente.
- [x] Añadir cliente web R2 y selección por ruta para seguir leyendo fotos
  Supabase existentes.
- [x] Mantener Supabase para subidas Android y fallback explícito cuando el
  Worker indica que R2 no está configurado.
- [x] Añadir pruebas unitarias del Worker, cliente y fallback.
- [ ] (Diferido por decisión del usuario) Configurar bucket, Firebase project
  ID, orígenes permitidos, secreto y despliegue en Cloudflare; la cuenta solicita
  tarjeta para habilitar R2.
- [ ] Validar subida, lectura firmada, eliminación y reintento con una foto
  sintética desde el sitio desplegado cuando se autorice la activación.

Archivos afectados:

- `src/services/patientPhotoService.js`
- `src/photos/createPatientPhotoStorage.js`
- `src/photos/createR2PhotoClient.js`
- `cloudflare/photo-worker/`
- `README.md`

Estado: implementación local lista y pruebas simuladas correctas; piloto remoto
no desplegado ni validado. La provisión se difiere para evitar registrar una
tarjeta antes de producción.
Las subidas R2 se habilitan solo en navegador; no se migran fotos antiguas ni
se cambia el Worker nativo Android en esta fase. Riesgo medio. No exponer
secretos R2.

## Fase 8: migración de fotos antiguas

Prioridad: media.

- Copiar por lotes.
- Verificar checksum/tamaño.
- Actualizar referencias.
- Mantener rutas antiguas.
- Reversión a Supabase.
- Eliminar solo después de comprobación.

Riesgo: alto si se elimina antes de verificar.

## Fase 9: Android

Prioridad: media.

- Evaluar PWA instalada primero.
- Usar Capacitor si se necesita acceso nativo.
- Reutilizar el portal web.
- Implementar SQLite solo si IndexedDB no cumple.
- Probar cámara, filesystem y background sync.

Archivos afectados:

- `portal.html`
- build Vite;
- nueva configuración Capacitor.

Riesgo: medio. No reconstruir la UI.

## Fase 10: expansión a profesionales/paises

Prioridad: futura.

- Definir tenancy.
- Separar profesionales y pacientes.
- Diseñar regiones y residencia.
- Añadir auditoría.
- Revisar consentimiento y retención.
- Probar Cloudflare D1 solo si el modelo SQL es necesario.

Riesgo: alto. Requiere revisión legal y de seguridad.

## Dependencias críticas

1. Repositorio antes de offline.
2. IndexedDB antes de cola.
3. Cola antes de sync incremental.
4. Versionado antes de conflictos.
5. Worker de Auth antes de R2.
6. Piloto R2 probado con datos sintéticos antes de migración masiva.

## Riesgos principales

- pérdida de datos por cola incompleta;
- conflicto silencioso;
- datos clínicos locales sin cifrado;
- fallos de subida;
- fotos huérfanas;
- Service Worker obsoleto;
- migración de esquema;
- dependencia de región/proveedor;
- cumplimiento legal.

## Prioridades de menor riesgo

1. Documentar y medir.
2. Crear repositorio.
3. IndexedDB de lectura.
4. PWA.
5. Cola y ACK.
6. Conflictos.
7. R2 piloto.
8. Android con Capacitor.
9. Cloudflare completo solo si hay una necesidad demostrada.
