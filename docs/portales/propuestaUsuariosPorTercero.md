# Varios usuarios por tercero en los portales de clientes y proveedores

Análisis y propuesta. **No hay nada implementado ni migrado.** Fecha: 2026-12-12, rama `test`.
La base se consultó solo en lectura. Los fallos descritos salen de leer el código y el esquema; no se probaron contra producción.

## 1. Resumen

- Hoy hay **un acceso por tercero** (`UNIQUE (company_id, "thirdParty_id")`): un correo, una contraseña y una llave.
- La recomendación es conservar esa fila como la **cuenta del tercero** (vigencia, responsable interno, techo de permisos) y colgarle **usuarios** en tablas nuevas, con sesión por cookie.
- **Advertencia principal:** añadir usuarios no protege los datos por sí solo. Los portales llaman a endpoints internos sin autenticación, y el filtro por tercero lo pone el navegador. Los roles solo serán una barrera real cuando se cierre eso (etapa 4).

## 2. Cómo funciona hoy

### 2.1 Modelo

`"Ecosystem"."externalThirdPatiesAccess"` (migraciones 0026 y 0027, más cambios hechos a mano):

| Columna | Nota |
|---|---|
| `company_id`, `thirdParty_id` | Únicos en conjunto (hay dos índices únicos equivalentes) |
| `accesKey` uuid | La llave del acceso. No cambia nunca |
| `access_mail`, `access_password` | Único por `(lower(mail), hash)` |
| `responsable` | `NOT NULL`, usuario interno que firma las acciones del tercero. No está en las migraciones versionadas |
| `expires_at` | `timestamp` sin zona, por defecto `CURRENT_TIMESTAMP` |
| `enabled`, `config` | `config` lleva el mismo formato de permisos que un rol interno |

Datos reales: 6 accesos, todos de la compañía 7 (5 proveedores, 1 cliente), habilitados, con 6 correos distintos. Los 6 tienen **el mismo bloque `config.access`**, muy permisivo (todos los módulos, `users.can_create/can_delete`, `overAll`).

### 2.2 Flujo

1. `POST /externalAccess/logIn {mail, pass}` devuelve `{company_key, user_key}`, donde `user_key` **es** `accesKey`.
2. El portal navega a `/SGA_management/{company_key}/{user_key}/`.
3. `context.jsx` llama a `getCompanyInfo` y `getUserInfo` con ese par. `getUserInfo` devuelve el tercero como seudousuario: **`user_id` = id del tercero**, `user_roll = 'thirdParty'`.
4. No hay cookie ni sesión. `logOut` responde "OK" y no revoca nada.

Consecuencia: **la URL es la credencial**. Quien tenga el enlace entra sin contraseña, y cambiar la contraseña no lo invalida.

### 2.3 Dónde se valida la llave

La misma consulta está repetida en varios sitios:

| Archivo (en `api/`) | Uso |
|---|---|
| `services/externalThirdPartyAccesService.js` | login, compañía, usuario, documentos parametrizados |
| `services/processInstanceService.js` | crear y avanzar procesos |
| `services/processEvidenceService.js` | evidencias |
| `services/parameterDocumentService.js` | registro de documentos parametrizados |
| `controllers/externalThirdPartyAccesController.js` | delegación e informe OTP (vía `getUserInfo`) |

### 2.4 Problemas encontrados

**Afectan directamente a este cambio**

1. **Los datos no están acotados por tercero en el servidor.** Los portales son clones de Facturación y llaman a más de un centenar de rutas como `/getThirdParties`, `/getDocuments`, `/process/getProcessInstances` o `/getUsers`, que no tienen middleware de sesión y confían en el `company_id` del body. Los informes envían `thirdParty_id: userInfo.user_id` desde el navegador (`reports/ProcessesReport.jsx:73`). Un tercero podría pedir datos de otro.
2. Las rutas `/signUp` y `/deleteUser` tampoco exigen sesión, y algunas de actualización de terceros aceptan CORS `*` (`api/server.js`). Esto afecta a todo SGA, no solo a los portales.
3. **`POST /externalAccess/create` no funciona.** No envía `responsable` (`NOT NULL`), así que el `INSERT` falla. Si se arreglara solo eso, el acceso nacería vencido por el valor por defecto de `expires_at`. Los accesos se crean con `scripts/create-external-access.js`; no hay pantalla.
4. En ese mismo endpoint, el middleware valida la compañía de la cabecera `X-SGA-Company-Id`, pero el servicio guarda el `company_id` del body. Al reparar el punto 3 quedaría abierto crear accesos en otra compañía.
5. Las contraseñas usan SHA-256 sin sal, truncado a 96 bits (`encrypt` en `app.js`). No hay límite de intentos ni bloqueo. "Contraseña olvidada" no hace nada.
6. No se valida que el tipo de tercero corresponda al portal: un cliente puede entrar al de proveedores.
7. Ambos portales tienen `urlSer = 'https://api.sga360.co'` fijo en `App.jsx`: **desarrollar en local pega contra producción**.

