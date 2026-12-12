# Arquitectura offline-first - decisiones

## Fase 0 - prototipo de viabilidad

### Qué se hizo

- Se creó `prototype/` como proyecto mínimo separado del portal existente.
- Se añadió Capacitor 7 para Android.
- Se integraron `@capacitor-community/sqlite`, `@capacitor/camera`,
  `@capacitor/filesystem` y `@capacitor/network`.
- Se creó una cola SQLite `outbox` persistente.
- La cámara guarda una foto en `Directory.Data`, registra una operación local
  y conserva el estado `pending`.
- Se añadió una sincronización idempotente con Firestore mediante
  `operationId`, transacción y `version`.
- Se configuró Firebase Auth/Firestore Emulator para validar sin tocar el
  proyecto real.

### Por qué

- El prototipo aislado permite validar la tecnología sin modificar `portal.html`.
- SQLite es la fuente local propuesta para Android.
- Una operación estable permite reintentar sin duplicar documentos.
- El emulador local permite validar el flujo sin credenciales reales ni datos
  clínicos.

### Qué se descartó

- No se modificó la aplicación existente ni su UI.
- No se migró Firebase Auth/Firestore.
- No se añadió una librería de sincronización: el prototipo usa una
  transacción explícita para verificar la idempotencia.
- No se añadió cifrado local en esta fase: se valida después de fijar el
  modelo de seguridad.

### Dependencias nuevas

- `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`: empaquetado
  Android y puente nativo.
- `@capacitor-community/sqlite`: persistencia SQL nativa en Android.
- `@capacitor/camera`: captura de foto.
- `@capacitor/filesystem`: persistencia local del archivo.
- `@capacitor/network`: detección de red.
- `firebase` 13.5: SDK actual para Auth/Firestore. Se usó 13.5 porque la
  versión 12 instalada por el prototipo tenía vulnerabilidades conocidas.
- `vite` 6.4: build del SPA existente y del prototipo.

### Resultado de la puerta de Fase 0

La validación preliminar en emulador fue funcional, pero la puerta completa
no se considera aprobada porque no se pudo medir batería ni estabilidad real
en un dispositivo físico de gama baja. La Fase 1 permanece bloqueada hasta
tener esa validación física.

## Fase 1 - desacoplamiento de persistencia

### Qué se hizo

- Se creó `src/repositories/createPortalRepository.js` con una interfaz
  unificada para datos, pacientes, consultas y fotos.
- Se creó `src/repositories/portalRepository.js` como adaptador remoto.
- El adaptador remoto conserva `portalDataService.js` y
  `patientPhotoService.js` como implementaciones actuales.
- `portal.html` dejó de importar servicios de Firestore/Supabase y utiliza
  `portalRepository`.
- Se añadieron métodos de dominio `getPatients`, `savePatient` y
  `saveConsultation`, además de operaciones de workspace y fotos.
- Se añadió una prueba Node sin dependencias externas para el contrato del
  repositorio.

### Por qué

- La UI pasa a depender de una interfaz, no de proveedores concretos.
- El comportamiento remoto actual se conserva mientras se diseña la
  persistencia local.
- Las pruebas pueden validar el contrato con adaptadores falsos sin iniciar
  Firebase ni Supabase.

### Qué se descartó

- No se añadió IndexedDB/SQLite en esta fase.
- No se cambió la semántica de Firestore ni las reglas `ownerUid`.
- No se sustituyó Firebase Auth.
- No se creó una capa de casos de uso adicional: el repositorio mantiene el
  contrato mínimo necesario para la migración incremental.

### Resultado

- `npm test`: 4 pruebas correctas.
- `npm run build`: build de producción correcto.
- `portal.html` no importa directamente Firestore/Supabase.
- Los servicios remotos siguen siendo la única implementación.

### Pendiente

- Añadir IndexedDB en Fase 2.
- Mantener la puerta física de Fase 0 como pendiente y explícita.

## Fase 2 - persistencia local

### Qué se hizo

- Se creó el adaptador IndexedDB con stores locales.
- Se creó el adaptador SQLite para Android detrás de la misma interfaz.
- Se añadió `createLocalFirstPortalData`.
- `portal.html` carga datos locales antes de consultar el perfil remoto.
- Las escrituras se guardan localmente antes de cualquier sincronización.

### Por qué

- IndexedDB es la opción nativa del navegador y no requiere librería.
- SQLite aporta persistencia nativa en Android.
- La interfaz común permite cambiar de proveedor sin modificar la UI.

