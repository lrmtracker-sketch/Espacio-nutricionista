# Funcionalidad existente

Este inventario distingue lo implementado en el código de lo que solo aparece en nombres de archivos.

## Acceso y cuentas

- Inicio de sesión con correo y contraseña: `src/firebase/authService.js`, `portal.html`.
- Estado de sesión reactivo: `onAuthStateChanged` en `portal.html`.
- Cierre de sesión: `authService.js`, botón `logoutButton`.
- Creación/actualización de perfil: `ensureUserProfile()` en `portalDataService.js`.
- Mensajes de error de autenticación: `getAuthErrorMessage()`.
- Configuración incompleta: aviso de acceso no disponible.

No hay registro público, recuperación de contraseña, MFA, roles de usuario ni invitaciones.

## Dashboard

Implementado en `dashboard()` de `portal.html`:

- conteo de pacientes;
- conteo de citas pendientes;
- conteo de planes;
- conteo de recetas y actividades;
- accesos rápidos;
- calendario mensual;
- citas del día seleccionado;
- próximas citas.

El dashboard se calcula desde el objeto `data` en memoria.

## Pacientes

Implementado en `patientsPage()` y `patientDetailPage()`:

- alta de paciente;
- búsqueda por nombre/correo;
- listado;
- ficha clínica;
- navegación a detalle;
- eliminación de paciente;
- eliminación en cascada de planes y citas relacionadas;
- borrado de fotografías asociadas, con advertencias si falla el borrado de archivos.

Campos implementados: nombre, nacimiento, correo, horario, condiciones, antecedentes familiares, cirugías, nacimientos de hijos, modo de comer, alimentos que no gustan y alergias.

## Citas y seguimiento

Implementado en `followupsPage()` y `showFollowupDetails()`:

- alta de cita;
- opción de crear paciente y primera cita en una operación;
- motivo, fecha, estado y notas;
- cambios al plan;
- listado y calendario;
- actualización de estado;
- eliminación;
- detalle en dialog;
- vínculo hacia ficha del paciente.

Estados: `Pendiente`, `Realizada`, `Reprogramar`.

## Historial clínico y evolución

En `patientDetailPage()` y el dialog de cita:

- notas de seguimiento;
- cambios/adiciones al plan;
- peso, cintura, cadera y grasa corporal;
- resumen de evolución morfológica;
- citas ordenadas por fecha;
- planes asociados por paciente y fecha.

No hay gráficos, tendencias calculadas ni comparación histórica avanzada.

## Fotografías de progreso

Implementado en `patientPhotoService.js` y `portal.html`:

- selección múltiple de hasta 5 imágenes;
- validación de MIME y tamaño máximo de 5 MB;
- subida a bucket privado Supabase;
- rutas privadas por propietario/paciente;
- URLs firmadas de una hora;
- galería por cita;
- nota/caption;
- eliminación de referencia y objeto;
- compatibilidad con `patients/{id}.photoPath` legacy.

No hay compresión, miniaturas, hashing, deduplicación, almacenamiento local temporal ni reintentos.

## Planes nutricionales

Implementado en `planEditor()` y el formulario `data-form="plan"`:

- crear plan por paciente y fecha;
- seleccionar recetas y actividades de bibliotecas;
- quitar elementos sin eliminar de las bibliotecas;
- modificar plan;
- eliminar plan;
- mostrar planes de la ficha;
- asociar planes a citas por fecha.

Las recetas y actividades se guardan como IDs dentro del plan.

## Bibliotecas

- Crear/listar/eliminar recetas.
- Crear/listar/eliminar actividades.
- Completar ejemplos ficticios.
- Al eliminar una receta/actividad, quitar su ID de los planes afectados.

El servicio `addDemoLibraryExamples()` usa nombres normalizados para evitar duplicados por nombre.

## Datos ficticios

`demoData.js` contiene:

- 21 pacientes;
- 21 citas;
- 8 recetas;
- 6 actividades.

`seedDemoWorkspace()` usa una transacción para marcar `demoSeeded` y cargar el conjunto. Solo se permite en un workspace vacío. `addDemoLibraryExamples()` agrega ejemplos faltantes.

## PDF

`patientPdfService.js`:

- genera HTML temporal;
- usa `html2pdf.js`;
- crea un `File` PDF;
- descarga el PDF;
- valida que haya contenido;
- normaliza el nombre de archivo.

Los PDF contienen planes guardados, nombre del paciente y contenido de recetas/actividades/notas.

## Envío por n8n

`n8nFormService.js`:

- envía nombre/correo del paciente;
- envía aliases `cliente_nombre` y `cliente_email`;
- envía PDF;
- valida el encabezado `%PDF-`;
- informa errores de CORS/red/HTTP.

El workflow n8n real no está incluido.

## Autenticación y datos

- Perfil por usuario en Firestore.
- Datos separados por `ownerUid`.
- Carga completa de todas las colecciones al iniciar sesión.
- Escritura por lote.
- Seeds transaccionales.
- Timestamps de servidor.

No hay realtime, cache offline, control de cambios ni sincronización.

## Demo odontológica

`odonto.html` / `odonto.js` implementa una demo separada:

- pacientes ficticios;
- agenda;
- historial clínico;
- odontograma;
- interacción visual;
- datos en memoria.

No está conectada a Firebase/Supabase y no representa una funcionalidad del portal nutricionista.

## Funcionalidades no implementadas

- PWA o Service Worker.
- IndexedDB/SQLite.
- almacenamiento local de archivos;
- cola offline;
- sincronización;
- detección de conflictos;
- backup local;
- cifrado local;
- App Check;
- MFA;
- auditoría;
- exportación/importación;
- uso multiusuario por profesional;
- API propia;
- funciones backend;
- aplicación Android nativa;
- aplicación Windows empaquetada.
