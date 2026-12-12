# Informe de Fase 2 - persistencia local

## Resultado

Estado: **completada en navegador; adaptador SQLite preparado para Android**.

La app usa IndexedDB como fuente local principal. Las lecturas se sirven desde
la base local y las escrituras quedan persistidas antes de intentar el remoto.

## Qué se implementó

- Base IndexedDB `espacio-nutricionista`.
- Stores: pacientes, consultas, planes, recetas, ejercicios, fotos, outbox y
  sync_meta.
- Carga local primero y descarga remota solo cuando no existe snapshot local.
- Escritura local antes de cualquier sincronización remota.
- IDs UUID locales.
- Adaptador SQLite mediante `@capacitor-community/sqlite`.
- Selector de adaptador: SQLite en plataforma nativa, IndexedDB en navegador.
- `portal.html` carga datos locales antes de actualizar el perfil remoto.

## Pruebas ejecutadas

- `npm test`: 9/9 correctas.
- Persistencia IndexedDB tras cerrar y abrir la base: correcta.
- Escritura offline sin red: correcta.
- Build Vite: correcto.

## Riesgos

- El empaquetado Android completo se realizará en Fase 6.
- El adaptador SQLite necesita validación en APK integrado.
- Los datos locales no están cifrados todavía.
- El borrado de datos del navegador sigue siendo una pérdida potencial hasta
  el backup/exportación de Fase 7.

## Pendiente para Fase 3

- Cola persistente con ACK e idempotencia.
- Backoff exponencial.
- Activación al abrir la app y al recuperar red.
