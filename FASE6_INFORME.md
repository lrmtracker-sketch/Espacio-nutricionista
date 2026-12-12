# Fase 6 - empaquetado Android (validación parcial)

## Implementado

- Capacitor sirve los assets empaquetados desde `dist-android`; su `index.html`
  se genera a partir del `portal.html` existente.
- El build Android no usa `server.url` y no modifica el `dist` de Cloudflare
  Pages.
- `npm run android:sync` compila el portal específico para Android y sincroniza
  plugins y assets.
- Se corrigió el ámbito de funciones del adaptador SQLite para que se expongan
  sus métodos de outbox, fotos y conflictos. También se corrigió una errata
  en la declaración de columna de consultas.
- El primer inicio de sesión confirmó que Firebase aceptaba la cuenta, pero
  cargar el espacio fallaba porque las sentencias `run` abrían transacciones
  anidadas dentro de una transacción explícita. Se corrigieron esas llamadas
  para reutilizar la transacción existente.
- `dist-android/` quedó excluido de Git como salida generada.

## Pruebas ejecutadas

- `npm test`: **15/15 correctas**, incluida una regresión para verificar las
  transacciones del reemplazo del espacio SQLite.
- `npm run build`: correcto; conserva las entradas web existentes.
- `npm run android:sync`: correcto.
- Esquema SQLite ejecutado con SQLite local: correcto.
- `assembleDebug`: APK compilado correctamente.
- El APK configurado se instaló en el emulador Android 16. Firebase aceptó el
  inicio de sesión; el primer intento llegó a cargar datos y falló al
  reemplazar el espacio local por el error de transacción ya corregido.
- Tras corregir las transacciones, el acceso cargó el espacio y SQLite
  completó las lecturas/escrituras iniciales sin errores de ejecución.
- Se cerró y volvió a abrir la app, se desbloqueó con el PIN local y se
  observaron nuevas lecturas del espacio SQLite sin errores. El almacenamiento
  local se conservó durante la reinstalación.
- Se repitió el arranque en modo avión: la sesión persistida abrió el espacio
  desde SQLite sin red ni errores de ejecución.
- Se creó un registro sintético mientras el emulador estaba sin conexión:
  SQLite escribió el paciente y su operación en `outbox` sin error. Tras
  cerrar y reabrir en modo avión, la app volvió a mostrar el espacio con el
  registro local.
- Al recuperar la red, Firestore devolvió `permission-denied` para operaciones
  de la cola. No se confirmó el ACK de la operación nueva ni la sincronización
  end-to-end.
- La consola de App Check muestra Cloud Firestore en modo Supervisión y 100 %
  de solicitudes no verificadas. Supervisión no bloquea solicitudes, así que
  App Check no explica por sí solo el rechazo.
- La prueba de Firestore Emulator reprodujo el rechazo: al leer un documento
  aún inexistente, la regla accedía a `ownerUid` de un recurso nulo. Se ajustó
  localmente la lectura de documentos inexistentes para usuarios autenticados;
  las reglas para documentos existentes siguen exigiendo `ownerUid`.
- Las 3 pruebas de reglas pasaron: creación mediante transacción, aislamiento
  de otro propietario y denegación a usuarios sin sesión. `npm test` pasó
  15/15.
- Con autorización del usuario, se desplegó la corrección al proyecto de
  prueba y Firebase confirmó su publicación. Al recuperar la red, las 8
  operaciones de outbox observadas recibieron ACK: 5 seguimientos, 2
  pacientes y 1 operación de foto.
- Los logs conservaron `lastError` histórico dentro de las operaciones ya
  marcadas como `synced`; no se observó ninguna operación pendiente en ese
  reintento. El motor no borra actualmente ese campo al confirmar un ACK.
- Se instaló una versión actualizada del APK sin borrar sus datos. En modo
  avión, la cámara virtual del emulador capturó una imagen, se guardó en
  `Directory.Data` y SQLite, y la vista previa local se volvió a cargar.
