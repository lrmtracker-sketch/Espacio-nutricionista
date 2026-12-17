\# PHASES.md — Plan de implementación aprobado



No hay datos reales que preservar. No está en producción. IndexedDB y SQLite se pueden resetear.



\## Fase 1 — Modelo y persistencia



Archivos: portalDataService.js, firestoreSyncAdapter.js, indexedDbPortalData.js, sqlitePortalData.js, firestore.rules, portal.html (solo measurements), demoData.js. Ajustar outbox/sync para transición atómica. Mantener plans/morphology hasta verificar lo nuevo; retirarlos al final de la fase.



Pasos:

1\. portalDataService.js: tipos planTemplates y planAssignments en el mapa y en loadPortalData; measurements en citas de loadPortalData; savePlanTemplate, setPlanTemplateStatus, transitionPlanAssignment con las firmas de CONTRACT.md; quitar plans de loadPortalData. No tocar portal.html, adaptadores, demoData.js, reglas ni morphology.

2\. Adaptadores IndexedDB y SQLite: añadir planTemplates, planAssignments y measurements. Subir DATABASE\_VERSION a 2. En IndexedDB borrar/recrear stores en upgradeneeded; en SQLite resetear bases explícitamente.

3\. firestoreSyncAdapter.js: añadir los tipos nuevos y la transición atómica de asignación como una sola operación de outbox.

4\. firestore.rules: reglas de propiedad para planTemplates y planAssignments; deny delete en plantillas; deny total en planShares desde cliente. Mantener reglas actuales de patients, appointments, recipes, exercises. Incluir reglas para la colección de control de asignaciones.

5\. portal.html (solo measurements): cambiar el modal showFollowupDetails a los nueve campos, leer de followup.measurements, guardar measurements y no escribir más morphology. Adaptar morphologyEntries, morphologyMeasuresMarkup, hasMorphologyProgress y sus consumidores en la ficha. Actualizar demoData.js y fixtures con el modelo nuevo.

6\. Round-trip en Firestore Emulator, IndexedDB y SQLite: crear/cargar plantilla, asignación, cita con nueve medidas; probar transición atómica y Rules entre dos propietarios. Usar indexedDbPortalData.test.js, sqlitePortalData.test.js y firestoreRules.test.js.

7\. Al final: resetear DB locales y retirar plans y morphology de la persistencia.



Prueba de salida: round-trip OK en los tres adaptadores; rules OK entre dos propietarios.



\## Fase 2 — Biblioteca de planes



Archivos: portal.html (menú, mapa draw(), vistas y handlers). Añadir CRUD, duplicar, archivar/reactivar y selección por tipo. Añadir validación de referencias al borrar receta/actividad.



Prueba de salida: crear y editar incrementa versión; duplicar da ID/version nuevos; archivar excluye de nuevas asignaciones; no se borra plantilla; referencia usada impide borrar receta/actividad.



No recomendable en paralelo con fase 3 (comparten portal.html y contratos de plantilla).



\## Fase 3 — Asignación desde la ficha



Archivos: portal.html (patientDetailPage() y handlers), portalDataService.js, createPortalRepository.js, createLocalFirstPortalData.js, indexedDbPortalData.js, sqlitePortalData.js, firestoreSyncAdapter.js, firestore.rules, CONTRACT.md.

Acciones: asignar desde plantilla activa, personalizar una asignación directa (copia independiente con sourceTemplateId), actualizar a la última versión (solo directa) y terminar sin sucesora. El borrado de paciente usa una cascada local atómica y una única operación outbox; sincroniza el borrado de paciente, citas, asignaciones y controles en una transacción. Las shares quedan reservadas para el endpoint de servidor de fase 5, porque el cliente no tiene acceso a PlanShare.

Prueba de salida: una vigente por paciente/tipo; editar plantilla no cambia snapshot; actualizar crea sucesora ended/current; personalizar crea snapshot independiente con sourceTemplateId; terminar libera el slot; borrar paciente elimina sus relaciones sin huérfanos. Añadir round-trip de fin/cascada en IndexedDB, SQLite y Firestore Emulator.



Depende de 1 y 2. No paralelizar con 2.



\## Fase 4 — PDF y detalle de cita



Archivos: portal.html (`patientPlansForPdf()`, `showFollowupDetails()`), patientPdfService.js y pruebas de resolución.

Prueba de salida: PDF incluye asignaciones `current` de ambos tipos y resuelve recetas/actividades referenciadas; el detalle de cita filtra por effectiveFrom/effectiveTo inclusivos, priorizando la asignación sucesora en el día de transición. Ambos flujos muestran “elemento no disponible” para referencias inexistentes y no dependen de `plans`.



Puede ir en paralelo con 4.5 tras estabilizar el contrato, separando funciones/archivos.



