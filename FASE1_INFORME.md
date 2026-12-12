# Informe de Fase 1 - desacoplamiento de persistencia

## Resultado

Estado: **completada con la puerta física de Fase 0 pendiente**.

La aplicación conserva el comportamiento remoto actual, pero `portal.html`
ya no importa directamente Firestore ni Supabase. Las operaciones pasan por
`portalRepository`.

## Qué se implementó

- Contrato reutilizable con `createPortalRepository`.
- Adaptador remoto `portalRepository`.
- Métodos:
  - `getWorkspace`
  - `getPatients`
  - `ensureProfile`
  - `newRecordId`
  - `commitChanges`
  - `savePatient`
  - `saveConsultation`
  - `seedDemo`
  - `addDemoLibrary`
  - `uploadPhoto`
  - `createPhotoSignedUrl`
  - `deletePhoto`
  - `photoStorageConfigured`
- Migración de llamadas de `portal.html` al repositorio.
- Pruebas de contrato con adaptadores falsos.

## Pruebas ejecutadas

- `npm test`: 4/4 correctas.
- `npm run build`: build de producción correcto.
- Revisión de `portal.html`: no quedan imports directos de
  `portalDataService`/`patientPhotoService`.
- Revisión de `src`: Firestore/Supabase siguen confinados a los adaptadores
  remotos.

## Riesgos identificados

- La puerta física de Fase 0 sigue sin aprobarse; no hay medición real de
  batería ni estabilidad de WebView.
- El repositorio sigue siendo remoto; una caída de red sigue bloqueando
  escrituras hasta Fase 2.
- El contrato de `saveConsultation` conserva el lote actual de creación,
  incluyendo pacientes nuevos.
- Los métodos de dominio todavía no cubren todas las entidades; las
  operaciones genéricas permanecen para evitar cambios de comportamiento.

## Pendiente para Fase 2

- Implementar IndexedDB detrás de la misma interfaz.
- Añadir modelos locales `patients`, `consultations`, `photos`, `outbox` y
  `sync_meta`.
- Hacer que lectura y escritura funcionen sin red.
- Añadir pruebas de persistencia tras reinicio.
- Mantener el adaptador remoto como destino de sincronización.
