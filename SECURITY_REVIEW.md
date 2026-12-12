# Revisión de seguridad

## Alcance

Esta revisión se basa en el código presente. No incluye una auditoría de infraestructura real, configuración de cuentas, copias de seguridad, logs ni cumplimiento legal.

## Hallazgos positivos

### Autenticación

- Firebase Authentication usa correo/contraseña.
- El portal escucha `onAuthStateChanged`.
- El cliente valida que el usuario actual coincide con `ownerUid`.

### Firestore

- reglas limitan datos por `ownerUid`;
- actualización impide cambiar el propietario;
- perfiles solo permiten campos definidos;
- el usuario solo puede leer su perfil.

### Supabase Storage

- bucket privado;
- límite de 5 MB;
- tipos MIME permitidos;
- RLS por `sub`, `iss` y `aud`;
- validación de ruta `${uid}/${patientId}/filename`;
- URLs firmadas de una hora;
- clave publicable, no `service_role`.

### Frontend

- las variables `VITE_*` no contienen claves privadas;
- el código escapa valores al generar HTML;
- el PDF usa una validación básica de encabezado;
- el script administrativo usa credenciales externas.

## Riesgos actuales

### 1. Datos clínicos en el navegador

El portal mantiene todos los datos en memoria y los carga completos. No hay cifrado local ni protección ante un dispositivo compartido.

Recomendación:

- cifrado local antes de almacenar datos;
- bloqueo de sesión;
- borrado automático;
- advertencia de limpieza del navegador;
- protección de capturas/clipboard si se requiere.

### 2. Sin App Check

Las reglas protegen por usuario, pero no prueban que la solicitud provenga de la app oficial.

Recomendación:

- evaluar App Check con reCAPTCHA/Play Integrity;
- mantener reglas como protección principal;
- no usar App Check como único control.

### 3. Sin MFA

Las cuentas usan solo correo/contraseña.

Recomendación:

- habilitar MFA para cuentas profesionales;
- recuperación segura;
- bloqueo ante intentos repetidos;
- política de contraseñas.

### 4. Sin auditoría

No existe registro de quién cambió qué dato, cuándo ni desde qué dispositivo.

Recomendación:

- audit log append-only;
- usuario, operación, entidad, timestamp y resultado;
- no registrar datos clínicos completos;
- retención definida.

### 5. Sin backups documentados

No hay configuración de backup/restore en el repositorio.

Recomendación:

- backup de Firestore;
- backup de Supabase/R2;
- prueba de restauración;
- retención y cifrado;
- procedimiento de recuperación.

### 6. Operaciones de fotos no atomicas

El flujo sube una foto y luego guarda su ruta. Si el registro falla, limpia el archivo. Si el borrado falla, queda huérfano. El borrado elimina la referencia antes de borrar el archivo.

Recomendación:

- operación de archivo idempotente;
- metadata de estado;
- cola de limpieza;
- reconciliación de huérfanos;
- no borrar referencias antes de confirmar.

### 7. Sin control de versiones

El modelo no tiene `revision`, `version`, `deviceId` ni `operationId`.

Recomendación:

- versionado por documento;
- ACK;
- conflictos explícitos.

### 8. RLS Supabase dependiente de un proyecto hardcodeado

`patient-images.sql` contiene `espacio-nutricionista` en issuer/audience. Si se cambia el proyecto Firebase, se debe cambiar SQL.

Recomendación:

- parametrizar la configuración;
- probar RLS con usuarios reales;
- no copiar políticas sin revisar.

### 9. Exposición de configuración

Las variables `VITE_*` quedan visibles en el bundle. Esto es esperado para Firebase/Supabase publicable, pero no para secretos.

Recomendación:

- nunca colocar `service_role`, service account ni claves privadas;
- revisar CORS de n8n;
- evitar usar URL n8n como secreto.

### 10. n8n

El navegador envía datos clínicos mínimamente necesarios al webhook. El workflow real no está incluido.

Recomendación:

- autenticar el webhook;
- limitar CORS;
- no enviar notas clínicas;
- definir retención;
- registrar entrega sin guardar PDF innecesariamente.

### 11. Seguridad de la PWA/offline

Una PWA con datos locales amplifica riesgos.

Recomendación:

- cifrado local;
- protección de Service Worker;
- evitar cachear respuestas de datos clínicos;
- invalidar cache al cerrar sesión;
- limpiar datos locales al cambiar de cuenta.

### 12. Compartición y multiusuario

Las reglas solo permiten propietario. No hay colaboración ni roles.

Recomendación:

- definir modelo de tenancy;
- evitar permisos amplios;
- separar profesionales, pacientes y administradores;
- revisar el acceso de soporte.

## Seguridad recomendada para el offline

1. Mantener Firebase Auth.
2. Cifrar IndexedDB o usar almacenamiento protegido por plataforma.
3. Nunca guardar la clave de cifrado en el mismo store.
4. Bloquear sesión tras inactividad.
5. Limpiar datos locales al cerrar sesión si se requiere.
6. Guardar cola cifrada.
7. No cachear URLs firmadas permanentes.
8. Borrar archivos locales después de confirmar.
9. Proteger backups locales.

## Seguridad recomendada para R2

1. Bucket privado.
2. Worker verifica token Firebase.
3. Worker valida owner/patient.
4. URL temporal de lectura.
5. Presigned upload con límites.
6. No exponer claves R2.
7. CORS restringido.
8. Auditoría de subida/lectura.
9. Retención y borrado.

## Datos clínicos y cumplimiento

El repositorio no contiene una política de privacidad, consentimiento, residencia, retención, base legal ni requisitos por país.

No se puede afirmar que Firebase, Supabase o Cloudflare son adecuados para datos clínicos solo por tener un plan gratuito. Debe revisarse:

- región y residencia;
- términos de procesamiento;
- acuerdos de tratamiento;
- certificaciones;
- backups;
- borrado;
- acceso de personal;
- incidentes;
- consentimiento;
- leyes de Venezuela y países de expansión.

## Prioridades

1. Habilitar MFA y App Check.
2. Definir backups y restauración.
3. Diseñar auditoría.
4. Cifrar datos locales.
5. Corregir atomicidad de fotos.
6. Añadir versionado/conflictos.
7. Revisar RLS y regiones.
8. Definir retención y consentimiento.

## Información pendiente

- configuración real de Firebase;
- configuración real de Supabase;
- región de datos;
- política de backups;
- política de retención;
- uso de MFA/App Check;
- workflow n8n;
- requisitos legales por país;
- logs y monitoreo;
- acceso de soporte.