- Al reconectar, la operación de foto y la actualización del seguimiento
  recibieron ACK; no se observaron errores de subida a Storage.
- La primera captura reveló que `Filesystem.mkdir` fallaba si `photos/` ya
  existía. Ahora se consulta el directorio y solo se crea cuando falta; se
  añadieron dos pruebas de regresión.
- La prueba de Fase 5 ahora verifica además que una actualización local
  posterior no sobrescriba en Firestore las rutas remotas de las fotos. `npm
  run test:phase5` pasó con cinco fotos simuladas e idempotencia.
- `npm run test:phase3` pasó: el Firestore Emulator recibió 20 documentos
  únicos aunque cada operación se envió dos veces. Esto valida el adaptador,
  no el flujo de 20 escrituras offline en Android.
- En Android, se crearon 20 pacientes sintéticos con la red apagada. Al
  reconectar, el outbox marcó `synced` 20 operaciones con 20 IDs distintos;
  no se registraron reintentos pendientes para ese lote.
- Los 20 pacientes QA con prefijo `QA_SYNC_20261212_1405_` permanecen en la
  cuenta de prueba; no los borré después de validar la sincronización.
- Tras corregir la captura y la sincronización de fotos, `npm test` pasó
  19/19 y `npm run android:sync` junto con `assembleDebug` se completaron.
- En el Samsung S23 Ultra (SM-S918B, Android 16, aproximadamente 11 GB de RAM)
  se validó el bloqueo PIN/biométrico y se instaló el APK sin limpiar datos.
- Un paciente sintético guardado offline sobrevivió a cerrar y reabrir la app;
  al recuperar la red, su operación recibió ACK.
- La cámara física capturó una imagen neutral offline y quedó guardada en el
  filesystem privado/SQLite. La primera vista previa no cargó: se corrigió la
  URI mediante `Capacitor.convertFileSrc`. También se reemplazó el enlace a
  nueva ventana por un visor dentro de la app; miniatura y apertura se
  verificaron manualmente en el teléfono.
- Se añadieron cuatro fotos neutrales más al seguimiento con el S23 offline.
  Tras restaurar Wi-Fi/datos, las cinco quedaron `synced` con rutas remotas y
  las 14 operaciones relacionadas recibieron ACK. No se mostró ni inspeccionó
  el contenido de las imágenes.
- `npm test` pasó **20/20**; `npm run android:sync` y `assembleDebug`
  finalizaron correctamente tras el arreglo de vista previa y visor.

## Criterios aún no cumplidos

- La sincronización de 20 operaciones offline pasó en el emulador Android.
  La misma prueba falta en el teléfono físico de gama baja.
- El usuario indica que el teléfono de la futura cliente es similar al S23, que
  se acepta como referencia para continuar; el modelo exacto no se confirmó y
  esto no sustituye una medición en Android 10+/2 GB.
- La regla desplegada permite a cualquier usuario autenticado comprobar si un
  ID no existe; no revela contenido y mantiene `ownerUid` para documentos
  existentes. Un usuario que conozca un ID podría distinguir un registro
  inexistente de uno existente de otro propietario.
- WorkManager ya se validó en segundo plano en el S23 con un lote nativo de 20
  operaciones; falta repetirlo en el equipo Android 10+/2 GB y tras reiniciar
  el dispositivo.
- La sesión JS siguió disponible tras reinstalar el APK conservando los datos.
  Después, una prueba de reinicio confirmó también la sesión nativa de Firebase
  y la reanudación del Worker. No se ha auditado el cifrado en reposo.

## Riesgos y siguiente paso

El APK de depuración abre la UI correcta; Firebase autenticó la cuenta y el
espacio se volvió a leer desde SQLite tras un reinicio online y offline. La
regla corregida pasó pruebas locales, se desplegó con autorización y 8
operaciones iniciales recibieron ACK; después, el lote real de 20 operaciones
offline también se sincronizó con 20 IDs únicos. Una foto sintética persistió
offline y se sincronizó al recuperar red. Fase 6 sigue incompleta: falta
validar en teléfono físico Android 10+ de gama baja y resolver la protección
segura del token en reposo.