**Ajeno a este cambio, pero urgente**

8. `api/app.js` (función `sendMailF`) tiene la contraseña SMTP escrita en el código y versionada. Conviene rotarla y pasarla a variables de entorno. La etapa 2 necesita correo.

## 3. Propuesta

### 3.1 Idea

```
tercero ── 1:1 ── acceso (fila actual: vigencia, responsable, techo de permisos)
                     │
                     └── 1:N ── membresía (rol, estado) ── N:1 ── usuario externo (correo, contraseña)
```

Se separa **identidad** de **membresía**. Una persona (por ejemplo, un contador) que atiende a varios terceros usa un solo correo y contraseña, y elige con cuál trabajar. La alternativa, un usuario por tercero, es más simple pero obliga a repetir correos con contraseñas distintas, que es el enredo que hoy permite el índice `(correo, hash)`.

### 3.2 Modelo de datos (solo aditivo)

Migración `db/migrations/0045_create_external_portal_users.sql`, con su `.rollback.sql`. Fechas en `timestamptz`.

| Objeto nuevo en `"Ecosystem"` | Columnas principales |
|---|---|
| `external_users` | `id`, `email` (único por `lower`), `full_name`, `password_hash` (nulo hasta activar), `password_algo`, `status` (`invited`/`active`/`disabled`), `failed_attempts`, `locked_until`, `last_login_at` |
| `external_access_members` | `id`, `access_id` → acceso, `external_user_id`, `role`, `status`, `created_by_user_id` o `created_by_member_id`; único `(access_id, external_user_id)` |
| `external_sessions` | `session_token_hash`, `external_user_id`, `member_id` activo, vencimientos por inactividad y absoluto, `revoked_at`, hash de IP y agente |
| `external_user_tokens` | `external_user_id`, `purpose` (`invite`/`reset`), `token_hash`, `expires_at`, `used_at` |
| `external_audit_events` | `company_id`, `access_id`, `member_id`, `action`, `entity`, `entity_id` |
| columna en el acceso | `legacy_key_enabled boolean NOT NULL DEFAULT true` |

No se reutiliza `"Ecosystem".user_sessions` porque su `user_id` obliga a un usuario interno.

### 3.3 Autenticación y sesión

- Se reutiliza `SessionService` (`services/sessionServiceCore.js`) con un repositorio nuevo: token aleatorio, hash con pepper, expiración por inactividad y absoluta, revocación.
- Cookie propia **`__Host-sga_ext_session`**, `HttpOnly`, `Secure`, `SameSite=Lax`. Debe llamarse distinto a la interna: ambas viven en `api.sga360.co` y se pisarían en un mismo navegador.
- Contraseñas con `scrypt` y sal (`node:crypto`, sin dependencias nuevas).
- Límite de intentos en `logIn` y `forgot`, y bloqueo temporal. Mensajes que no revelen si el correo existe.
- `logIn` recibe además `portal: 'clients' | 'suppliers'` y comprueba el tipo de tercero (`client`, `supplier` o `both`).
- Los portales deben servirse desde `*.sga360.co`. En `onrender.com` la cookie sería de terceros y Safari la bloquearía.
- En cada petición se comprueba: sesión, usuario activo, membresía activa, acceso habilitado y vigente. Desactivar tiene efecto inmediato.

Un único resolvedor, `services/externalPrincipalService.js`, reemplaza las consultas repetidas de 2.3 y devuelve `{companyId, thirdPartyId, accessId, responsable, memberId, role}`. Primero mira la cookie; si no hay y `legacy_key_enabled`, acepta la llave antigua.

El contrato del frontend se mantiene: `user_id` sigue siendo el id del tercero (de eso dependen informes y formularios) y se **añaden** `external_user_id`, `member_role` y `person_name`. En la URL, el segundo segmento pasa a ser un identificador no secreto (`m{memberId}`).

### 3.4 Roles

| Rol | Puede |
|---|---|
| `admin` | Todo lo del tercero, más administrar sus usuarios |
| `operator` | Crear procesos, evidencias, documentos y delegaciones |
| `viewer` | Consultar informes y documentos |

El `config` del acceso es el **techo** que fija la compañía; el rol solo recorta. Antes de usarlo como techo hay que definir un `config` propio de portal, porque el actual concede todo. No propongo permisos finos por usuario todavía.

Las acciones seguirán quedando a nombre del `responsable` interno en procesos y documentos; quién fue la persona externa queda en `external_audit_events`.

### 3.5 Administración de usuarios

