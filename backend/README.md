# Forja Gym API

Backend de Forja Gym: **Node.js + Express 5 + MongoDB (Mongoose 9)**.

Incluye la infraestructura (servidor, conexión a MongoDB Atlas, seguridad base, despliegue en Render), los **modelos y reglas de negocio** de clientes, mensualidades y administradores, la **autenticación de administradores** (inicio de sesión con bcrypt y JWT), el **panel de gestión** (`/api/admin/*`, solo para administradores) y la **consulta pública de mensualidad** (`POST /api/public/consulta-mensualidad`, sin sesión). No existe ninguna forma pública de registrar administradores ni de ver o modificar clientes.

| Etapa | Contenido                                                | Estado                  |
| ----- | -------------------------------------------------------- | ----------------------- |
| 2     | Servidor, MongoDB, seguridad base, despliegue            | Hecha                   |
| 3     | Modelos, validaciones, estado de mensualidad, renovación | Hecha                   |
| 4     | Autenticación de administradores (JWT + bcrypt)          | Hecha                   |
| 5     | Panel: clientes, mensualidades, renovaciones y tarifas   | Hecha                   |
| 6     | Consulta pública (documento + 4 dígitos del teléfono)    | **Hecha (este código)** |

- Guía para crear el clúster de Atlas y el servicio de Render: [`docs/despliegue-backend.md`](../docs/despliegue-backend.md).
- Modelo de datos, reglas de negocio y decisiones de diseño: [`docs/modelo-de-datos.md`](../docs/modelo-de-datos.md).
- Autenticación (endpoints, JWT, sesión del navegador, primer administrador, verificación): [`docs/autenticacion.md`](../docs/autenticacion.md).
- Panel de gestión (API, reglas de renovación, concurrencia, seguridad): [`docs/panel-administrativo.md`](../docs/panel-administrativo.md).
- Consulta pública (contrato, privacidad, límite de consultas, verificación): [`docs/consulta-publica.md`](../docs/consulta-publica.md).

## Requisitos

