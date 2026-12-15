\# CONTRACT.md — Contrato de datos (fase 1)



Tipos: PlanType = "nutrition" | "training"; Timestamp = Firestore Timestamp; fechas de vigencia = ISO YYYY-MM-DD.



\## PlanSnapshot



NutritionPlanSnapshot = {

&#x20; type: "nutrition",

&#x20; name: string,

&#x20; description?: string,

&#x20; recommendations?: string,

&#x20; meals: Array<{

&#x20;   id: string,

&#x20;   name: string,

&#x20;   order: integer,

&#x20;   time?: string,

&#x20;   recipeIds: string\[],

&#x20;   notes?: string

&#x20; }>

}



TrainingPlanSnapshot = {

&#x20; type: "training",

&#x20; name: string,

&#x20; description?: string,

&#x20; recommendations?: string,

&#x20; activities: Array<{

&#x20;   activityId: string,

&#x20;   order: integer,

&#x20;   schedule?: string,

&#x20;   notes?: string

&#x20; }>

}



Los IDs son referencias a `recipes` y `exercises`; no se copian esos registros. El snapshot incluye nombre y estructura, no depende de la plantilla original. Si una receta/actividad archivada aún existe, se puede resolver; no se debe hard-delete mientras haya referencias.



\## PlanTemplate



| Campo | Tipo | Opcional |

|---|---|---|

| id, ownerUid | string | No |

| type | PlanType | No |

| version | integer, inicial 1 | No |

| status | "active" \\| "archived" | No |

| snapshot | PlanSnapshot del mismo type | No |

| createdAt, updatedAt | Timestamp | No |

| archivedAt | Timestamp \\| null | Sí |



Invariantes y operaciones:

\- Editar contenido, nombre o recomendaciones actualiza snapshot, incrementa version en 1 y cambia updatedAt; no actualiza asignaciones existentes.

\- Archivar/reactivar solo cambia status, archivedAt y updatedAt; no cambia la versión del contenido.

\- Duplicar crea otro id, versión 1, activo y con snapshot copiado.

\- No se permite borrar una plantilla; asignada o no, se archiva.

\- No se permite cambiar id, ownerUid ni type después de crearla.



\## PlanAssignment



| Campo | Tipo | Opcional |

|---|---|---|

| id, ownerUid, patientId | string | No |

| type | PlanType | No |

| templateId | string | Sí |

| sourceTemplateId | string | Sí |

| templateVersion | integer | No |

| planSnapshot | PlanSnapshot del mismo type | No |

| status | "current" \\| "ended" | No |

| assignedAt | Timestamp | No |

| effectiveFrom | YYYY-MM-DD | No |

| effectiveTo | YYYY-MM-DD | Sí |



Invariantes y operaciones:

\- Asignación directa: templateId presente, sourceTemplateId ausente. Personalizada: templateId ausente, sourceTemplateId presente; planSnapshot es la copia independiente y templateVersion registra la versión de origen.

\- type debe coincidir con planSnapshot.type; como máximo existe una asignación current por patientId + type.

\- current tiene effectiveTo vacío; al terminar pasa a ended y se fija effectiveTo.
- Para resolver una asignación en una fecha, effectiveFrom y effectiveTo son inclusivos. Si una transición deja ambas asignaciones vigentes en la fecha límite, prevalece la de effectiveFrom más reciente; en empate, la de assignedAt más reciente.

\- Asignar, actualizar a la última versión o personalizar crea una asignación sucesora y termina la anterior. Así se conserva el historial sin historial/rollback de versiones de plantilla.

\- Actualizar a última versión solo está permitido para asignaciones directas. Una personalizada no sigue cambios de origen.

\- No se edita una asignación ended. No se borra salvo como parte del borrado del paciente. Los snapshots no se modifican por editar una plantilla.



\## PlanShare



| Campo | Tipo | Opcional |

|---|---|---|

| id, ownerUid, patientId | string | No |

| tokenHash | string | No |

| createdAt | Timestamp | No |

| revokedAt | Timestamp \\| null | No |

| expiresAt | Timestamp \\| null | Sí |



\- Un link activo por paciente; generar otro revoca el anterior de forma atómica. expiresAt = null significa sin expiración.

\- El token en claro solo se devuelve al generarlo; no se persiste ni se registra. Revoke marca revokedAt; borrar paciente borra sus shares.

\- PlanShare apunta a paciente, no a una asignación.



\## measurements dentro de cita (followups / appointments)



measurements?: Record<string, number>; las medidas no registradas se omiten. weight y muscleMass en kg; bodyFat en porcentaje; waist, hip, chest, arm, thigh, calf en cm. Valores finitos y positivos, excepto bodyFat, que admite 0–100. El registro de medidas se fecha con followup.date. Las claves nuevas no requieren migración; sus unidades y etiquetas se añaden al mapa de presentación.



\## Funciones de persistencia (mismas firmas en Firestore, IndexedDB y SQLite)

Mecanismo de unicidad en Firestore: transitionPlanAssignment usa documentos de control por patientId + type que registran el currentAssignmentId. Son internos, loadPortalData los filtra. Las reglas de Firestore (paso 4 de la fase 1) deben permitir al propietario leer/escribir la colección de control.



loadPortalData(ownerUid: string): Promise<PortalData>

Carga pacientes, citas con measurements, recetas, ejercicios, plantillas y asignaciones; excluye PlanShare.



newRecordId(type: EntityType): string

Genera IDs para plantillas y asignaciones además de los tipos actuales.