### Dependencias nuevas

- `@capacitor/core` y `@capacitor-community/sqlite`: puente y persistencia
  nativa Android.
- `fake-indexeddb`: dependencia de prueba para validar IndexedDB en Node.

## Fase 3 - cola de sincronización

### Qué se hizo

- Se añadió outbox persistente con `operationId`, `deviceId`, versión base,
  estado y reintentos.
- Se creó el motor de sincronización con lotes de 20.
- Se añadió adaptador Firestore transaccional e idempotente.
- Se activó sincronización al abrir la app y al recuperar red.

### Por qué

- El ACK local evita borrar operaciones antes de confirmar el servidor.
- La transacción verifica `operationId` antes de escribir.
- El backoff evita saturar la red durante fallos.

### Qué se descartó

- No se añadió WorkManager todavía; corresponde a Fase 6.
- No se añadió resolución visual de conflicto; corresponde a Fase 4.

### Validación

- `npm run test:phase3` escribe 20 documentos con las reglas ownerUid del
  Firestore Emulator y repite las mismas operaciones; confirma 20 documentos
  únicos. Esto no sustituye la prueba de 20 escrituras offline en Android.

## Fase 4 - conflictos

### Qué se hizo

- Se añadió `baseValue` a las operaciones.
- Se compararon campos de base, servidor y local.
- Se fusionaron cambios no solapados.
- Se marcaron conflictos por campo.
- Se añadió una vista mínima de resolución.
- Se implementó soft delete.

### Por qué

- El último escritor no gana automáticamente.
- Preservar ambos valores evita pérdida de notas clínicas.
- El valor base permite distinguir cambios reales de campos no modificados.

### Qué se descartó

- No se añadió resolución automática de arrays complejos; se marca conflicto.

## Fase 5 - fotos offline (validación parcial)

### Qué se hizo

- Se añadió compresión y persistencia local de fotos con operaciones pendientes.
- La sincronización sube primero la foto a Supabase y registra después su URL
  en Firestore.
- Se probaron cinco fotos con almacenamiento remoto simulado y Firestore
  Emulator.

### Pendiente

- Se validó una sola foto sintética contra el proyecto de prueba desde el
  emulador Android; faltan cinco fotos reales y la prueba en dispositivo físico.

### Integración de foto con seguimiento

- La referencia local de foto usa `local://<photoId>`. Al sincronizar un
  seguimiento, las referencias locales aún no subidas se omiten; si la foto ya
  tiene una referencia remota, se conserva su ruta de Supabase.
- La prueba de Fase 5 cubre cinco fotos, reintentos idempotentes y una
  actualización posterior del seguimiento, verificando que no se reemplacen
  las rutas remotas con rutas locales.

## Fase 6 - empaquetado Android (parcial; criterios pendientes)

### Qué se hizo

- Se configuró una salida Vite aislada (`dist-android`) cuyo `index.html` es
  el portal existente. Los builds web continúan usando `dist` y conservan la
  página de inicio actual.
- Se eliminó `server.url` de Capacitor: esa opción apunta a un servidor de
  desarrollo remoto y no debe usarse para servir los assets empaquetados.
- `npm run android:sync` ahora genera el build Android antes de sincronizar
  los assets y plugins con Capacitor.
- Se reparó el ámbito de las operaciones del adaptador SQLite: el outbox y
  los métodos de foto/conflicto ahora se exponen correctamente.
- Se corrigió una errata SQL en el esquema de consultas y se añadió una
  prueba de regresión del adaptador.
- Se añadió `@firebase/rules-unit-testing` como dependencia de desarrollo y
  una prueba del permiso de lectura-escritura transaccional para registros
  nuevos, manteniendo el aislamiento por `ownerUid`. No se incluye en el
  bundle de la aplicación.
- Tras el primer login Android, se corrigieron las escrituras `run` que
  iniciaban transacciones anidadas durante `replaceWorkspace`,
  `commitPortalChanges` y `clearLocalData`. Las escrituras ahora participan en
  la transacción explícita.

### Por qué

- Capacitor sirve por defecto el `index.html` de `webDir`; así el APK abre
  `portal.html` sin alterar el punto de entrada web ni depender de localhost.
- Mantener la salida nativa separada evita cambiar el punto de entrada del
  despliegue web.
- Probar las reglas en el emulador permite diagnosticar denegaciones sin
  modificar datos ni reglas del proyecto remoto.

### Validación completada

