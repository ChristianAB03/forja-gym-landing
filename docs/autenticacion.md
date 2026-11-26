# Autenticación de administradores (etapa 4)

Solo los administradores inician sesión. Los clientes **no tienen cuenta, contraseña, perfil ni acceso**: el gimnasio los registra y pueden consultar su mensualidad con su número de documento y los últimos 4 dígitos de su teléfono, sin iniciar sesión ([`consulta-publica.md`](consulta-publica.md)). Este documento describe el acceso (etapa 4): inicio de sesión, rutas privadas y la seguridad del panel. **El panel de gestión (clientes, mensualidades, renovaciones, estadísticas) es de la etapa 5** y se cuelga de este acceso: está descrito en [`panel-administrativo.md`](panel-administrativo.md).

> **No existe ninguna forma pública de registrarse como administrador**: ni formulario, ni endpoint, ni enlace. Los administradores se crean con un comando manual que ejecuta una persona con acceso a la base de datos ([más abajo](#crear-el-primer-administrador)).

## Estado de verificación

> Esta tabla recoge lo que se verificó **al cerrar la etapa 4**, con los totales de entonces. Las pruebas de la etapa 5 (panel, mensualidades, MongoDB real) y los totales actuales están en [`panel-administrativo.md`](panel-administrativo.md#verificación). Los puntos «No verificado / No realizado» de abajo **siguen pendientes**.

| Elemento                                                                                                                                                 | Estado                                                                                                                                                                                                                                                                                                                |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend: login, `/me`, JWT, middleware, roles, límite de intentos, política de contraseñas, alta de administradores                                      | **Verificado**: 551 pruebas (`cd backend && npm test`), incluidas pruebas HTTP contra la aplicación Express real con bcryptjs y `jose`. Además, **81 mutaciones** del código de seguridad (quitar la lista de algoritmos, no comprobar la contraseña, aceptar el token por la URL…): todas las detecta alguna prueba. |
| Frontend: cliente HTTP, sesión, rutas privadas, pantalla de acceso, panel provisional                                                                    | **Verificado**: 167 pruebas (`npm test` en la raíz). **65 mutaciones**: 64 detectadas; la que sobrevive (quitar el freno del doble envío _en la pantalla_) es una guarda duplicada a propósito: el proveedor de sesión tiene la suya y esa sí se comprueba.                                                           |
| Recorrido completo en un navegador real (acceso, fallo, caducidad automática, cuenta desactivada con sesión abierta, límite de intentos, móvil, recarga) | **Verificado a mano** contra el `createApp` real **con los administradores en memoria**, no con MongoDB. Se simuló el evento «volver a la pestaña» (el navegador integrado no cambia de pestaña).                                                                                                                     |
| Persistencia de administradores en MongoDB Atlas (alta, índice único del correo, consulta con `passwordHash`)                                            | **No verificado**: requiere tus credenciales de Atlas. Las pruebas usan el modelo real de Mongoose con el driver interceptado.                                                                                                                                                                                        |
| Comando `npm run admin:create` con contraseña oculta                                                                                                     | **Verificado en una consola real de Windows** (con `winpty`): la contraseña tecleada no aparece en ningún punto de la salida; `Ctrl+C` cancela sin crear nada; sin terminal se niega. **No probado en tu PowerShell/Windows Terminal**: pruébalo una vez con tu consola.                                              |
| Despliegue en Render (`JWT_SECRET` generado por Render, CORS, `TRUST_PROXY`)                                                                             | **No realizado**: requiere tu cuenta.                                                                                                                                                                                                                                                                                 |
| Despliegue en Vercel (rewrites de `/admin`, cabeceras, CSP con la URL real de Render)                                                                    | **No realizado**. La URL de Render **no es definitiva** (ver [CSP](#csp-y-url-de-la-api)).                                                                                                                                                                                                                            |

## Cómo funciona

```
Navegador (Vercel: /admin/login)
   │  POST /api/auth/login  { email, password }
   ▼
API en Render ── valida ── busca el administrador ── bcrypt.compare ──▶ MongoDB (administradores)
   │  200 { token (JWT, 2 h), admin: { id, nombre, email, rol } }
   ▼
Navegador guarda el token SOLO en memoria y lo envía en cada petición:
   GET /api/auth/me   Authorization: Bearer <token>
   │  la API: verifica firma, algoritmo, emisor, audiencia y caducidad
   │          → carga el administrador de la base de datos y comprueba que sigue ACTIVO
   │          → comprueba el rol
   ▼
   200 { admin }   ·   401 (sin sesión / token inválido / caducado)   ·   403 (rol insuficiente)
```

### Endpoints

#### `POST /api/auth/login`

Cuerpo JSON con **solo** `email` y `password` (cualquier otro campo se rechaza por su nombre).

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
      "id": "65f1a2b3c4d5e6f708192a3b",
      "nombre": "Ana Prueba",
      "email": "ana@ejemplo.com",
      "rol": "admin"
    }
  }
}
```

| Estado | `code`                 | Cuándo                                                                                                                                                         |
| ------ | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 200    | —                      | Credenciales correctas y cuenta activa.                                                                                                                        |
| 401    | `INVALID_CREDENTIALS`  | El correo no existe, **o** la contraseña no coincide, **o** la cuenta está desactivada: **la misma respuesta**.                                                |
| 422    | `VALIDATION_ERROR`     | Formato inválido: faltan campos, no son texto (`{"$ne": null}`), correo mal formado, contraseña de más de 72 bytes o con caracteres de control, campos de más. |
| 429    | `RATE_LIMITED`         | Demasiados intentos **fallidos** desde esa IP (con `Retry-After`).                                                                                             |
| 503    | `DATABASE_UNAVAILABLE` | MongoDB no está conectado.                                                                                                                                     |

La respuesta **nunca** incluye `passwordHash`, la contraseña, `_id`/`__v`, variables de entorno ni datos del servidor. No se envían cookies y lleva `Cache-Control: no-store`.

#### `GET /api/auth/me`

Cabecera `Authorization: Bearer <token>`. Devuelve `{ success, message, data: { admin: { id, nombre, email, rol } } }`.

| Estado | `code`          | Cuándo                                                                                                                     |
| ------ | --------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 200    | —               | Token válido, administrador existente, **activo** y con el rol `admin`.                                                    |
| 401    | `AUTH_REQUIRED` | No hay cabecera `Authorization`.                                                                                           |
| 401    | `INVALID_TOKEN` | Cabecera mal formada; firma, algoritmo, emisor o audiencia incorrectos; faltan campos; cuenta eliminada o **desactivada**. |
| 401    | `TOKEN_EXPIRED` | El token caducó.                                                                                                           |
| 403    | `FORBIDDEN`     | La cuenta existe pero su rol no está permitido.                                                                            |

Los 401 llevan `WWW-Authenticate: Bearer`. **El token solo se acepta en la cabecera**: `?token=`, `?access_token=`, el cuerpo y las cookies se ignoran (hay pruebas que lo demuestran).

## Estrategia de JWT

| Aspecto          | Decisión                                                                                                                                                                                     |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Librería         | [`jose`](https://github.com/panva/jose) 6 (sin dependencias; `jsonwebtoken` arrastra más superficie).                                                                                        |
| Algoritmo        | **HS256 fijo**. Al verificar se pasa la lista blanca `["HS256"]`: un token con `alg: none`, HS384/HS512 o ES256 se rechaza aunque la firma sea «correcta».                                   |
| Secreto          | `JWT_SECRET`, **≥ 43 caracteres** (256 bits en base64url) y con variedad. El servidor **no arranca** con un secreto ausente, corto, repetitivo o con el marcador de la plantilla.            |
| Contenido        | Solo `sub` (id del administrador), `iss`, `aud`, `jti`, `iat` y `exp`. **Ni rol, ni correo, ni nombre**: el rol y el estado de la cuenta se leen de la base de datos en cada petición.       |
| Validación       | Firma, algoritmo, `iss = forja-gym-api`, `aud = forja-gym-admin`, caducidad, y que `exp`, `iat`, `sub` y `jti` existan. Un `sub` que no sea un ObjectId se rechaza.                          |
| Caducidad        | `JWT_EXPIRES_IN`, **2 h por defecto**, entre 1 minuto y 24 horas. **No hay renovación automática**: al caducar se vuelve a iniciar sesión. Un tope bajo limita lo que haría un token robado. |
| Sin estado       | No hay lista de tokens revocados. Para cortar el acceso: **desactivar la cuenta** (efecto inmediato en la siguiente petición) o **cambiar `JWT_SECRET`** (cierra todas las sesiones).        |
| Cierre de sesión | Es **local**: el frontend olvida el token. El servidor no puede «anularlo» (es sin estado); caduca solo en como máximo 2 h.                                                                  |

> ⚠️ **Límite conocido del diseño sin estado:** un token robado vale hasta que caduque, salvo que se desactive la cuenta o se cambie el secreto. Por eso la caducidad es corta y la cuenta se consulta en cada petición.

## Dónde se guarda el token en el navegador

**Solo en memoria**, en una variable privada dentro de un cierre de JavaScript (`src/admin/auth/sesion.js`). No está en `localStorage`, `sessionStorage`, IndexedDB, cookies, la URL, el estado de React ni la consola. Una prueba comprueba, tras **cada** prueba del frontend, que `localStorage`, `sessionStorage` y las cookies siguen vacíos.

**Consecuencia asumida: al recargar la página o cerrar la pestaña hay que iniciar sesión de nuevo.** El panel lo dice en pantalla.

| Alternativa                                  | Por qué se descartó                                                                                                                                                                                                                                                                 |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `localStorage` / `sessionStorage`            | Los lee cualquier script de la página: un solo XSS entregaría un token válido. Prohibido expresamente.                                                                                                                                                                              |
| Cookie `HttpOnly` con un token de renovación | Frontend (`vercel.app`) y API (`onrender.com`) son dominios distintos: haría falta `SameSite=None; Secure`, CORS con credenciales y defensa CSRF, y Safari/Firefox/Chrome bloquean cada vez más las cookies de terceros. Complejidad y riesgo mayores que el problema que resuelve. |
| Proxy en Vercel (`/api` → Render)            | Haría la cookie de primera parte y la renovación viable, pero añade una pieza que mantener y que depende del plan. **Es la vía a evaluar si algún día se quiere conservar la sesión tras recargar.**                                                                                |

La sesión se cierra sola cuando: pasa su duración (temporizador del cliente, que descuenta 5 s de margen y se calcula con la **duración** `expiresIn`, no con la fecha del servidor, para no depender del reloj del equipo); cualquier petición con sesión recibe un `401`; o al volver a la pestaña `/api/auth/me` responde `401` (cuenta desactivada o token caducado). En esos casos la pantalla de acceso muestra «Tu sesión expiró».

## Contraseñas

- **bcrypt (`bcryptjs`, JavaScript puro, sin compilar), coste 10** (el mínimo de OWASP). En un equipo normal una verificación tarda unos 60 ms; Render Free reparte una fracción de CPU, así que allí puede acercarse a 1 s (**estimación, no medida en Render**). El coste 12 cuadruplica el tiempo. El coste va dentro de cada hash: quien crea la cuenta desde un equipo potente **no debe subirlo**.
- **72 bytes máximo.** bcrypt ignora en silencio lo que pase de 72 bytes, de modo que una contraseña de 80 caracteres se autenticaría con sus primeros 72. Por eso se **rechaza** en lugar de truncar, tanto al crearla como al iniciar sesión (la «ñ» y las vocales con tilde ocupan 2 bytes).
- **Normalización NFKC** antes de cifrar y de comprobar: la misma «é» escrita de dos formas es la misma contraseña. No se recortan espacios.
- **Política de contraseñas nuevas** (criterio de NIST SP 800-63B: longitud antes que reglas de composición): 12 caracteres o más; sin caracteres de control; no un solo carácter repetido, ni una secuencia (`abcdef…`, `123456…`), ni un patrón repetido (`abcabc…`), ni una fila del teclado (`qwertyuiop…`), ni una de las contraseñas más conocidas; no puede contener el correo ni el nombre. **No se comprueba contra listas de filtraciones reales** (no se usa ningún servicio externo): una lista pequeña incorporada cubre solo lo más evidente.
- **Nunca** se guarda, imprime ni registra la contraseña en claro. En la base de datos solo existe el hash. El registro del servidor pasa por `redactSecrets`, que además tapa cabeceras `Bearer`, JWT sueltos y campos `password`/`token` de un JSON.

## Protección contra fuerza bruta y enumeración

| Amenaza                                  | Medida                                                                                                                                                                                                                    |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Probar contraseñas                       | **Límite propio del login por IP**: 10 intentos **fallidos** cada 15 min (`LOGIN_RATE_LIMIT_MAX`, `LOGIN_RATE_LIMIT_WINDOW_MS`), además del límite general. Los inicios de sesión correctos **no** cuentan.               |
| Dejar fuera al administrador a propósito | **No se bloquean cuentas**: el límite es por IP y temporal. Bloquear «el correo X» permitiría a cualquiera dejar fuera a la persona legítima.                                                                             |
| Saltarse el límite falsificando la IP    | `TRUST_PROXY` es un **número** (nunca `true`): con 1 proxy de confianza se usa la IP que añadió el balanceador. Hay pruebas con `X-Forwarded-For` falsificado.                                                            |
| Saber qué correos existen (enumeración)  | Correo inexistente, contraseña incorrecta y **cuenta desactivada** devuelven **el mismo** `401` con el mismo cuerpo. En el frontend también es un único mensaje.                                                          |
| Distinguirlos por el tiempo de respuesta | Siempre se ejecuta **una** comparación bcrypt: con correo inexistente se compara contra un hash de relleno (calculado una vez por proceso). Una prueba cuenta las llamadas a `bcrypt.compare` en los cuatro casos.        |
| Inyección NoSQL (`{"$ne": null}`)        | El validador exige **texto** antes de consultar; además `sanitizeFilter` y `strictQuery: "throw"` rechazan operadores. Hay pruebas en las dos capas.                                                                      |
| Asignación masiva / elevar privilegios   | Cualquier campo que no sea `email` o `password` se rechaza (`rol`, `passwordHash`, `__proto__`…). El rol sale **solo** de la base de datos; un rol escrito en el token, el cuerpo, la URL o una cabecera no tiene efecto. |
| Tokens manipulados o de otro servidor    | Firma, algoritmo, emisor, audiencia y campos obligatorios verificados; hay pruebas con carga alterada, firma cambiada, otro secreto, `alg: none`, HS512 y ES256.                                                          |
| Filtraciones en errores y logs           | Errores genéricos; los registros del login dicen solo el **motivo** («contraseña incorrecta»), nunca el correo, la IP, la contraseña ni el token; la URL se registra sin su query.                                        |

## Proteger una ruta

Así está montado el panel de la etapa 5 (`backend/src/routes/index.js`, detrás de `requireDatabase`):

```js
const requireAdmin = [createRequireAuth(authService), requireRole("admin")];
router.use("/admin", ...requireAdmin, createAdminRouter({ servicios: panel }));
```

Toda ruta nueva del panel va **dentro** de `createAdminRouter` y hereda esa protección (se aplica al montar `/admin`, no ruta por ruta). Una prueba (`panel.routes.test.js`) comprueba que, sin sesión, una lista explícita de rutas —incluida una que no existe— responde `401` sin tocar la base de datos; si añades una ruta, añádela también a esa lista.

`requireAuth` deja la identidad pública en `req.admin` (`{ id, nombre, email, rol }`; nunca el documento de Mongoose). `requireRole` **falla cerrado**: si por error se monta sin `requireAuth`, responde `401` en lugar de dejar pasar. Los roles los define solo el backend (`ROLES_ADMIN` en `validators/admin.validator.js`).

En el frontend, las pantallas privadas se añaden como hijas de `<PrivateRoute>` en `src/admin/AdminRoutes.jsx` y llaman a la API con `useAuth().api` (adjunta el token y cierra la sesión ante un `401`). **La protección real está en la API**: la ruta privada del frontend solo evita mostrar pantallas a quien no ha iniciado sesión.

## Crear el primer administrador

Se hace **a mano, una vez, desde tu equipo**. No se ejecuta al arrancar el servidor (el servidor ni siquiera importa el código del alta; una prueba lo comprueba).

1. **Autoriza tu IP en Atlas** (_Network Access → Add Current IP Address_, con caducidad): el comando se conecta a la base de datos real desde tu equipo.
2. En `backend/.env` debe estar `MONGODB_URI` (la misma cadena de Atlas). El comando **solo** lee esa variable.
3. Ejecuta, en una terminal **interactiva** (PowerShell, Windows Terminal…):

   ```powershell
   cd backend
   npm run admin:create
   ```

4. Responde. Te muestra el destino (servidor y base de datos, **sin** credenciales) y pregunta:
   - **Nombre completo** y **correo** (se ven al escribir);
   - **Contraseña** y **repetirla**: **no se ve nada al teclear**. Se comprueba contra la política antes de continuar.

Garantías (todas con pruebas):

- La contraseña **no** se acepta por argumentos, variables de entorno ni redirecciones: sin terminal interactiva el comando se niega a ejecutarse.
- No hay contraseñas, correos ni nombres por defecto en ningún archivo, y no hay ninguna credencial de ejemplo que funcione.
- **Nunca modifica una cuenta existente**: si el correo ya está registrado avisa **antes** de pedir la contraseña y termina sin tocar nada (y si dos personas lo intentaran a la vez, el índice único de MongoDB lo impide).
- Solo guarda el **hash**; no lo imprime ni lo devuelve. Al terminar muestra nombre, correo, rol e id.
- `Ctrl+C` cancela sin crear nada y cierra la conexión.

Para **desactivar** a un administrador (todavía no hay pantalla para ello): en Atlas, _Browse Collections → administradores_, edita su documento y pon `activo: false`. Su sesión deja de valer en la siguiente petición.

## Variables de entorno

| Variable (dónde)                  | Valor                                                                                         | Notas                                                                                                         |
| --------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `JWT_SECRET` (backend / Render)   | Aleatorio, ≥ 43 caracteres                                                                    | **Obligatoria.** Distinta en local y en Render. Nunca en Git ni en el frontend.                               |
| `JWT_EXPIRES_IN` (backend)        | `2h` por defecto; número + `s`/`m`/`h`/`d`, entre `1m` y `24h`                                | Opcional.                                                                                                     |
| `LOGIN_RATE_LIMIT_MAX` (backend)  | `10` por defecto                                                                              | Intentos **fallidos** por IP y ventana.                                                                       |
| `LOGIN_RATE_LIMIT_WINDOW_MS`      | `900000` (15 min) por defecto                                                                 |                                                                                                               |
| `FRONTEND_URL` (backend / Render) | `https://forja-gym-landing.vercel.app` (+ `,http://localhost:5173` para probar en local)      | CORS: solo esos orígenes.                                                                                     |
| `VITE_API_URL` (frontend)         | Local: `http://127.0.0.1:3000`. Vercel: `https://<tu-servicio>.onrender.com`, sin barra final | **Pública** (viaja en el bundle): una dirección, nunca un secreto. `http://` solo se admite para `localhost`. |

**Generar `JWT_SECRET`** (64 caracteres aleatorios):

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Pégalo en `backend/.env` (local) y en _Environment_ de Render. `render.yaml` marca `JWT_SECRET` con `generateValue: true`, así que un Blueprint lo genera por ti; **la documentación de Render no precisa** si ese valor se conserva en sincronizaciones posteriores (comprueba tras el primer despliegue que no cambia; si cambiara solo se cerrarían las sesiones abiertas).

## Configuración de extremo a extremo

### CSP y URL de la API

[`vercel.json`](../vercel.json) permite al navegador conectar solo con `'self'` y con **un** origen concreto de la API (sin comodines):

```
connect-src 'self' https://forja-gym-api.onrender.com
```

> ⚠️ **Pendiente de confirmar.** Esa dirección es la que Render asigna por defecto al servicio `forja-gym-api` de `render.yaml` (`https://<nombre>.onrender.com`). Si Render te da otra (por ejemplo, porque el nombre ya estaba en uso y añade un sufijo), **el navegador bloqueará la API** hasta que cambies dos cosas a la vez: el `connect-src` de `vercel.json` y `VITE_API_URL` en Vercel (`FRONTEND_URL` en Render **no** cambia: es el origen del frontend, no el de la API). Una prueba (`src/test/configuracion.test.js`) impide los comodines y comprueba que el origen coincide con el nombre del servicio de `render.yaml`.

`vercel.json` no admite variables de entorno: por eso el origen está escrito y documentado como pendiente, y la dirección del frontend hacia la API sí es configurable (`VITE_API_URL`).

### Pasos

1. **Render** — `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`, `FRONTEND_URL=https://forja-gym-landing.vercel.app`. Comprueba `GET https://<servicio>.onrender.com/api/health`.
2. **Crea el primer administrador** (sección anterior).
3. **Vercel** — _Settings → Environment Variables_: `VITE_API_URL=https://<servicio>.onrender.com` (en _Production_, y _Preview_ si lo usas; **hay que volver a desplegar** para que se incruste). Confirma que el origen coincide con el `connect-src` de `vercel.json`.
4. **Abre** `https://forja-gym-landing.vercel.app/admin`: debe llevarte a `/admin/login`. La primera vez puede tardar hasta un minuto (arranque en frío de Render); la pantalla avisa pasados 6 s.
5. Los _previews_ de Vercel (`…-git-…vercel.app`) **no** están permitidos por CORS hasta que los añadas a `FRONTEND_URL`.

### Probar `GET /api/auth/me` a mano

Sin dejar la contraseña en el historial ni en la línea de comandos:

```powershell
$api = "https://<servicio>.onrender.com"          # o http://127.0.0.1:3000 en local
$correo = Read-Host "Correo"
$clave = Read-Host "Contraseña" -AsSecureString
$claveTexto = [System.Net.NetworkCredential]::new("", $clave).Password
$cuerpo = @{ email = $correo; password = $claveTexto } | ConvertTo-Json
$sesion = Invoke-RestMethod -Method Post -Uri "$api/api/auth/login" -ContentType "application/json" -Body $cuerpo
$claveTexto = $null
Invoke-RestMethod -Uri "$api/api/auth/me" -Headers @{ Authorization = "Bearer $($sesion.data.token)" }
```

Debe imprimir tu administrador (`id`, `nombre`, `email`, `rol`).

### Comprobar que las rutas están protegidas

```powershell
# Sin token → 401 AUTH_REQUIRED
curl.exe -s -i "$api/api/auth/me"

# Token inventado → 401 INVALID_TOKEN
curl.exe -s -i -H "Authorization: Bearer aaaa.bbbb.cccc" "$api/api/auth/me"

# El token por la URL NO vale → 401 AUTH_REQUIRED
curl.exe -s -i "$api/api/auth/me?token=$($sesion.data.token)"
```

Y en el navegador, con la sesión cerrada, `https://…/admin` debe redirigir a `/admin/login` sin mostrar nada del panel.

## Decisiones

| Decisión                                          | Motivo                                                                                                                                                                                                                               |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `bcryptjs` y no `bcrypt`                          | Sin compilación nativa: instala igual en Windows, en CI y en Render. Más lento que el módulo nativo, lo que con coste 10 es aceptable para un panel de pocas personas.                                                               |
| El panel es una **segunda página** (`admin.html`) | El sitio público queda **idéntico** (`index.html` y `main.jsx` no cambian) y no descarga ni el enrutador ni el código del panel. Vite sirve `/admin*` con `admin.html` en desarrollo y vista previa; en Vercel lo hace un `rewrite`. |
| `react-router-dom` solo en el panel               | Lo usa el panel (rutas anidadas y privadas). Se carga solo en `/admin`.                                                                                                                                                              |
| `manualChunks` en forma de función                | Con la forma de objeto el núcleo de React quedaba dentro del chunk de framer-motion y el panel lo descargaba entero (~43 kB gzip) solo para obtener React. El sitio público carga el mismo total de JavaScript que antes.            |
| Rol leído de la base de datos, no del token       | Un cambio de rol o la desactivación tienen efecto inmediato y el cliente no puede influir en su rol.                                                                                                                                 |
| Sin renovación de sesión ni cookie                | Ver [dónde se guarda el token](#dónde-se-guarda-el-token-en-el-navegador).                                                                                                                                                           |

## Limitaciones conocidas

1. **Recargar o cerrar la pestaña cierra la sesión** (decisión de seguridad).
2. **Sin revocación individual de tokens**: solo desactivar la cuenta o cambiar `JWT_SECRET`.
3. **Contadores del límite de intentos en memoria**: se reinician cuando Render suspende o reinicia el servicio (una sola instancia).
4. **La política de contraseñas no consulta filtraciones reales.**
5. **Sin recuperación de contraseña ni cambio de contraseña**: fuera del alcance de la etapa. Para cambiar la de un administrador hoy habría que desactivar la cuenta y crear otra con el comando.
6. **Sin doble factor.**
7. **Hosts compartidos**: si dos personas comparten IP (una oficina), cuentan juntas para el límite de intentos.

## Pendiente

- **Hecho en la etapa 5**: gestión de clientes, mensualidades, renovaciones y estadísticas dentro de `/admin`, con sus rutas montadas detrás de `requireAdmin` (ver [`panel-administrativo.md`](panel-administrativo.md)).
- **Sigue pendiente**: una pantalla (o comando) para desactivar administradores, y verificar en un entorno real (Atlas, Render, Vercel) los puntos «No verificado / No realizado» de la tabla de estado.