commitPortalChanges(

&#x20; ownerUid: string,

&#x20; changes: {

&#x20;   create?: Array<{ type: EntityType, id: string, data: object }>,

&#x20;   update?: Array<{ type: EntityType, id: string, data: object }>,

&#x20;   remove?: Array<{ type: EntityType, id: string }>

&#x20; }

): Promise<void>

Mantiene las escrituras generales y actualizaciones de citas; rechaza borrados de plantillas y escrituras directas de asignaciones que eludan la transición atómica.



savePlanTemplate(ownerUid: string, template: PlanTemplate, expectedVersion?: number): Promise<PlanTemplate>

Crea en versión 1 o edita con control optimista e incremento de versión.



setPlanTemplateStatus(ownerUid: string, templateId: string, status: "active" | "archived"): Promise<void>

Archiva/reactiva sin borrar ni cambiar la versión del contenido.



transitionPlanAssignment(

&#x20; ownerUid: string,

&#x20; input: {

&#x20;   patientId: string,

&#x20;   type: PlanType,

&#x20;   effectiveFrom: string,

&#x20;   expectedCurrentId?: string | null,

&#x20;   next: PlanAssignment

&#x20; }

): Promise<PlanAssignment>

En una operación atómica termina la vigente y crea la sucesora con el snapshot nuevo; valida la unicidad por paciente y tipo.

endPlanAssignment(
  ownerUid: string,
  patientId: string,
  type: PlanType,
  expectedCurrentId: string,
  effectiveTo: string
): Promise<PlanAssignment>

Termina una asignación vigente sin crear sucesora y libera el control current del paciente/tipo. En IndexedDB y SQLite, actualizar la asignación, liberar el control y encolar una única operación `end` es una transacción local; en Firestore, actualizar asignación y control es una transacción.

deletePatientCascade(ownerUid: string, patientId: string, effectiveTo: string): Promise<{ assignmentIds: string[], followupIds: string[] }>

Borra en una sola transacción local al paciente, sus citas, asignaciones y controles, encolando una única operación `delete-cascade`; la sincronización remota elimina los mismos documentos en una transacción. Las asignaciones current se validan y se terminan antes de borrarse como parte de la cascada. El cliente no accede a PlanShare; cuando se implemente, el endpoint de servidor deberá incluir sus shares en el borrado.

transitionPlanAssignment debe ser una sola operación de outbox al trabajar offline, no un update y un create independientes. Las funciones comunes son para datos del profesional; PlanShare queda fuera de IndexedDB/SQLite.



Operaciones de servidor separadas (no van en adaptadores offline):



createPatientShare(ownerUid: string, patientId: string, expiresAt?: Timestamp): Promise<{ url: string, expiresAt?: Timestamp }>

revokePatientShare(ownerUid: string, patientId: string): Promise<void>

getPatientShareStatus(ownerUid: string, patientId: string): Promise<{ active: boolean, expiresAt?: Timestamp }>



Generan/devuelven URL o estado, nunca el hash.



\## Reglas de Firestore



\- Añadir /planTemplates/{id} y /planAssignments/{id} con lectura/escritura restringidas al ownerUid autenticado; validar que paciente, plantilla y asignación referenciados pertenezcan al mismo propietario.

\- Denegar delete de plantillas; permitir archivar mediante update. Mantener inmutable ownerUid, id y type.

\- Mantener las reglas actuales de propiedad para /patients, /appointments, /recipes y /exercises.

\- Denegar toda lectura/escritura cliente en /planShares/{id}. El endpoint de /share/\[token] usa credenciales de servidor, hashea el token recibido y valida existencia, revocación, expiración y paciente antes de preparar la respuesta.

\- El endpoint no usa lectura pública directa de Firestore y solo devuelve asignaciones e historial de planes y muestras {date, measurements}. No devuelve citas, notas clínicas ni datos de otros pacientes.

\- La restricción de una asignación vigente por paciente/tipo y la rotación de share deben comprobarse en transacción/servidor; Rules por sí solas no garantizan unicidad.



\## Aclaraciones de producto (para que el código no asuma cosas incorrectas)



\- La app es solo del lado profesional (nutricionista + eventual asistente con el mismo nivel). No hay usuarios pacientes ni formulario público de agendamiento. El único punto de entrada de un paciente es el link del dashboard público.

\- ownerUid en todas las entidades es el del dueño del workspace (la nutricionista), no el de quien creó el registro. Si más adelante se agrega una asistente con su cuenta, los datos que ella cree deben seguir perteneciendo al workspace de la nutricionista. No implementar la asistente ahora; solo asegurar que el código no asuma que ownerUid es siempre "quien creó", y que las reglas se puedan extender a colaboradores más adelante.

\- Un paciente nuevo casi nunca está registrado cuando se agenda la primera cita. En la fase 4.5 el formulario de cita permitirá crear el paciente en el mismo paso con solo nombre + teléfono + fecha/hora + tipo. Esto implica que el modelo de Patient debe aceptar los campos no mínimos como opcionales. No implementar ahora, pero no escribir el código de la fase 1 de forma que impida relajar esos campos después.



\## Modelo antiguo que se elimina



\- plans: se elimina de loadPortalData en el paso 1 de la fase 1. No hay datos reales que preservar.

\- morphology: se mantiene hasta el paso 4 de la fase 1, luego se renombra a measurements. No hay datos reales que preservar.

\- IndexedDB DATABASE\_VERSION y SQLite DATABASE\_VERSION suben a 2. En IndexedDB, borrar/recrear stores en upgradeneeded; en SQLite, resetear las bases explícitamente antes de abrir la nueva versión.