- `npm test`: 15/15 pruebas correctas.
- `npm run build` y `npm run android:sync`: correctos.
- El esquema SQL se ejecutó en SQLite sin error.
- `assembleDebug` compiló e instaló en emulador Android 16 con ~2,5 GB de RAM.
- El APK abre la pantalla de acceso del portal y no presenta errores JavaScript
  en el arranque.
- Firebase aceptó el login de prueba; la primera carga detectó el fallo de
  transacciones anidadas. Tras corregirlas, el APK autenticó, guardó/cargó el
  espacio con SQLite y volvió a leerlo después de cerrar y reabrir la app, sin
  errores de ejecución.
- Un arranque en modo avión volvió a leer el espacio local sin requerir red.
- Una escritura sintética offline persistió en SQLite y `outbox`, y se cargó
  tras reiniciar en modo avión. Al volver la red, Firestore devolvió
  `permission-denied`; no hubo ACK confirmado.
- Se desplegaron las reglas ownerUid actuales al proyecto de prueba y la
  publicación compiló correctamente. Una prueba posterior reveló que la
  transacción necesita leer el documento inexistente antes de crearlo.
- La consola de App Check muestra Cloud Firestore en Supervisión con 100 % de
  solicitudes no verificadas; este modo monitoriza, pero no bloquea esas
  solicitudes.
- La prueba del emulador confirmó que leer un documento inexistente fallaba
  con `Null value error` antes de crearlo. Se ajustó la lectura para permitir
  ese caso solo a usuarios autenticados; los documentos existentes siguen
  limitados por `ownerUid`.
- Riesgo residual de esa regla: una persona autenticada que conozca un ID
  podría distinguir un documento inexistente de uno existente de otro
  propietario por el resultado de lectura, pero no puede leer su contenido.
- Se añadió `@firebase/rules-unit-testing` y pruebas para la transacción de
  creación, el aislamiento entre propietarios y la denegación a usuarios no
  autenticados. Las 3 pruebas de reglas pasaron en Firestore Emulator; `npm test`
  también pasó (15/15).
- `test:firestore-rules` usa Firebase CLI 14.22 para admitir Java 17 durante
  pruebas locales; no se usa para desplegar reglas.
- Con autorización del usuario, la regla corregida se desplegó al proyecto de
  prueba. Tras recuperar red, se marcaron como `synced` 8 operaciones: 5
  seguimientos, 2 pacientes y 1 operación de foto.
- En una prueba Android posterior, se guardaron 20 pacientes sintéticos en
  SQLite/outbox sin red. Al reconectar, se registraron 20 ACK con 20 IDs de
  operación distintos; los registros `QA_SYNC_...` permanecen en la cuenta
  de prueba. La prueba física en Android de gama baja sigue pendiente.
- Se corrigió la creación repetida del directorio `photos/`: `Filesystem.mkdir`
  devolvía error cuando ya existía. La captura ahora consulta primero y crea
  el directorio solo si falta.
- En el emulador, con modo avión activo, se tomó una imagen sintética, se guardó
  en el filesystem privado y SQLite, y volvió a mostrarse en la vista previa.
  Al restaurar la red, tanto la foto como la actualización de seguimiento
  recibieron ACK sin error de Storage.
- Las pruebas unitarias verifican directorio existente/ausente y resolución de
  referencias locales de foto y entrega como Blob URL a la WebView.
  `npm test`: 20/20; `npm run test:phase5`:
  correcto; `npm run android:sync` y `assembleDebug`: correctos.
- En el Samsung S23 Ultra (SM-S918B, Android 16, aproximadamente 11 GB de RAM)
  se confirmó el bloqueo PIN/biométrico. Un paciente sintético guardado offline
  persistió tras cerrar y reabrir la app; al restaurar la red, su operación
  recibió ACK.
- La cámara física guardó una foto neutral offline. La vista previa se corrigió
  convirtiendo la URI de filesystem con `Capacitor.convertFileSrc`; se añadió
  un visor modal dentro de la app porque el enlace `target="_blank"` no abría
  en el WebView. La miniatura y el visor se validaron en el S23. Al reconectar,
  la primera foto quedó `synced`, con ruta remota, y las 5 operaciones
  relacionadas recibieron ACK.
- Se añadieron otras cuatro fotos neutrales al mismo seguimiento mientras el
  S23 estaba offline. Al reconectar, las 5 fotos quedaron `synced` con rutas
  remotas y las 14 operaciones relacionadas recibieron ACK.
