# Informe de Fase 0 - prototipo Capacitor/SQLite

## Resultado

Estado: **validación preliminar aprobada; puerta física pendiente**.

El prototipo compila, instala y ejecuta en un emulador Android 16 con 2 GB
de RAM. El flujo completo se comprobó con Firebase Emulator:

1. cámara -> archivo local;
2. archivo -> `Directory.Data`;
3. operación -> SQLite `outbox`;
4. modo offline -> cola preservada;
5. recuperación -> ACK;
6. Firestore Emulator -> documento con `operationId` y `version=1`;
7. reintento del mismo `operationId` -> `version` permanece 1.

La validación física en Android 10+ de gama baja no se pudo ejecutar, por lo
que no se puede afirmar que el consumo de batería ni la estabilidad real del
WebView cumplen la puerta.

## Pruebas ejecutadas

- `npm run build`: correcto.
- `npm run test:phase0`: correcto.
- `gradlew assembleDebug`: correcto.
- Instalación del APK en emulador: correcto.
- Arranque del WebView y proceso Android: correcto.
- SQLite: tabla `outbox` creada y persistente tras reinicio de la app.
- Cámara: foto capturada y guardada en `files/photos`.
- Cola offline: operación `pending` preservada.
- Auth Emulator: inicio de sesión correcto.
- Firestore Emulator: documento sincronizado con `operationId`.
- Idempotencia: dos llamadas con el mismo `operationId` dejan `version=1`.
- `npm audit --omit=dev`: 0 vulnerabilidades en dependencias runtime.

## Métricas observadas

- Emulador: Android 16, arquitectura x86_64, 2 GB RAM.
- APK: build debug generado con éxito.
- SQLite: operación persistente tras forzar cierre y reiniciar.
- WebView: proceso activo y estable durante la prueba; no hubo prueba de
  resistencia prolongada.
- Batería: no medible de forma representativa en emulador.
- Velocidad de sincronización: ACK recibido en la prueba local; no se midió
  latencia de red real.

## Riesgos identificados

- Un emulador no representa consumo de batería ni memoria de hardware real.
- El emulador usado es Android 16; el criterio pide Android 10+ de gama baja.
- No se probó apagado repentino, cuota de almacenamiento ni reinicio del
  dispositivo.
- El prototipo usa Firebase Emulator; debe repetirse con el proyecto real
  antes de producción.
- El WebView usa `usesCleartextTraffic=true` solo para el emulador. En
  producción debe limitarse al host local o eliminarse.

## Pendiente para la siguiente fase

- Ejecutar la misma prueba en un teléfono físico de 2 GB RAM con Android 10+.
- Medir batería y estabilidad del WebView durante al menos 30 minutos.
- Confirmar sincronización contra el proyecto Firebase real.
- Si la prueba física falla, detener la evolución.
- Solo después de aprobar la puerta física iniciar la Fase 1.