- **Node.js 24** (el que declaran `engines`, la CI y Render). Mongoose 9 exige como mínimo 20.19.
- Una cuenta de MongoDB Atlas con un clúster gratuito. Sin ella el servidor **no arranca**, a propósito (ver [Comportamiento ante fallos](#comportamiento-ante-fallos)).

## Ejecutar en local

Desde la raíz del repositorio:

```powershell
cd backend
npm install
Copy-Item .env.example .env
```

Abre `backend/.env` y sustituye `MONGODB_URI` por tu cadena de conexión de Atlas (ver la guía de despliegue, parte 1) y `JWT_SECRET` por un secreto **aleatorio** que generas así:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

El servidor no arranca sin un `JWT_SECRET` válido. Después:

```powershell
npm run dev
```

El servidor queda en `http://127.0.0.1:3000`. Para comprobarlo (en PowerShell):

```powershell
Invoke-RestMethod http://127.0.0.1:3000/api/health
```

En Git Bash, macOS o Linux: `cp .env.example .env` y `curl http://127.0.0.1:3000/api/health`.

| Script                 | Qué hace                                                                                                                                                                                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run dev`          | Arranca con recarga automática al editar el código (`--watch`). No relee `.env`: reinicia a mano si lo cambias.                                                                                                                                              |
| `npm start`            | Arranca sin recarga. Es lo que ejecuta Render.                                                                                                                                                                                                               |
| `npm test`             | Pruebas unitarias y con réplicas en memoria (no necesitan MongoDB y **no descargan nada**). Las que necesitan un MongoDB real se omiten solas. Cada prueba tiene un límite de 2 minutos: una que se atasque falla, no cuelga la ejecución.                   |
| `npm run test:mongo`   | Las pruebas contra un **MongoDB real**: arranca uno efímero con `mongodb-memory-server-core` (la primera vez descarga el binario de MongoDB, unos 780 MB, a `~/.cache/mongodb-binaries`) o usa `MONGODB_URI_TEST` si está definida. Ver [Pruebas](#pruebas). |
| `npm run admin:create` | **Crea un administrador, a mano, desde una terminal interactiva.** Pide nombre, correo y contraseña (oculta). Solo necesita `MONGODB_URI`. Ver [Crear el primer administrador](../docs/autenticacion.md#crear-el-primer-administrador).                      |

El lint y el formato se ejecutan desde la **raíz** del repositorio (`npm run lint`, `npm run format:check`): el backend usa la misma configuración de ESLint y Prettier que el frontend.

## Variables de entorno

Se validan **al iniciar**. Si falta alguna o es inválida, el proceso termina con código 1 y un mensaje que lista _todos_ los problemas a la vez. Plantilla comentada: [`.env.example`](./.env.example).

| Variable                             | ¿Obligatoria? | Por defecto                        | Descripción                                                                                                                                                                                                               |
| ------------------------------------ | ------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                           | **Sí**        | —                                  | `development`, `production` o `test`. Es obligatoria a propósito: si faltara y se asumiera `development` en un despliegue, las respuestas de error incluirían la traza.                                                   |
| `MONGODB_URI`                        | **Sí**        | —                                  | Cadena de conexión de Atlas (`mongodb+srv://…`). Se rechaza si conserva los marcadores `<db_username>` / `<db_password>`.                                                                                                 |
| `FRONTEND_URL`                       | **Sí**        | —                                  | Origen(es) autorizados por CORS, separados por comas y sin barra final. Sin comodines. En producción exige `https://` (salvo `localhost`).                                                                                |
| `JWT_SECRET`                         | **Sí**        | —                                  | Secreto con el que se firman las sesiones. **≥ 43 caracteres aleatorios** (el servidor no arranca con uno corto, repetitivo o con el marcador de la plantilla). Distinto en cada entorno; nunca en Git ni en el frontend. |
| `PORT`                               | No            | `3000`                             | Puerto HTTP. Render lo inyecta solo (10000).                                                                                                                                                                              |
| `HOST`                               | No            | `0.0.0.0`                          | Dirección de escucha. Render exige `0.0.0.0`; en local se recomienda `127.0.0.1` para no exponer el servidor en tu red.                                                                                                   |
| `TRUST_PROXY`                        | No            | `1` en producción, `0` en el resto | Proxies de confianza delante de la app (ver [Límite de solicitudes y proxies](#límite-de-solicitudes-y-proxies)). No admite `true`.                                                                                       |
| `RATE_LIMIT_WINDOW_MS`               | No            | `900000` (15 min)                  | Ventana del límite general de solicitudes.                                                                                                                                                                                |
| `RATE_LIMIT_MAX`                     | No            | `300`                              | Solicitudes por IP y ventana.                                                                                                                                                                                             |
| `JWT_EXPIRES_IN`                     | No            | `2h`                               | Duración de la sesión: número y unidad (`s`, `m`, `h`, `d`), entre `1m` y `24h`. No hay renovación automática.                                                                                                            |
| `LOGIN_RATE_LIMIT_WINDOW_MS`         | No            | `900000` (15 min)                  | Ventana del límite de intentos de inicio de sesión.                                                                                                                                                                       |
| `LOGIN_RATE_LIMIT_MAX`               | No            | `10`                               | Intentos **fallidos** por IP y ventana (los correctos no cuentan). Se suma al límite general.                                                                                                                             |
| `PUBLIC_LOOKUP_RATE_LIMIT_WINDOW_MS` | No            | `900000` (15 min)                  | Ventana del límite de la consulta pública de mensualidad.                                                                                                                                                                 |
| `PUBLIC_LOOKUP_RATE_LIMIT_MAX`       | No            | `30`                               | Consultas por IP y ventana. Cuentan **todas** (encontradas o no). Se suma al límite general.                                                                                                                              |

`MONGODB_URI_TEST` es otra variable, solo para las [pruebas de integración](#pruebas-contra-un-mongodb-real): el servidor no la lee.

`backend/.env` solo se lee en local, y **las variables ya definidas en el entorno tienen prioridad** sobre las del archivo: en Render mandan las del panel. Está en `.gitignore`; `.env.example` sí se versiona y no contiene valores reales.

La configuración nunca imprime `MONGODB_URI` ni `JWT_SECRET`: se guardan como propiedades no enumerables para que `JSON.stringify(config)` o `console.log(config)` no las muestren, y los mensajes de error nombran la variable y el motivo pero **nunca repiten su valor**.

## API

### `GET /api/health`

Comprueba el servidor y, **por separado**, MongoDB.

```json
{
  "success": true,
  "message": "Forja Gym API funcionando",
  "server": "up",
  "database": "connected",
  "timestamp": "2026-11-24T15:04:05.000Z"
}
```

| Situación                      | HTTP  | `success` | `database`                                      |
| ------------------------------ | ----- | --------- | ----------------------------------------------- |
| MongoDB conectado              | `200` | `true`    | `connected`                                     |
| MongoDB caído o reconectándose | `503` | `false`   | `disconnected` · `connecting` · `disconnecting` |

- **No hace ninguna consulta a la base de datos**: lee el estado que el driver ya conoce. Se puede llamar a menudo sin gastar las 100 operaciones por segundo del clúster gratuito.
- **No cuenta para el límite de solicitudes**: Render lo consulta cada pocos segundos y un `429` lo daría por caído.
- No revela credenciales, cadena de conexión, entorno ni versiones.
- Con `503`, Render deja de enviar tráfico a la instancia tras 15 s de fallos seguidos y la reinicia tras 60 s.
- Admite `GET` y `HEAD`; cualquier otro método recibe `405` con la cabecera `Allow`.

### `POST /api/auth/login`

Inicia sesión de administrador. Cuerpo JSON con **solo** `email` y `password`.

```json
{
  "success": true,
  "message": "Inicio de sesión correcto.",
  "data": {
    "token": "eyJ…",
    "tokenType": "Bearer",
    "expiresIn": 7200,
    "expiresAt": "2026-11-25T11:00:00.000Z",
    "admin": {
      "id": "…",
      "nombre": "Ana Prueba",
      "email": "ana@ejemplo.com",
      "rol": "admin"
    }
  }
}
```

- Correo inexistente, contraseña incorrecta y cuenta desactivada devuelven **exactamente la misma** respuesta `401 INVALID_CREDENTIALS` (y tardan lo mismo: siempre hay una comparación bcrypt).
- Tiene su **propio límite por IP**: `LOGIN_RATE_LIMIT_MAX` intentos fallidos por ventana; después, `429`.
- Nunca devuelve `passwordHash`, la contraseña ni datos internos. Sin cookies; `Cache-Control: no-store`.

### `GET /api/auth/me`

Con `Authorization: Bearer <token>` devuelve la identidad pública del administrador (`{ id, nombre, email, rol }`). Valida firma, algoritmo (HS256), emisor, audiencia y caducidad, **consulta la base de datos** y exige que la cuenta siga **activa** y con rol `admin`: un administrador desactivado pierde el acceso en la siguiente petición. **El token solo se acepta en la cabecera**, nunca en la URL.

Detalle completo, códigos de error y ejemplos de prueba: [`docs/autenticacion.md`](../docs/autenticacion.md).

### `/api/admin/*` — el panel (etapa 5)

Clientes, mensualidades, tarifas y resumen, **todo detrás de una sesión de administrador**. Referencia completa, códigos de error y seguridad en [`docs/panel-administrativo.md`](../docs/panel-administrativo.md#api-apiadmin). Resumen:

| Ruta                                                                                                                                | Qué hace                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /dashboard`, `GET /tarifas`                                                                                                    | Resumen real del gimnasio; las tres tarifas.                                                                                                    |
| `GET /clientes` · `POST /clientes` · `GET`/`PATCH /clientes/:id` · `PATCH /clientes/:id/estado` · `GET /clientes/:id/mensualidades` | Lista con búsqueda, filtro y paginación; alta (código generado por el sistema); edición; activar/desactivar; historial.                         |
| `GET /mensualidades` · `GET /mensualidades/:id`                                                                                     | La última mensualidad de cada cliente activo, con filtros por estado y modalidad; detalle.                                                      |
| `POST /mensualidades/previsualizar` · `POST /mensualidades` · `POST /mensualidades/renovar`                                         | Vista previa (no guarda), registrar y renovar. Solo `{ clienteId, modalidad, fechaInicio? }`: el valor y el vencimiento los calcula el backend. |

No hay `DELETE` ni edición de mensualidades: lo registrado no se modifica ni se borra.

### `POST /api/public/consulta-mensualidad` — la consulta pública (etapa 6)

Lo único que un visitante puede hacer **sin iniciar sesión**. De solo lectura. Contrato completo, privacidad, límite de consultas y verificación en [`docs/consulta-publica.md`](../docs/consulta-publica.md). Resumen:

```json
POST /api/public/consulta-mensualidad
{ "cedula": "1012345678", "ultimosDigitosTelefono": "4567" }

200 { "success": true, "message": "Consulta realizada.",
      "data": { "cliente": { "nombre": "Juan P." },
                "mensualidad": { "estado": "vigente", "fechaVencimiento": "2027-04-09", "diasRestantes": 30,
                                 "modalidad": "mensual", "modalidadNombre": "Mensual", "valorRenovacion": 70000 } } }
```

- **Documento + últimos 4 dígitos del teléfono registrado**, en el cuerpo (nunca en la URL ni en los registros; la respuesta no los devuelve). El documento se normaliza como al dar de alta. Un cliente **sin teléfono** no puede consultar. Cualquier otro campo se rechaza (422); no vale el código de cliente ni un id de MongoDB.
- **Solo lo imprescindible**: primer nombre e inicial del primer apellido, estado, vencimiento, días restantes, modalidad y valor de renovación. Nunca la cédula, el teléfono, el correo ni el historial.
- **Valor de renovación**: la tarifa **vigente** de la modalidad de la última mensualidad (mensual $70.000, semestral $350.000, anual $700.000); si es una mensualidad anterior a las modalidades, el valor guardado, y si no lo hay, `null`.
- **Una única respuesta** (`404 LOOKUP_NOT_FOUND`) para un documento no registrado, dígitos que no coinciden, un cliente sin teléfono, inactivo o sin mensualidades. Ojo: una consulta **con** resultado sí revela que ese documento es de un cliente activo (ver el [riesgo](../docs/consulta-publica.md#riesgo-que-conviene-conocer)).
- **Límite**: 30 consultas por IP cada 15 minutos (`PUBLIC_LOOKUP_RATE_LIMIT_*`); la siguiente recibe `429 RATE_LIMITED` con `Retry-After`. Cuenta toda solicitud `POST`, termine como termine (también un JSON roto, un cuerpo enorme o un 503): el limitador es lo primero de la ruta. Los contadores viven en memoria.

### Formato de los errores

Toda respuesta de error sale del mismo manejador y tiene esta forma:

```json
{ "success": false, "message": "Ruta no encontrada.", "code": "NOT_FOUND" }
```

Los errores de datos añaden `details`, una lista de `{ campo, mensaje }` con el **nombre** de cada campo y nunca el valor recibido.

| Estado | `code`                 | Cuándo                                                                 |
| ------ | ---------------------- | ---------------------------------------------------------------------- |
| 400    | `INVALID_JSON`         | Cuerpo que no es JSON válido.                                          |
| 400    | `INVALID_VALUE`        | Un valor no tiene el formato esperado (p. ej. un id que no es válido). |
| 401    | `INVALID_CREDENTIALS`  | Fallo de inicio de sesión (correo, contraseña o cuenta desactivada).   |
| 401    | `AUTH_REQUIRED`        | La ruta es privada y no hay cabecera `Authorization`.                  |
| 401    | `INVALID_TOKEN`        | Token mal formado, manipulado, de otro emisor, o cuenta ya no activa.  |
| 401    | `TOKEN_EXPIRED`        | El token caducó.                                                       |
| 403    | `FORBIDDEN`            | La cuenta no tiene el rol necesario.                                   |
| 403    | `CORS_ORIGIN_DENIED`   | La cabecera `Origin` no está en `FRONTEND_URL`.                        |
| 404    | `NOT_FOUND`            | La ruta no existe (no repite la URL pedida).                           |
| 405    | `METHOD_NOT_ALLOWED`   | Método no permitido (con cabecera `Allow`).                            |
| 409    | `DUPLICATE_KEY`        | Ya existe un registro con ese documento, código, correo o inicio.      |
| 409    | `MEMBERSHIP_OVERLAP`   | El período se superpone con otra mensualidad del cliente.              |
| 409    | `CLIENT_INACTIVE`      | El cliente está inactivo y no puede recibir mensualidades.             |
| 413    | `PAYLOAD_TOO_LARGE`    | Cuerpo mayor de 10 kb.                                                 |
| 422    | `VALIDATION_ERROR`     | Algún campo no cumple las reglas (con `details`).                      |
| 429    | `RATE_LIMITED`         | Límite de solicitudes superado (con `Retry-After`).                    |
| 500    | `INTERNAL_ERROR`       | Fallo inesperado. Mensaje genérico; el detalle va al log.              |
| 503    | `DATABASE_UNAVAILABLE` | MongoDB no está conectado (con `Retry-After`).                         |

## Modelo de datos

Tres colecciones. Explicación completa, índices y decisiones en [`docs/modelo-de-datos.md`](../docs/modelo-de-datos.md).

```
clientes ──< mensualidades          administradores
   1            N                   (independiente)
```

| Colección         | Modelo       | Datos                                                                                                     | Restricciones                                                                                                                                                                                        |
| ----------------- | ------------ | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clientes`        | `Client`     | nombre, documento, código de cliente, teléfono y correo opcionales, activo (+ `nombreBusqueda`, derivado) | Documento único (texto) · código único, aleatorio e inmutable · no se borra: se desactiva                                                                                                            |
| `mensualidades`   | `Membership` | cliente, modalidad, duración, nº de orden, inicio, vencimiento, valor cobrado, valor de renovación        | Un cliente no repite día de inicio **ni número de orden** (frena las operaciones simultáneas) · `valor`, `modalidad`, `duracionMeses`, `secuencia` y `clienteId` inmutables · el estado no se guarda |
| `administradores` | `Admin`      | nombre, correo, `passwordHash`, rol, activo                                                               | Correo único · solo hash bcrypt, nunca la contraseña · `passwordHash` no sale en ninguna consulta                                                                                                    |

Lo esencial para trabajar con él:

- **Fechas:** texto `"AAAA-MM-DD"` (un día del calendario), nunca `Date`. «Hoy» es el día de **Bogotá**. Ver [`utils/dateUtils.js`](./src/utils/dateUtils.js).
- **Dinero:** pesos colombianos **enteros** (sin centavos), de **1** a 100.000.000: no hay mensualidades gratuitas.
- **Tarifas:** tres modalidades, definidas en [`config/tarifas.js`](./src/config/tarifas.js) y **nunca** enviadas por el formulario: mensual (1 mes) $70.000 · semestral (6 meses) $350.000 · anual (12 meses) $700.000. Los planes duran **meses calendario** (`calcularVencimiento`), no 30/180/365 días.
- **Estado** de una mensualidad (`vigente` · `por_vencer` · `vencida`): se **calcula**, no se guarda. Más de 5 días restantes = vigente; de 0 a 5 = por vencer; negativo = vencida. El día del vencimiento todavía vale.
- **Historial:** cada renovación es un registro nuevo; los anteriores no se tocan.

## Estructura

```
backend/
├── src/
│   ├── server.js          Arranque: variables → MongoDB → índices → puerto; cierre ordenado
│   ├── app.js             Construye la app Express (sin arrancarla): testeable
│   ├── config/
│   │   ├── env.js         Carga y valida las variables de entorno
│   │   ├── mongoose.js    Mongoose con los ajustes de seguridad ya aplicados
│   │   ├── database.js    Conexión, estado y reconexión
│   │   ├── cors.js        CORS restringido a FRONTEND_URL
│   │   ├── tarifas.js     LAS tres tarifas (única fuente de precios y duraciones)
│   │   └── listados.js    Paginación y órdenes permitidos
│   ├── models/            Client · Membership · Admin · index (registro e initModels)
│   ├── repositories/      admin · client · membership (ÚNICAS piezas que tocan MongoDB) · ids
│   ├── presenters/        panel.presenter (lista blanca de lo que sale por la API del panel)
│   ├── services/          membership.service (historial y estado del cliente)
│   │                      renewal.service (renovaciones y períodos) · health.service
│   │                      auth.service (login y sesión) · token.service (JWT)
│   │                      password.service (bcrypt) · admin.service (alta de administradores)
│   │                      cliente · mensualidad (registrar/renovar) · dashboard · panel (los une)
│   ├── validators/        common (motor) · client · membership · admin · auth (login y política)
│   │                      listado (parámetros de la URL) · mensualidadOperacion (registrar/renovar)
│   ├── routes/            index.js (orden de /api) · health · auth · admin.routes.js
│   ├── controllers/       health · auth · clientes · mensualidades · dashboard
│   ├── middlewares/       errorHandler · notFound · rateLimiter (general y de login)
│   │                      requireDatabase · allowMethods · noStore · requestLogger
│   │                      requireAuth · requireRole
│   └── utils/             dateUtils (meses calendario) · membershipStatus · busqueda · codigoCliente
│                          mongooseErrors
│                          AppError · logger · redact · describeDatabaseError · publicAdmin
├── scripts/               create-admin.js (comando MANUAL; nada del servidor lo importa)
│   └── lib/               create-admin.js (lógica) · prompt.js (lectura con contraseña oculta)
├── test/                  Pruebas con node:test
│   ├── fakes/             Repositorios EN MEMORIA (imitan la unicidad de MongoDB)
│   ├── contract/          Contrato de los repositorios: una suite, dos ejecuciones (réplicas y MongoDB real)
│   ├── mongo/             Pruebas contra MongoDB REAL (se omiten sin `npm run test:mongo` / MONGODB_URI_TEST)
│   └── integration/       Persistencia real (idem)
├── .env.example
└── package.json
```

Las responsabilidades se reparten así: la **ruta** enlaza URL y controlador; el **controlador** traduce HTTP; el **servicio** contiene la lógica; el **modelo** habla con MongoDB. Los **servicios** de mensualidades son funciones **puras**: reciben un arreglo de mensualidades y devuelven datos, sin tocar la base de datos, así que se prueban sin MongoDB. `routes/health.routes.js` + `controllers/health.controller.js` + `services/health.service.js` son el patrón de referencia para los endpoints.

Los nombres del dominio (reglas de negocio, campos) están en español; la infraestructura (`createApp`, `loadConfig`…) en inglés.

## Seguridad: qué hay y dónde

| Medida                                | Dónde                                              | Detalle                                                                                                                                                                                                                                        |
| ------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cabeceras HTTP seguras                | `app.js`                                           | Helmet con sus valores por defecto. No se envía `X-Powered-By`.                                                                                                                                                                                |
| CORS exacto, nunca `*`                | `config/cors.js`                                   | Compara el origen completo (esquema, host y puerto): un subdominio o `http://` en vez de `https://` se rechaza. Sin `Origin` (curl, health check) la petición pasa. `Authorization` permitida; sin cookies (`credentials: false`).             |
| Límite de solicitudes                 | `middlewares/rateLimiter.js`                       | 300 por IP cada 15 min (configurable). Los contadores están en memoria: se reinician al suspenderse el servicio.                                                                                                                               |
| Tope del cuerpo JSON                  | `routes/index.js`, `routes/public.routes.js`       | 10 kb. Se aplica **después** del límite de solicitudes.                                                                                                                                                                                        |
| Métodos permitidos                    | `middlewares/allowMethods.js`                      | Solo `GET HEAD POST PUT PATCH DELETE OPTIONS` en toda la app; `405` con `Allow` en el resto.                                                                                                                                                   |
| Errores sin filtraciones              | `middlewares/errorHandler.js`                      | Los fallos internos devuelven un `500` genérico. La traza solo se incluye con `NODE_ENV=development`. Los errores de datos llevan nombres de campo, nunca valores.                                                                             |
| Logs sin credenciales                 | `utils/logger.js`, `utils/redact.js`               | Todo lo que se escribe pasa por `redactSecrets`. El log de solicitudes registra solo método, ruta, estado y duración. Los errores de índices no repiten el valor duplicado.                                                                    |
| Respuestas sin caché                  | `middlewares/noStore.js`                           | `Cache-Control: no-store` en toda `/api`.                                                                                                                                                                                                      |
| Puerta de la base de datos            | `middlewares/requireDatabase.js`                   | Con MongoDB caído, todo lo que cuelga de `/api` (salvo `/health`) responde `503` al instante en vez de quedar en espera.                                                                                                                       |
| Inyección NoSQL                       | `config/mongoose.js`                               | `sanitizeFilter` y `strictQuery: "throw"`. Fijado con pruebas (`test/mongoose-config.test.js`, `test/client.model.test.js`).                                                                                                                   |
| Asignación masiva                     | `validators/*`, `strict: "throw"` en cada esquema  | La entrada solo admite una lista blanca de campos y se rechaza el resto por nombre (también `__proto__`). Aunque algo se colara, el esquema lanza en lugar de guardar propiedades desconocidas.                                                |
| Código de cliente impredecible        | `utils/codigoCliente.js`                           | `crypto.randomInt`, 10 caracteres de un alfabeto de 30 (≈ 49 bits). No se acepta del cliente ni se deriva de la cédula.                                                                                                                        |
| Datos personales mínimos y protegidos | `models/Client.js`                                 | Solo nombre, documento, teléfono y correo. `documento` tiene `select: false`: no sale en ninguna consulta salvo `.select("+documento")`.                                                                                                       |
| Contraseña solo como hash             | `models/Admin.js`, `validators/admin.validator.js` | El esquema exige la **forma** de un hash bcrypt y rechaza texto plano; no hay campo `password`. `passwordHash` tiene `select: false` y `toJSON` lo elimina siempre.                                                                            |
| Secretos fuera del repositorio        | `.gitignore`, `config/env.js`                      | `.env` ignorado; la URI y el secreto JWT no se imprimen ni se serializan, y los errores de configuración no repiten su valor.                                                                                                                  |
| Sesiones firmadas (JWT)               | `services/token.service.js`                        | HS256 con lista blanca de algoritmos, emisor, audiencia y caducidad obligatorios. La carga lleva solo el id: **el rol y el estado de la cuenta se leen de la base de datos en cada petición**. Secreto de ≥ 43 caracteres exigido al arrancar. |
| Rutas privadas                        | `middlewares/requireAuth.js`, `requireRole.js`     | `Authorization: Bearer` (nunca en la URL, el cuerpo ni cookies) y rol comprobado. `requireRole` falla cerrado. Una cuenta desactivada pierde el acceso al instante.                                                                            |
| Contraseñas con bcrypt                | `services/password.service.js`                     | Coste 10; **rechaza más de 72 bytes** (bcrypt truncaría en silencio); NFKC; política de contraseñas nuevas en `validators/auth.validator.js`. Nunca se guarda, imprime ni registra la contraseña en claro.                                     |
| Sin enumeración de cuentas            | `services/auth.service.js`                         | Correo inexistente, contraseña incorrecta y cuenta desactivada devuelven la misma respuesta y gastan una comparación bcrypt cada uno (hash de relleno).                                                                                        |
| Límite propio del login               | `middlewares/rateLimiter.js`                       | Por IP, solo intentos fallidos (10 cada 15 min por defecto), sin bloquear cuentas. Se suma al límite general.                                                                                                                                  |
| Sin registro público de admins        | `scripts/create-admin.js`                          | Las cuentas se crean con `npm run admin:create`, a mano, en una terminal interactiva, con contraseña oculta y sin sobrescribir nunca una cuenta existente. Ninguna ruta HTTP crea administradores (hay una prueba que las sondea).             |
| Integridad referencial y de unicidad  | `models/*`, `models/index.js`                      | Índices únicos construidos antes de abrir el puerto; una mensualidad exige un cliente existente.                                                                                                                                               |

### Límite de solicitudes y proxies

Detrás del balanceador de Render, `req.ip` solo es la IP real del cliente si Express sabe **cuántos proxies** hay delante. Por eso `TRUST_PROXY` es un **número** y se rechaza `true`: con `true` Express toma la primera IP de `X-Forwarded-For`, que el cliente puede inventar para esquivar el límite.

Con `TRUST_PROXY=1`, Express usa la **última** IP de esa cabecera (la que añadió el balanceador). Las pruebas lo demuestran: cada cliente tiene su propio contador y falsificar la cabecera no sirve para esquivarlo.

> ⚠️ **No verificado en Render.** La documentación de Render no indica cuántos proxies hay entre internet y el servicio. El valor por defecto (`1`) nunca permite falsificar la IP; si hubiera más proxies, el contador se compartiría entre clientes (más estricto de lo debido, no más laxo). Tras desplegar, [comprueba el valor](../docs/despliegue-backend.md#verificar-trust_proxy) con dos redes distintas.

## Comportamiento ante fallos

- **Variables inválidas** → termina con código 1 y la lista de problemas. Nunca repite el valor de `MONGODB_URI`.
- **MongoDB no disponible al arrancar** → termina con código 1 y un mensaje con la causa probable (IP no autorizada, credenciales, DNS/SRV, clúster pausado…). **El puerto no llega a abrirse**: el servidor nunca está «disponible» sin base de datos. Render lo ve como un fallo de despliegue y reinicia el servicio. Mongoose no reintenta por sí mismo la conexión _inicial_, por eso se decide terminar.
- **Los índices no se pueden construir** (el usuario de Atlas no tiene permisos, o ya hay datos duplicados que impiden un índice único) → termina con código 1 y lo explica. **Es mejor no arrancar que arrancar sin las restricciones de unicidad.**
- **MongoDB se cae con el servidor ya en marcha** → el driver se reconecta solo. Mientras tanto `/api/health` responde `503` y el resto de `/api` responde `503` al instante. Se registran las líneas «conexión perdida» y «conexión restablecida».
- **`SIGTERM` / `SIGINT`** (despliegues y reinicios de Render) → deja de aceptar conexiones, termina las solicitudes en curso, cierra MongoDB y sale (máximo 10 s).
- **Error no capturado** → se registra y el proceso sale con código 1 para que la plataforma lo reinicie limpio.
- **Render Free** suspende el servicio tras 15 minutos sin tráfico; el primer arranque tarda hasta un minuto. No se usa ningún _ping_ para evitarlo.

## Convenciones al ampliar la API

**Modelos y consultas**

- Importa Mongoose **desde `../config/mongoose.js`**, no desde `"mongoose"`, para que los ajustes de seguridad estén activos antes de definir ningún esquema.
- Con `strictQuery: "throw"`, un filtro con un campo que no existe en el esquema lanza `StrictModeError`. Con el valor habitual (`true`) lo descartaría en silencio, y un error de tipeo en la consulta pública (por documento) podría devolver a cualquier cliente.
- Con `sanitizeFilter`, un filtro como `{ codigoCliente: { $ne: null } }` recibido del usuario se rechaza (`CastError`). **Los operadores que escriba tu propio código** (p. ej. `$lt` para listar vencidas) deben marcarse: `mongoose.trusted({ $lt: hoy })`. Las fechas se comparan como texto `AAAA-MM-DD`: pásale a Mongo `hoyEnBogota()`, nunca un `Date`.
- Los setters se aplican también a los filtros: `Client.findOne({ documento: "1.012.345.678" })` y `Client.findOne({ codigoCliente: "fg-k7m3p-9xq2r" })` encuentran el registro sin normalizar a mano.
- `Model.updateOne` y `findOneAndUpdate` **descartan en silencio** los campos inmutables (`valor`, `clienteId`, `codigoCliente`). Para editar, carga el documento, cambia lo permitido y usa `doc.save()`: ahí un cambio de un campo inmutable **falla** con un error claro.

**Cómo está hecho el panel (etapa 5) y cómo ampliarlo**

El panel sigue la cadena _ruta → controlador → servicio → repositorio_. Los servicios **no importan modelos**: reciben repositorios (`createPanelServices({ repositorios })`), así que se prueban con las réplicas en memoria de `test/fakes/` y se verifican contra MongoDB real con **el mismo contrato** (`test/contract/`). Si añades un método a un repositorio, añade su caso al contrato: se ejecutará contra las dos implementaciones.

```js
// Registrar / renovar: el administrador elige una MODALIDAD; el servicio pone el valor y el vencimiento.
await panel.mensualidades.renovar({ clienteId, modalidad: "semestral" });

// Vista previa: la misma planificación, sin guardar nada.
const { vistaPrevia } = await panel.mensualidades.previsualizar({
  clienteId,
  modalidad,
  tipo: "renovacion",
});
```

- **Las mensualidades nuevas solo se crean por `mensualidad.service`.** Es lo que reclama el número de orden que frena las operaciones simultáneas (ver [Concurrencia](../docs/modelo-de-datos.md#concurrencia)). No hagas `Membership.create(...)` a mano en código nuevo.
- **Agregaciones:** no pasan por `sanitizeFilter`. Nada que venga del usuario llega a un `$match` sin comprobarse (modalidad del catálogo, rangos `AAAA-MM-DD`, expresiones regulares construidas con letras y números escapados).
- **`$in` con ids:** `mongoose.trusted({ $in: idsValidos(ids) })`. Sin `trusted`, `sanitizeFilter` lo rechaza; con ids sin validar, abrirías la puerta a un operador.
- **Parámetros de la URL:** pásalos por `validarEntrada` con una lista blanca (`validators/listado.validator.js`); lo desconocido se rechaza por su nombre.
- **Respuestas:** constrúyelas campo a campo en `presenters/` (lista blanca); nunca serialices un documento o un registro entero.

- **Rutas**: monta cada router en `routes/index.js` **debajo** de `requireDatabase`, siguiendo el patrón de health (la excepción es `/public`: ver «Rutas públicas», más abajo).
- **Errores**: lanza `AppError(status, mensaje, { code, details })`. Express 5 captura también los errores de funciones `async`. Los errores de validación, formato y claves duplicadas de Mongoose ya salen como 422, 400 y 409 sin código extra.
- **Validación**: pasa **siempre** el cuerpo por un validador (`validarCliente`, `validarMembresia`, `validarAdmin`) antes de tocar un modelo: comprueba tipos, rechaza campos no permitidos y normaliza. Los esquemas son la última barrera, no la primera.

**Rutas privadas (la autenticación ya existe)**

- Monta cada router privado **detrás de** `requireAuth` y `requireRole("admin")`, en `routes/index.js`:

  ```js
  const requireAdmin = [createRequireAuth(authService), requireRole("admin")];
  router.use("/clientes", ...requireAdmin, createClientesRouter(/* … */));
  ```

  `requireAuth` deja en `req.admin` la identidad pública (`{ id, nombre, email, rol }`), nunca el documento de Mongoose. `createApp` recibe `authService` (por defecto, el real; las pruebas inyectan uno con administradores en memoria: `test/auth.helpers.js`).

- El token viaja en `Authorization` y no en cookies, así que no se necesita protección CSRF. Si algún día se pasa a cookies habría que activar `credentials` en CORS y añadir CSRF.
- El rol **no** va en el token: `requireRole` lee el de `req.admin`, que sale de la base de datos. Los roles los define solo el backend (`ROLES_ADMIN`).
- Para crear administradores usa **solo** `npm run admin:create`. No añadas ninguna ruta que los cree (hay una prueba que sondea rutas típicas de registro y exige que no existan).
- No registres nunca cuerpos, cabeceras ni la URL con su query: `requestLogger` ya escribe solo método, ruta y estado, y `logger` pasa todo por `redactSecrets`.

**Rutas públicas (sin sesión)**

La única hoy es `POST /api/public/consulta-mensualidad` (`routes/public.routes.js`). Si alguna vez añades otra ruta pública:

- Dale su **propio** límite de solicitudes por IP como **primer** paso de la ruta (`createPublicLookupLimiter` es el ejemplo). `/api/public` se monta antes del lector de JSON general para que el límite cuente también lo que no llega a leerse: cada ruta pública lee su cuerpo (`express.json`) y exige la base de datos (`requireDatabase`) después de su límite.
- Que la respuesta **no distinga** casos que no deben poder distinguirse (documento no registrado, dígitos incorrectos, sin teléfono, inactivo, sin mensualidades): mismo estado, mismo código y mismo texto. Hay una prueba que los compara byte a byte.
- Los datos sensibles viajan en el **cuerpo** de un `POST`, nunca en la URL ni en la query (las URLs acaban en registros y proxies). No los repitas en ningún mensaje de error.
- Construye la respuesta **campo a campo** con un presentador propio (`presenters/consultaPublica.presenter.js`) y lee de la base de datos **solo** lo que necesitas (`buscarParaConsultaPublica` trae id, nombre, activo y el teléfono, que solo se usa para comparar). **Nunca** serialices un documento entero ni reutilices el presentador del panel.
- Es de **solo lectura**: no debe escribir nada (hay una prueba que compara las colecciones antes y después).

## Pruebas

```powershell
cd backend
npm test             # unitarias y con réplicas en memoria: sin MongoDB, no descarga nada
npm run test:mongo   # contra un MongoDB REAL (efímero o el de MONGODB_URI_TEST)
```

Usan `node:test` y `node:http`. **Tres tipos distintos** (no los confundas al leer un resultado):

| Tipo                                                         | Qué usa                                                                                                                              | Demuestra                                                                                                                               | No demuestra                       |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| **Unitarias**                                                | Funciones puras, modelos sin base de datos, `capturarOperacion` (ver qué enviaría Mongoose).                                         | Reglas de fechas, meses, estados, tarifas, validadores, normalización.                                                                  | Nada de lo que depende de MongoDB. |
| **Con réplicas en memoria**                                  | La aplicación Express real + repositorios en memoria (`test/fakes/`) que imitan la unicidad de MongoDB; criptografía de sesión real. | Rutas, permisos, validación, servicios y flujos por HTTP; la concurrencia contra una unicidad **simulada**.                             | Que MongoDB se comporte igual.     |
| **Contra MongoDB real** (`test/mongo/`, `test/integration/`) | MongoDB 8.2.6 efímero o `MONGODB_URI_TEST`; sesión real guardada en la base.                                                         | Índices únicos (el parcial incluido), agregaciones, búsqueda, orden, paginación, persistencia y renovaciones simultáneas **de verdad**. | Atlas M0 (versión, límites, red).  |

| Archivo                                                                                                 | Tipo                | Qué comprueba                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dateUtils.test.js`, `membershipStatus.test.js`, `codigoCliente.test.js`, `validators.test.js`          | Unitaria            | Fechas y días (todos de 2000 a 2100), tabla de estados, código de cliente, validadores.                                                                                                                                                                                            |
| `meses-calendario.test.js`                                                                              | Unitaria            | Tarifas (70.000 / 350.000 / 700.000), `sumarMeses` y `calcularVencimiento` contra una especificación escrita a mano (más de 35.000 casos), encadenado sin huecos, equivalencia de los rangos de estado.                                                                            |
| `busqueda.test.js`                                                                                      | Unitaria            | Búsqueda sin tildes, prefijos, escape de expresiones regulares y paridad réplica ↔ MongoDB.                                                                                                                                                                                        |
| `client.model.test.js`, `membership.model.test.js`, `admin.model.test.js`, `models.index.test.js`       | Unitaria            | Modelos: normalización, inmutabilidad, coherencia de plan y vencimiento, lista exacta de índices.                                                                                                                                                                                  |
| `membership.service.test.js`, `renewal.service.test.js`                                                 | Unitaria            | Historial y renovaciones de la etapa 3.                                                                                                                                                                                                                                            |
| `cliente.service.test.js`                                                                               | Réplicas            | Alta de clientes: reintento del código ante una colisión y errores.                                                                                                                                                                                                                |
| `scripts.descubrimiento.test.js`                                                                        | Unitaria            | Guardia: ningún archivo de `scripts/` ni de `src/` tiene un nombre que `node --test` ejecute por error (`run-mongo-tests.js` arranca MongoDB).                                                                                                                                     |
| `repositorios.memoria.test.js`                                                                          | Réplicas            | El **contrato** de los repositorios contra las réplicas.                                                                                                                                                                                                                           |
| `panel.routes.test.js`                                                                                  | Réplicas            | El panel por HTTP: permisos, validación, tarifas, fechas, renovaciones, listados, resumen, límites exactos.                                                                                                                                                                        |
| `mensualidad.concurrencia.test.js`                                                                      | Réplicas            | Operaciones simultáneas (barrera), 150 rondas aleatorias reproducibles y **control negativo** sin el índice.                                                                                                                                                                       |
| `auth.*.test.js`, `token.service.test.js`, `password.service.test.js`, `create-admin.script.test.js`, … | Unitaria / réplicas | Autenticación (etapa 4) e infraestructura (etapa 2).                                                                                                                                                                                                                               |
| `consultaPublica.presenter.test.js`, `consultaPublica.validator.test.js`                                | Unitaria            | La consulta pública: nombre abreviado, valor de renovación (tarifa vigente), lista blanca de la respuesta, validación estricta y comparación de los 4 dígitos.                                                                                                                     |
| `consulta.publica.routes.test.js`                                                                       | Réplicas            | La consulta pública por HTTP: respuesta, estados, tarifas, 4 dígitos (incorrectos, sin teléfono), respuesta única, entradas hostiles, límite de 30 consultas por IP, CORS, registros, solo lectura.                                                                                |
| `mongo/repositorios.mongo.test.js`                                                                      | **MongoDB real**    | El mismo **contrato** contra los repositorios reales.                                                                                                                                                                                                                              |
| `mongo/consulta.mongo.test.js`                                                                          | **MongoDB real**    | La consulta pública de punta a punta: datos guardados, teléfonos guardados o cargados a mano, tarifa vigente frente a importes antiguos, solo lectura sobre documentos crudos, índices usados (`explain`), límite, consultas simultáneas, cédula duplicada y MongoDB desconectado. |
| `mongo/concurrencia.mongo.test.js`                                                                      | **MongoDB real**    | Renovaciones simultáneas con el índice real, E11000 reales, carrera natural y control negativo borrando el índice de verdad.                                                                                                                                                       |
| `mongo/panel.mongo.test.js`                                                                             | **MongoDB real**    | El panel por HTTP con sesión real guardada en MongoDB.                                                                                                                                                                                                                             |
| `integration/persistence.integration.test.js`                                                           | **MongoDB real**    | Índices y opciones, persistencia, inmutabilidad, mensualidades anteriores a la etapa 5, tarifas guardadas tal cual.                                                                                                                                                                |

Las reglas de dinero, fechas, meses, estados, permisos y concurrencia se han verificado además **rompiéndolas a propósito** (campañas de mutaciones; ver [`docs/panel-administrativo.md`](../docs/panel-administrativo.md#verificación)).

### Pruebas contra un MongoDB real

`npm run test:mongo` ejecuta `test/mongo/` y `test/integration/`. Dos formas de darles un MongoDB:

- **Efímero (por defecto):** `mongodb-memory-server-core` (devDependency) arranca un MongoDB local y lo apaga al terminar. **La primera vez descarga el binario** (en este equipo, unos 780 MB de descarga; el binario ocupa 74 MB) a `~/.cache/mongodb-binaries`. `npm test` jamás lo descarga.
- **Una base ya existente** (p. ej. un clúster de Atlas de pruebas): define `MONGODB_URI_TEST` (en el entorno o en `backend/.env`) con una base cuyo nombre **contenga «test»**.

⚠️ Estas pruebas **borran** las colecciones `clientes`, `mensualidades` y `administradores` de esa base, y se niegan a correr si su nombre no contiene «test». En Atlas, al usuario de la base de datos añádele el rol `readWrite` también sobre esa base (_Database Access → Edit → Specific Privileges_).

⚠️ **La integración continua no ejecuta estas pruebas** (`.github/workflows/ci.yml` solo corre `npm test`): ejecútalas en local antes de publicar cambios del backend. Una incompatibilidad que solo afecte a ellas, o a MongoDB con otra versión de Node, no la detectaría la CI.

Lo que **no** cubren: el despliegue en Render y la conexión con tu clúster real de Atlas (requieren tus cuentas; ver la [guía de despliegue](../docs/despliegue-backend.md)).