- Las líneas `permission-denied` observadas en los logs estaban guardadas en
  el campo histórico `lastError` de esas operaciones ya confirmadas. El
  adaptador conserva ese campo al marcar el ACK, por lo que no representa un
  rechazo nuevo ni una operación pendiente.
- La sincronización remota anterior cubrió 8 operaciones. La validación más
  reciente del Worker nativo procesó 20 operaciones offline con 20
  `operationId` únicos y ACK antes de marcar `synced`.

### Pendiente para cerrar Fase 6

- El usuario indica que el teléfono de la futura cliente es similar al S23, por
  lo que se usa como referencia para continuar. El modelo exacto no se verificó
  y el S23 no mide el rendimiento del criterio original de Android 10+/2 GB.
- La corrección permite a usuarios autenticados comprobar si un ID no existe;
  no revela el contenido de documentos existentes de otros propietarios.
- La sesión JS de Firebase Auth sobrevivió a la actualización in-place y a un
  cierre forzado/reapertura sin red en el S23; el portal restauró el usuario y
  los datos locales. Sigue pendiente confirmar la sesión Firebase nativa que
  necesita el Worker.
- Por instrucción del usuario, la validación del teléfono Android de gama baja
  no bloquea el piloto R2. La Fase 8 sí espera una validación de R2 con datos
  sintéticos.

### Actualización: sincronización nativa en segundo plano

- Se añadió el plugin `NativeSync` y un `Worker` nativo que lee el outbox de la
  misma base SQLite, procesa hasta 20 operaciones por lote, usa transacciones
  Firestore con `operationId`, conserva la fusión/conflictos por campo y marca
  ACK solo después de confirmar el servidor.
- Para fotos, el Worker sube primero a Supabase Storage con el token Firebase
  nativo, registra después la ruta en Firestore y actualiza el estado local.
  Los fallos permanecen pendientes con backoff; los conflictos quedan
  marcados para resolución local.
- WorkManager queda sujeto a conectividad: se programa periódicamente cada 30
  minutos y también después de escrituras locales. Los lotes restantes se
  encadenan para no abandonar operaciones después del primer grupo de 20.
- Se añadió Guava Android porque el SDK de Firebase resuelve
  `listenablefuture` a un artefacto vacío y WorkManager requiere esa clase al
  compilar el Worker.
- El adaptador de SecureStorage se entrega como clase de persistencia
  instanciable, conforme al contrato que Firebase Auth usa en `initializeAuth`.
  Pasarlo como objeto plano detenía el módulo durante el arranque y dejaba el
  formulario HTML sin manejador; el SDK registraba `Expected a class
  definition`. Se añadió una prueba que verifica el contrato de clase.
- El login JS se ejecuta antes del intento opcional de autenticación nativa.
  Un fallo de WorkManager ya no expulsa al usuario y se muestra como aviso
  separado; las credenciales inválidas de Firebase JS conservan un mensaje de
  error de acceso.
- El login nativo ahora encola una ejecución inmediata además del trabajo
  periódico. Si el Worker no encuentra usuario Firebase nativo, registra una
  advertencia y no marca el trabajo como éxito; el outbox queda disponible para
  otro intento.
- El Worker aún requiere una sesión nativa. El flujo actualizado autentica
  primero Firebase JS y no bloquea el acceso si la autenticación Android falla;
  en ese caso avisa que el sync en segundo plano no está activo. Una sesión JS
  heredada no entrega credenciales al SDK Android, así que el Worker puede
  requerir una autenticación nativa nueva.
- El 12-12-2026 se validó en el S23 un lote nativo de 20 pacientes guardados
  offline. Antes de reconectar había 20 operaciones pendientes y 20
  `operationId` únicos; al recuperar la red con la app en segundo plano, las 20
  quedaron `synced`.
- Se adjuntó una imagen sintética a una cita del paciente QA mientras el S23
  estaba offline. La cita y la foto recibieron ACK en segundo plano al volver
  la red; el enlace firmado de Supabase respondió HTTP 200.
- La prueba reveló y corrigió que el adaptador SQLite no guardaba en filesystem
  los `Blob` recibidos desde el selector de archivos. Ahora los escribe en
  `Directory.Data`; el directorio de fotos se comparte con la captura de cámara.
  `npm test` pasó 29/29 y `android:sync`/`assembleDebug` terminaron bien.
- Los datos de prueba con prefijos `QA_NATIVE_WORKER_` y
  `QA_NATIVE_BATCH_` se dejaron en la cuenta de prueba, sin información
  clínica real.
