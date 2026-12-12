# Informe de Fase 4 - conflictos

## Resultado

Estado: **completada**.

La sincronización ahora detecta cambios del mismo campo, fusiona cambios no
solapados y presenta una vista mínima para elegir o editar valores.

## Qué se implementó

- Versión base y valor base en cada operación.
- Fusión automática cuando los campos modificados no se solapan.
- Conflicto por campo cuando ambos dispositivos cambiaron el mismo campo.
- `conflictFields` con valor local, servidor y base.
- Vista `Conflictos` en `portal.html`.
- Resolución con valor elegido/editado y nueva operación.
- Soft delete con `deletedAt`.
- Registro eliminado conserva su operación para sincronización.

## Pruebas ejecutadas

- `npm test`: 11/11 correctas.
- `npm run test:phase4`: fusión por campo y conflicto por campo en
  Firestore Emulator.
- `npm run build`: correcto.
- Prueba local: soft delete y operación pendiente.

## Riesgos

- La UI de conflicto sigue siendo mínima y debe validarse con usuarios.
- Las resoluciones se aplican al servidor mediante una nueva operación.
- Un conflicto de borrado se conserva y requiere revisión manual.

## Pendiente para Fase 5

- Captura de fotos con Capacitor.
- Compresión JPEG.
- Persistencia local de archivo.
- Subida a Supabase y actualización posterior de Firestore.