| Quién | Dónde | Qué puede |
|---|---|---|
| Usuario interno con permiso de editar terceros | Facturación → detalle del tercero → "Acceso al portal" | Activar el portal (responsable, vigencia), invitar al primer admin, desactivar, restablecer, cerrar sesiones |
| `admin` del tercero | Portal → "Usuarios" | Invitar, desactivar y cambiar rol **solo en su tercero**. No puede quedar sin ningún admin |
| Cada usuario | Portal | Cambiar y recuperar su contraseña, cerrar sesión |

Invitación y restablecimiento van por correo con un enlace de un solo uso: nadie ve la contraseña de otro. Los permisos del usuario interno se validan en el servidor y la compañía sale de la sesión, nunca del body.

En las pantallas nuevas: etiquetas visibles, errores junto al campo, estado de carga, confirmación antes de desactivar y uso desde móvil.

## 4. Compatibilidad con los accesos entregados

1. La migración no toca datos existentes. Sin miembros, todo funciona como hoy.
2. **Backfill** (6 usuarios y 6 membresías `admin`, solo inserciones en tablas nuevas). Escribe en producción, así que se ejecuta únicamente con tu autorización y respaldo.
3. El hash actual se copia con `password_algo = 'sha256_96'` y se convierte a `scrypt` en el siguiente login correcto. Nadie tiene que cambiar su contraseña.
4. Si un acceso ya tiene miembros, sus credenciales antiguas **dejan de aceptarse**. Si no, desactivar a alguien no tendría efecto.
5. El enlace antiguo con `accesKey` sigue funcionando mientras `legacy_key_enabled`. Ojo: **desactivar un usuario no invalida un enlace que ya conozca**. Por eso se apaga al invitar al segundo usuario de ese tercero.
6. `accesKey`, `access_mail` y `access_password` no se borran ni se renombran.

## 5. Plan por etapas

| Etapa | Contenido | Archivos principales |
|---|---|---|
| 0. Arreglos previos | URL de API por entorno; reparar `create` (compañía desde la sesión, `responsable`, `expires_at`); SMTP a variables de entorno; confirmar dominios | `*Portal/src/App.jsx`, `externalThirdPartyAccesService.js`, `externalThirdPartyAccesController.js`, `app.js` |
| 1. Esquema | Migración 0045 y rollback | `db/migrations/` |
| 2. Backend | Repositorios, login, sesión, invitación, restablecimiento, administración, resolvedor único, límite de intentos, pruebas | `repositories/external*.js`, `services/externalPrincipalService.js`, `externalAuthService.js`, los cinco de 2.3, `routes/index.routes.js`, `test/services/` |
| 3. Interfaz | Login, recuperar y crear contraseña, usuarios del portal; sección en Facturación | En ambos portales: `context/context.jsx`, `modules/Login/*`, `App.jsx`, `UserApp.jsx`, `pages/PortalUsers.jsx`. En Facturación: `ThirdPartyDetail.jsx` |
| 4. Cerrar el acceso a datos | Endpoints `/externalAccess/*` que toman compañía y tercero de la sesión y aplican el rol; portales sin llamadas internas; retirar rutas heredadas que no usan | `routes/index.routes.js`, controladores externos, pantallas de ambos portales |
| 5. Retiro de lo antiguo | Apagar `legacy_key_enabled` en todos y quitar la ruta por llave | resolvedor y portales |

La etapa 4 es la más grande: empieza con un inventario de qué pantallas debe tener cada portal. **Recomiendo no entregar usuarios a personas adicionales antes de ella**, o hacerlo sabiendo que el rol solo oculta botones.

Los dos portales son código duplicado, así que la etapa 3 se aplica dos veces. Unificarlos sería otro trabajo.

Pruebas mínimas: un usuario de un tercero no lee datos de otro; desactivado pierde acceso de inmediato; invitación usada o vencida se rechaza; login antiguo y nuevo conviven; vencimiento del acceso alrededor de medianoche en la zona de la compañía.

## 6. Decisiones que necesito

| # | Pregunta | Recomendación |
|---|---|---|
| 1 | ¿La etapa 4 entra en este proyecto? | Sí, y antes de dar usuarios adicionales |
| 2 | ¿El admin del tercero puede invitar usuarios? | Sí, además del usuario interno |
| 3 | ¿Un mismo correo puede servir para varios terceros? | Sí (identidad + membresía) |
| 4 | ¿Bastan `admin`, `operator`, `viewer`? | Sí para empezar |
| 5 | ¿Cuándo muere el enlace antiguo? | Al haber un segundo usuario en el tercero; para el resto, una fecha que definas |
| 6 | ¿Qué pantallas debe tener cada portal? | Solo Inicio, Crear, Informes y Usuarios |