- La sesión persistida permitió al Worker completar esas operaciones tras
  reinstalar el APK conservando los datos. Una operación pendiente también
  sobrevivió al reinicio del S23 y recibió ACK antes de abrir el portal; después
  del arranque, la UI volvió al portal sin mostrar el formulario de login.

### Actualización: cifrado de SQLite Android (validación parcial en S23)

- Se activa el cifrado nativo de `@capacitor-community/sqlite` con SQLCipher.
  La clave aleatoria se guarda en las preferencias cifradas del plugin, bajo
  Android Keystore; no se expone a JavaScript ni se registra en logs.
- Si existe la base SQLite antigua sin cifrar, se exporta, importa en una base
  cifrada distinta y se compara su contenido. La fuente antigua solo se elimina
  después de verificar la copia cifrada.
- Un marcador en el almacenamiento privado informa al Worker de sincronización
  que la migración está en curso. El marcador se retira después de abrir la base
  cifrada y preparar el esquema; si algo falla, permanece para que el Worker no
  acceda a una base incompleta.
- El Worker nativo ahora abre el mismo archivo SQLCipher y lee la clave de las
  preferencias protegidas. Se añadieron `sqlcipher-android` y
  `androidx.security:security-crypto` como dependencias directas porque el
  Worker Java usa esas APIs.
- `android:allowBackup="false"` evita restaurar una base cifrada sin su clave
  Keystore. Por ello, borrar los datos de la app o desinstalarla puede perder
  registros, fotos y operaciones que aún no se hayan sincronizado.
- Los archivos de foto Android en `Directory.Data/photos` ahora usan AES-GCM
  con una clave no exportable de Android Keystore. Al abrir la base se cifran
  de forma idempotente los archivos que ya existían; las nuevas fotos se cifran
  antes de registrar su ruta local. La vista previa se descifra en memoria y el
  Worker usa un temporal privado, que elimina tras intentar la subida.
- No se añadió una dependencia para el cifrado: usa Android Keystore y APIs
  criptográficas del sistema. En navegador, las fotos siguen como Blob en
  IndexedDB, protegidas por el almacenamiento del navegador y del perfil del
  sistema operativo, pero sin cifrado propio de la aplicación.
- `npm test` pasó después de añadir pruebas de migración, verificación y cierre
  del marcador.
- La validación del cifrado de fotos pasó `npm test` (45/45),
  `npm run build`, `npm run android:sync` y `:app:assembleDebug`. No se añadió
  ninguna dependencia.
- En el S23 se actualizó el APK sin borrar datos: los seis archivos que ya
  existían en el directorio privado quedaron con el marcador cifrado esperado,
  el portal volvió a abrir autenticado y una prueba sintética del plugin
  confirmó cifrado y descifrado AES-GCM. La prueba temporal se eliminó.
- El 12-12-2026 se instaló el APK actualizado en el Samsung S23 Ultra (Android
  16) sin borrar los datos de la app. La primera ejecución detectó que el plugin
  requiere mantener abierta la conexión antigua hasta borrarla; se corrigió el
  orden y se reinstaló el APK conservando los datos.
- La segunda ejecución completó la migración: el archivo SQLite sin cifrar ya no
  existe, la base cifrada permanece y el marcador de migración fue retirado. El
  proceso de la app siguió activo y no se registró un crash. El Worker informó
  `synced=0, failed=0, conflicts=0`; no había operaciones pendientes, por lo que
  esto no valida un nuevo envío remoto.
- Después de cerrar y volver a abrir la app, la usuaria confirmó que el portal
  cargó y mostró sus datos. La base cifrada sigue presente, la base sin cifrar
  y el marcador siguen ausentes, y no se registró un crash.

La compilación, instalación, migración y reapertura se verificaron en el S23.
La prueba adicional descrita abajo confirmó persistencia offline y un commit
remoto después del cifrado; aún falta confirmar que el ACK lo emitió el Worker
nativo en segundo plano. Los bytes de las fotos Android ya están cifrados; el
cifrado propio de fotos en navegador sigue pendiente.

### Ajuste del área superior en Android

- Se activó `android.adjustMarginsForEdgeToEdge: "auto"` para que Capacitor
  aplique los insets de las barras del sistema en Android 15+ sin afectar el
  layout web ni los Android anteriores.
