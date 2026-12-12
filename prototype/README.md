# Prototipo Fase 0

Este directorio contiene un prototipo mínimo separado del portal existente.

Valida:

- cámara + filesystem;
- SQLite persistente;
- cola local;
- modo offline simulado;
- recuperación de red;
- sincronización idempotente con Firestore.

No modifica `portal.html`.

## Validación

```powershell
npm install
npm run build
npm run test:phase0
npx cap sync android
.\android\gradlew.bat assembleDebug
```

`test:phase0` requiere Auth Emulator y Firestore Emulator en los puertos
9099/8080. El prototipo se probó en Android 16 con 2 GB RAM; la validación
en hardware físico de gama baja sigue pendiente.