\## Fase 4.5 — Citas y timeline



Archivos: portal.html (quitar nav y followupsPage; rehacer dashboard()/calendarView(), ficha timeline, creación y edición contextual de cita). Actualizar demoData.js.



Cambios de producto:

\- Eliminar Seguimiento del menú. Menú queda: Resumen / Pacientes / Planes / Recetas / Ejercicios / Conflictos.

\- Citas próximas → widget en Resumen (hoy y esta semana). Un clic abre la cita en el contexto de la ficha y su timeline.

\- Historial de citas → timeline de la ficha del paciente: citas, notas, medidas, planes asignados/terminados, fotos. Ordenado de más reciente a más antiguo.

\- Completar cita es una acción de la cita misma (desde widget o timeline), no de un módulo.

\- Formulario de creación de cita completo en un paso: fecha y tipo siempre; si la fecha es futura, crea solo fecha/tipo; si es hoy o pasada, muestra notas, medidas y fotos en el mismo envío.

\- Formulario de creación de cita permite crear paciente nuevo en el mismo paso: selector "Paciente existente" (buscador) o "Paciente nuevo". Si es nuevo, pide solo nombre (obligatorio), teléfono (obligatorio), fecha y hora (obligatorio), tipo de cita (obligatorio). Email, fecha de nacimiento, notas clínicas y medidas son opcionales y se completan después. Al guardar, se crea el paciente y la cita vinculada en un solo paso. En la ficha del paciente nuevo, indicador "Ficha incompleta" hasta completar datos. Relajar el modelo de Patient para que los campos no mínimos sean opcionales. El botón "Registrar cita" está disponible desde el widget de citas próximas en Resumen y desde la ficha del paciente. Desde Resumen permite crear paciente nuevo o elegir existente; desde la ficha el paciente ya está preseleccionado. Esto reemplaza la capacidad de "paciente + primera cita" que hoy vive en Seguimiento.

\- Modal/editor contextual: quitar nombre y fecha redundantes; conservar notas, medidas, fotos y estado.

\- Reutilizar: captura/subida de fotos y validador numérico. Reescribir el formulario de alta (el actual vive en followupsPage() y no contiene medidas ni fotos; showFollowupDetails() edita una cita ya creada, no sirve como alta).



Prueba de salida: hoy/semana visibles en Resumen; cita creada en un envío con medidas/fotos si es hoy/pasada; cita futura solo fecha/tipo; paciente nuevo creado con nombre + teléfono + cita en un paso; modal sin identidad/fecha redundante.



Puede avanzar con 4 por límites separados; integración final conjunta en portal.html.



\## Fase 5 — Dashboard público /share/\[token]



Archivos: nueva vista share.html o equivalente, rewrite de Cloudflare Pages, endpoint de servidor, PlanShare server-side y UI para emitir/revocar. Actualizar vite.config.js y la configuración de Cloudflare Pages.



Prueba de salida: vista solo lectura: vigentes e históricos por tipo y gráficos de medidas; no citas. Probar token válido, expirado, revocado, paciente inexistente y datos de otro paciente.



Puede desarrollarse con 4 una vez cerrada la interfaz de asignación de fase 3.

\## Fase 7 — Rutas del portal

Archivos: `portal.html`, `src/router/portalRouter.js`, `public/_redirects`.

El portal profesional usa rutas History API para resumen, pacientes, ficha,
planes, recetas, ejercicios y conflictos. Las rutas válidas se sirven desde
`portal.html`; el fallback automático de Pages a `index.html` carga el portal
conservando la URL para que el SPA resuelva rutas desconocidas. No se genera
`404.html` en la raíz ni se añade un rewrite global en `_redirects`.



\## Riesgos y mitigación



\- Fase 1: transición local se sincroniza parcialmente o viola "una vigente por tipo" → una sola operación outbox y transacción atómica en cada adaptador y Firestore.

\- Fase 2: borrar receta/actividad deja IDs irresolubles → validar referencias en código, bloquear hard-delete y ofrecer archivar; conservar el registro para renderizar asignaciones anteriores.

\- Fase 3: dos asignaciones current por concurrencia o copia que recibe cambios del origen → transacción con expectedCurrentId; snapshot completo y sourceTemplateId; no ofrecer actualización del origen para copias.

\- Fase 4–4.5: PDF, widget y timeline muestran planes/citas duplicados o incorrectos por fecha → una sola colección de citas y pruebas con vigencias antes/después de una transición.

\- Fase 5: token revocado/expirado o paciente inexistente; posible enumeración de pacientes → responder 404 genérico sin datos; validar hash, revocación, expiración y existencia en servidor antes de devolver una proyección mínima. No permitir lectura pública general de Firestore.