- El tema Android fija el fondo de la barra de estado en crema con iconos oscuros.
  También fija `windowBackground` en el tema principal y el tema de inicio para
  conservar el contraste con el modo oscuro de One UI. En móvil, el encabezado
  distribuye marca/menú y acciones en dos filas para evitar que se encimen.
- `npm test` y `npm run android:sync` terminaron correctamente; el APK debug se
  compiló y se instaló en el emulador. La comprobación inicial en el S23 reveló
  que One UI oscuro dejaba iconos oscuros sobre fondo oscuro; tras fijar
  `windowBackground`, se reinstaló el APK en el S23 conservando los datos. La
  captura del dispositivo confirma fondo crema e iconos legibles, el encabezado
  en dos filas sin solapamiento y el portal autenticado cargado correctamente.
- Con Wi-Fi y datos móviles desactivados, se creó un registro sintético de QA.
  Tras forzar el cierre y reabrir la app todavía offline, el portal restauró la
  sesión y mostró el registro local. Al recuperar la red se observaron respuestas
  HTTP 200 de Firestore para el commit y para el soft delete de limpieza. Esto
  valida persistencia y sincronización tras el cifrado por la ruta web/foreground,
  pero no atribuye el ACK al Worker nativo: no se obtuvo su log `synced=1`.
- Tras añadir el enqueue inmediato y el diagnóstico de autenticación, se creó
  otra ficha QA offline con la app en segundo plano. Firestore devolvió HTTP 200
  para un commit, pero no apareció el log `synced=1` del Worker; el origen del
  commit no queda probado. La ficha QA se soft-deleted desde la app.
- `npm test`: 44/44; `npm run android:sync` y `:app:assembleDebug` correctos.
  (Esta validación precede al cifrado de fotos.) Siguen pendientes la validación
  aislada del ACK nativo y el rendimiento en Android 10+/2 GB.

## Fase 7 - piloto privado R2 (implementación local)

### Qué se hizo

- Se creó `cloudflare/photo-worker/` con Worker de autorización Firebase,
  validación de MIME/firma y tamaño, checksum SHA-256, claves idempotentes,
  lecturas HMAC de cinco minutos y eliminación limitada al propietario.
- El Worker consulta el perfil y documento de paciente en Firestore usando el
  ID token del usuario; Firestore aplica las reglas existentes de `ownerUid`.
- Se añadió un cliente R2 para navegador y selección de proveedor por ruta:
  nuevas subidas web usan R2 cuando está configurado; fotos antiguas siguen en
  Supabase.
- Android conserva Supabase para sus subidas en segundo plano. Los fallos de
  red no se convierten en fallback silencioso; solo la ausencia declarada del
  binding R2 permite fallback a Supabase.
- Se añadieron pruebas unitarias del Worker, cliente y selección/fallback.
- Se documentó la configuración Wrangler sin secretos y el procedimiento de
  despliegue en `README.md`.
- No se añadió ninguna dependencia de runtime: el Worker usa las APIs Web
  disponibles en Cloudflare; Wrangler se ejecuta con `npx` solo para desplegar.

### Validación y estado

- `npm test`: 37/37 pruebas correctas.
- `npm run build`: correcto. Vite muestra el aviso existente de chunk grande
  para el bundle del portal.
- `npx wrangler deploy --dry-run`: correcto; empaqueta el Worker y resuelve el
  binding R2 definido en la configuración de ejemplo.
- El Worker y el bucket no se han desplegado ni configurado en Cloudflare; el
  piloto no está activo en producción. Cloudflare solicita una tarjeta para
  habilitar R2 en esta cuenta; por decisión del usuario, el despliegue remoto se
  difiere hasta producción. Para cerrar la fase se requiere probar una foto
  sintética desplegada, verificar URL firmada y reintento idempotente.
- No se ha migrado ninguna foto antigua. La Fase 8 permanece bloqueada hasta
  aprobar esa prueba.

### Protección de logs

- Capacitor Android puede registrar argumentos de llamadas nativas en modo de
  depuración. Para impedir que una llamada de autenticación deje credenciales
  en `logcat`, se fijó `android.loggingBehavior: "none"` en
  `capacitor.config.json`; el APK sincronizado y reinstalado abrió correctamente
  el portal. El costo es que también se desactivan los demás logs de Capacitor.
- Se limpió el buffer anterior antes de la instalación. No se repitió un login
  nativo como prueba; la comprobación de arranque no detectó argumentos de
  métodos registrados. La contraseña de prueba anterior debe rotarse por
  precaución, sin compartir la nueva.