## Actualización: Worker nativo en segundo plano

- Se implementó `NativeSyncPlugin` con autenticación Firebase Android,
  programación WorkManager periódica (30 minutos), trabajo inmediato sujeto a
  red y cancelación del trabajo al cerrar sesión.
- Se implementó `NativeOutboxSyncWorker`: lee la base
  `espacio_nutricionistaSQLite.db`, procesa operaciones por lotes de 20,
  aplica idempotencia/versiones en transacciones Firestore, registra conflictos
  de campo y conserva reintentos pendientes con backoff.
- Para las fotos, valida el archivo local y su tamaño, sube a Supabase Storage,
  obtiene URL firmada y escribe la referencia Firestore después de la subida.
  La actualización local/ACK ocurre solo tras completar ambos pasos.
- Las escrituras del repositorio solicitan un trabajo nativo después de guardar
  localmente. Los lotes pendientes se encadenan para que un outbox de más de 20
  operaciones no quede detenido al terminar el primer lote.
- Se añadió Guava Android como dependencia de compilación requerida para
  `ListenableFuture` usado por WorkManager, que Firebase había sustituido por
  un artefacto vacío en el classpath.
- `npm test`: **28/28 correctas**. `npm run build`, `npm run android:sync` y
  `assembleDebug` finalizaron correctamente usando JDK 21. El APK actualizado
  se instaló con `adb install -r` y se abrió en el S23 sin errores fatales en
  los logs consultados.
- Se corrigió el flujo de login: Firebase Auth de la aplicación ahora se
  autentica primero y un fallo de autenticación nativa/WorkManager no la
  devuelve al login. La interfaz muestra una advertencia de sincronización
  degradada y registra solo el tipo/código del error, nunca la contraseña.
- Tras el reporte de que el formulario se recargaba al tocar Entrar, los logs
  del WebView revelaron `INTERNAL ASSERTION FAILED: Expected a class
  definition`. Firebase Auth espera clases de persistencia instanciables; el
  adaptador SecureStorage entregaba un objeto plano, lo que detenía el módulo
  antes de registrar el submit del formulario. Se corrigió para devolver una
  clase compatible y se añadió una prueba de regresión.
- El APK con la corrección se reinstaló y abrió en el S23. En la comprobación
  posterior no aparecieron ese error, errores JavaScript no capturados ni
  excepciones fatales. La prueba de inicio de sesión con la cuenta todavía
  queda pendiente.
- `npm run test:phase3` confirmó 20 documentos únicos con reintento
  idempotente en Firestore Emulator; `npm run test:phase5` confirmó cinco
  fotos offline, reintento idempotente y actualización de Firestore en el
  emulador. Estas pruebas no ejecutan el Worker Android nativo.

### Pendiente antes de cerrar Fase 6

- El Worker real se validó en segundo plano en el S23 con un lote de 20
  pacientes sintéticos; las 20 operaciones únicas quedaron `synced` después
  de restaurar la red. Una operación adicional también se sincronizó tras
  reiniciar el dispositivo, antes de volver a abrir la app.
- La URL firmada de la foto sintética respondió HTTP 200. No se usaron ni
  inspeccionaron fotos personales.
- Aunque la persistencia JS usa SecureStorage, el almacenamiento de sesión
  interno del SDK Firebase Android es independiente y su protección en reposo
  no se ha validado; no se declara cumplido el requisito de Keystore.
- El S23 (Android 16, ~11 GB) no cubre la prueba original en Android 10+/2 GB.
- Fases 7 y 8 siguen detenidas hasta validar estos criterios.

### Mitigación de registro de datos sensibles

- Se confirmó en Capacitor Android que el nivel de depuración puede registrar
  los argumentos de llamadas nativas; por ello una autenticación nativa podía
  dejar datos sensibles en `logcat`.
