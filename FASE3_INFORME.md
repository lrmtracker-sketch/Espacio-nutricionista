# Informe de Fase 3 - cola y sincronización

## Resultado

Estado: **completada con pruebas de emulador**.

Cada escritura local genera una operación persistente en `outbox`. El motor
sincroniza por lotes, recibe ACK y conserva la operación hasta confirmar.

## Qué se implementó

- Operaciones `{id, operationId, deviceId, entityType, entityId, action,
  payload, baseVersion, timestamp, synced, status, retryCount}`.
- Persistencia de outbox en IndexedDB y SQLite.
- ACK local solo después de sincronización remota.
- Reintentos con backoff exponencial.
- Sincronización al abrir la app y al recuperar red.
- Adaptador Firestore con transacción e `operationId`.
- Idempotencia: repetir el mismo `operationId` no incrementa la versión.

## Pruebas ejecutadas

- `npm test`: 9/9 correctas.
- `npm run test:phase3`: 20 operaciones enviadas al Firestore Emulator,
  20 documentos recibidos y repetición idempotente verificada.
- `npm run build`: correcto.

## Riesgos

- El motor actual procesa operaciones secuencialmente dentro de lotes de 20.
- El WorkManager de Android se integra en Fase 6.
- El conflicto se marca, pero la UI de resolución se implementa en Fase 4.
- La subida de fotos todavía no está integrada.

## Pendiente para Fase 4

- Versionado por registro.
- Fusión por campo.
- Pantalla de conflicto con ambos valores.
- Soft delete y detección de cambios pendientes.