- Se configuró `android.loggingBehavior: "none"` en
  `capacitor.config.json`. La configuración sincronizada dentro del APK también
  se verificó. Esta opción desactiva todo el logging de Capacitor, no solo el
  de autenticación; los errores de acceso siguen mostrándose en la interfaz.
- Se detuvo la app y se limpió el buffer de `logcat` antes de reinstalar el APK.
  `npm run android:sync` y `assembleDebug` finalizaron; el APK se instaló sin
  borrar datos y el portal inició. En la muestra de arranque posterior no se
  detectó registro de argumentos de métodos. No se repitió el login nativo para
  evitar volver a exponer credenciales.
- La cuenta de prueba usada anteriormente debe cambiar su contraseña como
  precaución; no compartir la nueva contraseña por el chat.

### Actualización: Worker y foto sintética en segundo plano

- En el Samsung S23 se guardó un paciente QA con prefijo
  `QA_NATIVE_WORKER_` sin red. Tras enviar la app al segundo plano y restaurar
  Wi-Fi/datos, el outbox marcó la operación como `synced`.
- Se creó una cita para ese paciente y se adjuntó una imagen sintética generada
  localmente mientras el teléfono estaba offline. Se verificó el archivo en el
  filesystem privado, con estado `pending`, antes de reconectar.
- Tras restaurar la red y mantener la app en segundo plano, las operaciones de
  cita y foto recibieron ACK; la foto quedó `synced`, con ruta y URL remotas.
  Una petición HEAD al enlace firmado devolvió HTTP 200. No se mostró la URL.
- La prueba detectó que el adaptador SQLite recibía un `Blob` desde el selector
  de archivos, pero solo persistía rutas usadas por la cámara. Se corrigió
  `savePhoto` para escribir los blobs comprimidos en `Directory.Data` antes de
  encolar la operación. Cámara y subida de archivo comparten ahora la creación
  del directorio `photos/`.
- Se añadió una prueba unitaria para la persistencia del blob y su operación
  outbox. `npm test`: **29/29**. `npm run android:sync` y `assembleDebug`
  finalizaron; el APK se instaló sin borrar datos.
- El paciente, la cita y la imagen QA sintética permanecen en la cuenta de
  prueba; no contienen datos clínicos reales.
- Sigue pendiente medir batería y estabilidad en Android 10+/2 GB y verificar
  la protección real de tokens en reposo. El S23 no sustituye la prueba del
  equipo de gama baja.

### Actualización: lote nativo de 20 operaciones

- Se crearon 20 pacientes vacíos con prefijo `QA_NATIVE_BATCH_` mientras el
  S23 estaba offline. Antes de reconectar se verificaron 20 operaciones
  pendientes con 20 `operationId` distintos.
- Con la aplicación en segundo plano y la red restaurada, el Worker nativo
  marcó las 20 operaciones como `synced`. El teléfono mantuvo Wi-Fi y datos
  móviles habilitados al finalizar.
- Los registros QA permanecen en la cuenta de prueba y no contienen datos
  clínicos. No se consultaron logs ni se usaron credenciales durante la prueba.

### Actualización: persistencia después de reiniciar el dispositivo

- Se creó una operación QA pendiente sin conexión y se confirmó su estado
  `pending` en SQLite antes del reinicio del S23.
- Con la red desactivada, se reinició el teléfono. Tras completar el arranque,
  se restauraron Wi-Fi y datos móviles y se dejó actuar a WorkManager sin abrir
  el portal.
- La operación pasó a `synced` antes de abrir la aplicación. Luego, al abrirla,
  la pantalla del portal apareció y el formulario de login permaneció oculto.
  Esto verifica la reanudación del trabajo y la restauración de la sesión en
  este dispositivo, pero no demuestra cifrado en reposo.
- El registro QA con prefijo `QA_NATIVE_REBOOT_` permanece en la cuenta de
  prueba y no contiene datos clínicos. No se introdujeron credenciales ni se
  leyeron logs.
