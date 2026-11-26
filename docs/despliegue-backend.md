# Despliegue del backend: MongoDB Atlas + Render (planes gratuitos)

Esta guía lleva la API de `backend/` a producción **sin pagar nada**. Los pasos que dependen de tus cuentas de Render y Vercel **no se han ejecutado todavía**.

> **Regla de oro:** si un panel te pide una tarjeta, un método de pago o cambiar a un plan de pago, **detente**. Nada de lo que sigue lo necesita.

## Estado de verificación

| Elemento                                                   | Estado                                                                                                                                                                                                 |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Servidor, `/api/health`, CORS, errores, límites, variables | Verificado con pruebas automáticas (`npm test`).                                                                                                                                                       |
| Fallo de MongoDB al arrancar                               | Verificado con el proceso real contra un puerto cerrado.                                                                                                                                               |
| Conexión con un clúster de Atlas real                      | Comprobada **desde un equipo local**, en solo lectura, el 26 de noviembre de 2026 (colecciones e índices correctos). **No** desde Render.                                                              |
| Despliegue en Render                                       | **No realizado**: requiere tu cuenta.                                                                                                                                                                  |
| Rangos de IP de salida de Render para servicios Free       | **No confirmado**: la documentación de Render no dice si el plan Free los muestra. Compruébalo en tu panel (paso 1.3).                                                                                 |
| Número de proxies delante del servicio en Render           | **No confirmado** en la documentación. Se verifica tras desplegar ([Verificar TRUST_PROXY](#verificar-trust_proxy)).                                                                                   |
| Autenticación de administradores (etapa 4)                 | Verificada con pruebas automáticas y a mano contra la app real **con administradores en memoria**. **No** contra Atlas ni Render: ver [`autenticacion.md`](./autenticacion.md#estado-de-verificación). |
| `JWT_SECRET` generado por Render (`generateValue`)         | **No comprobado**: la documentación de Render no precisa si el valor se conserva en sincronizaciones posteriores. Verifícalo tras el primer despliegue.                                                |
| URL real del servicio de Render (para el CSP de Vercel)    | **No confirmada**: `vercel.json` asume `https://forja-gym-api.onrender.com` (el nombre del servicio en `render.yaml`).                                                                                 |

## Arquitectura

```
Navegador ──HTTPS──▶ Vercel (frontend estático)
    │
    └─ HTTPS + CORS ─▶ Render Free (API Express) ──TLS──▶ MongoDB Atlas (Free, antes M0)
```

## Orden del primer despliegue

Render y Vercel despliegan desde GitHub, y **lo que llega a `main` se publica en Vercel de inmediato**. Para no publicar el frontend antes de que exista la API, y para que las pruebas no dejen registros permanentes en la base de la demo:

1. Sube el código a una rama aparte (`etapa-7`), no a `main`.
2. Crea el servicio de Render sobre esa rama, con una base de pruebas: **`forja-gym-e2e`**.
3. Crea en esa base un administrador de prueba y verifica la API.
4. Con la URL real de Render, ajusta `vercel.json`, `FRONTEND_URL` y `VITE_API_URL`.
5. Lleva los cambios a `main` y haz las pruebas desde el sitio publicado.
6. Al terminar, cambia en Render la rama a `main` y la base de `MONGODB_URI` a `forja-gym`.

Las mensualidades no se pueden borrar: por eso las pruebas van a `forja-gym-e2e`.

Para que subir la rama no cree una vista previa en Vercel, `vercel.json` la excluye (`git.deploymentEnabled`). La integración continua solo se ejecuta en `main` y en los _pull requests_ hacia `main`, y **no incluye las pruebas contra MongoDB**.

## Límites del plan gratuito

Datos leídos en la documentación oficial de Render y de Atlas el 24 de noviembre de 2026 (enlaces al final). Los planes cambian: revisa las páginas si pasa tiempo.

**Render Free**

- Se **suspende tras 15 minutos sin tráfico**. La primera petición posterior tarda **hasta un minuto** (arranque en frío).
- **750 horas gratuitas al mes por _workspace_** (no por servicio). Los servicios suspendidos no consumen horas.
- Sistema de archivos efímero, una sola instancia, sin shell.
- Render puede reiniciar un servicio Free en cualquier momento.
- Un tráfico saliente «inusualmente alto» (la documentación cita expresamente el acceso a una base de datos externa) puede suspender el servicio. Para una demo de portafolio no es un problema, pero conviene no hacer pruebas de carga.

**Atlas Free (antes M0)**

- 0,5 GB de datos, 500 conexiones simultáneas, 100 operaciones por segundo, 10 GB de entrada y 10 GB de salida por semana móvil, un clúster por proyecto.
- **Se pausa tras 30 días sin ninguna conexión** (se puede reanudar desde el panel).
- **No admite _private endpoints_ ni _VPC peering_**: la única barrera de red es la lista de IPs, y la otra, las credenciales.

---

## Parte 1 — MongoDB Atlas

Los nombres de los menús pueden variar ligeramente con el tiempo.

### 1.1 Cuenta y clúster

1. Crea una cuenta en [MongoDB Atlas](https://www.mongodb.com/cloud/atlas). El clúster gratuito no debería pedir tarjeta: si la pide, detente.
2. Crea un proyecto llamado `forja-gym`.
3. **Create a cluster → Free (M0)**. Proveedor **AWS**, región **N. Virginia (us-east-1)** (la más cercana a Render Virginia; si no se ofrece, elige la más próxima). Nombre: `forja-gym`.

### 1.2 Usuario de base de datos (mínimo privilegio)

En **Database Access → Add New Database User**:

1. Método: _Password_. Usuario: `forja-gym-api`.
2. Pulsa **Autogenerate Secure Password** y guárdala en tu gestor de contraseñas. Una contraseña solo con letras y números te ahorra codificar caracteres especiales en la URI.
3. En _Database User Privileges_ **no dejes** el rol por defecto (acceso a todas las bases ni `atlasAdmin`; tampoco `readWriteAnyDatabase`). Elige **Specific Privileges** y añade el rol integrado **`readWrite`** limitado a la base **`forja-gym`**. Mientras duren las pruebas del despliegue, añade otro `readWrite` sobre **`forja-gym-e2e`** y retíralo al terminar.
4. Si el formulario lo permite, restringe el usuario a tu clúster (_Restrict Access to Specific Clusters_).

La API solo necesita leer y escribir en su propia base. Si la contraseña se filtrara, el daño quedaría limitado a esa base. Si ya usas en tu equipo un usuario con más permisos, crea **otro** para Render.

`readWrite` basta también para que la API **cree sus colecciones y construya sus índices únicos al arrancar** (documento, código de cliente, correo…): ese rol incluye `createCollection` y `createIndex`. No hace falta ningún permiso más. Para ejecutar las pruebas de integración necesitarás añadirle `readWrite` sobre una segunda base de pruebas; ver [`backend/README.md`](../backend/README.md#pruebas-contra-un-mongodb-real).

### 1.3 Network Access (acceso por red)

**Atlas rechaza cualquier conexión desde una IP que no esté en su lista**, y en el plan gratuito no hay otra opción de red (sin _private endpoints_ ni _peering_). Render Free **no ofrece una IP propia y fija**: sus servicios salen por rangos de IP **compartidos por todos los servicios de la misma región**. Hay dos caminos.

| Opción                                        | Cómo                                                                                                                             | Riesgo                                                                                                                                                                                                                                                 |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **A. Rangos de salida de Render** (preferida) | En Render: tu servicio → **Connect → Outbound**. Copia cada rango CIDR y añádelo en Atlas (**Network Access → Add IP Address**). | Cierra Atlas al resto de internet, pero esos rangos los comparten otros clientes de Render en la región, y Render puede cambiarlos. Si un día la API deja de conectar con un error de _Network Access_, revisa que los rangos sigan siendo los mismos. |
| **B. `0.0.0.0/0`** (solo si A no es posible)  | Atlas → **Add IP Address → Allow Access from Anywhere**.                                                                         | **Cualquiera en internet puede intentar conectarse**: la contraseña pasa a ser la única barrera. Solo es aceptable con las medidas compensatorias de abajo.                                                                                            |

> ⚠️ **Pendiente de comprobar en tu panel:** la documentación de Render explica dónde ver los rangos (_Connect → Outbound_) pero **no aclara si los servicios del plan Free muestran esa pestaña**. Los _dedicated IPs_ (IP fija propia) sí son de pago (requieren un workspace Pro), y quedan **fuera** de esta guía. Los workspaces de Oregon creados antes del 23 de enero de 2022 tampoco usan rangos fijos.

**Orden recomendado:**

1. **Desarrollo local:** en Atlas, **Add Current IP Address** con caducidad (las entradas temporales admiten hasta 7 días).
2. **Crea el servicio en Render** (parte 2). El primer arranque **fallará** con `No se pudo conectar con MongoDB… Network Access`: es lo esperado, aún no hay IP autorizada.
3. Abre _Connect → Outbound_ en Render:
   - **Si aparecen rangos** → añádelos a Atlas (opción A). Render reinicia el servicio solo; si no, _Manual Deploy → Deploy latest commit_.
   - **Si no aparecen** → añade `0.0.0.0/0` con **caducidad** para validar que todo funciona, y **anota la fecha**: al vencer, la API dejará de conectar. Después decide si lo conviertes en permanente (opción B) con las medidas siguientes.

**Medidas compensatorias si usas `0.0.0.0/0` de forma permanente:**

1. Usuario dedicado con **`readWrite` solo sobre `forja-gym`** (paso 1.2). Nunca `atlasAdmin`.
2. Contraseña **aleatoria de 24 caracteres o más**, guardada solo en Render y en tu gestor de contraseñas. Nunca en el repositorio, en un chat ni en una captura.
3. TLS siempre activo: usa la cadena `mongodb+srv://` (Atlas no admite conexiones sin cifrar).
4. **No cargues datos personales reales.** Este es un proyecto de demostración: con datos ficticios, una filtración no daña a nadie.
5. Si sospechas que se filtró: _Database Access → Edit → nueva contraseña_ y actualiza `MONGODB_URI` en Render.
6. La API ya filtra las consultas (`sanitizeFilter`, `strictQuery`) y limita las solicitudes; ver [`backend/README.md`](../backend/README.md#seguridad-qué-hay-y-dónde).

### 1.4 Cadena de conexión

1. En Atlas: **Database → Connect → Drivers → Node.js**. Copia la cadena `mongodb+srv://…`.
2. Sustituye `<db_username>` y `<db_password>`, y añade el nombre de la base **justo antes del `?`**:

```
mongodb+srv://forja-gym-api:TU_CONTRASEÑA@cluster0.abcde.mongodb.net/forja-gym?retryWrites=true&w=majority
```

Para las pruebas del despliegue, la base de la cadena es `forja-gym-e2e` en vez de `forja-gym`.

3. Si la contraseña tiene caracteres especiales (`@ : / ? # [ ] % ! $ & ' ( ) * , ; =` o espacios) **deben ir codificados en `%XX`**. Lo más fácil es regenerarla solo con letras y números.
4. **Si falla el DNS** (`querySrv ECONNREFUSED`, `DNSHostNotFound`: algunas redes bloquean las consultas SRV): en el cuadro _Connect_ desactiva **SRV Connection String** y usa la cadena estándar `mongodb://…`, o prueba con un DNS público.

### 1.5 Probar en local antes de desplegar

```powershell
cd backend
npm install
Copy-Item .env.example .env
```

Pega tu cadena en `MONGODB_URI` dentro de `backend/.env` y ejecuta:

```powershell
npm run dev
```

Resultado esperado en la consola:

```
INFO  Iniciando Forja Gym API (development)…
INFO  MongoDB conectado (base de datos: forja-gym).
INFO  Colecciones e índices de MongoDB listos.
INFO  Escuchando en http://127.0.0.1:3000
```

```powershell
Invoke-RestMethod http://127.0.0.1:3000/api/health
```

Debe devolver `success: True` y `database: connected`. Si el servidor termina con un mensaje de error, la propia API explica la causa probable (IP no autorizada, credenciales, DNS, clúster pausado).

---

## Parte 2 — Render

Necesitas una cuenta de [Render](https://render.com) enlazada con tu GitHub y el repositorio ya subido.

### Opción A — Crear el servicio a mano (recomendada)

Es la vía que **no tiene por qué pedir un método de pago**. En **New → Web Service**, elige tu repositorio y rellena:

| Campo              | Valor                                              |
| ------------------ | -------------------------------------------------- |
| Name               | `forja-gym-api`                                    |
| Region             | **Virginia (US East)** (no se puede cambiar luego) |
| Branch             | `etapa-7` durante las pruebas; después `main`      |
| Root Directory     | `backend`                                          |
| Language / Runtime | Node                                               |
| Build Command      | `npm ci`                                           |
| Start Command      | `npm start`                                        |
| Instance Type      | **Free**                                           |
| Health Check Path  | `/api/health` (en _Advanced_)                      |
| Auto-Deploy        | On commit                                          |

**Variables de entorno** (_Environment_):

| Clave            | Valor                                  | Notas                                                                                         |
| ---------------- | -------------------------------------- | --------------------------------------------------------------------------------------------- |
| `NODE_VERSION`   | `24`                                   | La misma que `engines` en `backend/package.json` y que la CI.                                 |
| `NODE_ENV`       | `production`                           | Obligatoria. Desactiva las trazas en las respuestas de error.                                 |
| `FRONTEND_URL`   | `https://forja-gym-landing.vercel.app` | Origen exacto del frontend, sin barra final. Varios, separados por comas.                     |
| `MONGODB_URI`    | tu cadena de Atlas (parte 1.4)         | **Secreto.** Solo se escribe aquí, nunca en el repositorio.                                   |
| `JWT_SECRET`     | un valor aleatorio de 64 caracteres    | **Secreto.** Firma las sesiones de los administradores. Distinto del de tu equipo. Ver abajo. |
| `JWT_EXPIRES_IN` | `2h` (opcional)                        | Duración de la sesión (`1m`–`24h`). Por defecto `2h`.                                         |

**Genera `JWT_SECRET`** en tu equipo y pégalo en Render (no lo escribas en ningún archivo del repositorio):

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

El servidor **no arranca** si falta, es corto (< 43 caracteres), repetitivo o conserva el marcador de la plantilla. Cambiarlo cierra todas las sesiones abiertas. También son opcionales `LOGIN_RATE_LIMIT_MAX` (10) y `LOGIN_RATE_LIMIT_WINDOW_MS` (15 min): el límite de intentos fallidos de inicio de sesión por IP; y `PUBLIC_LOOKUP_RATE_LIMIT_MAX` (30) y `PUBLIC_LOOKUP_RATE_LIMIT_WINDOW_MS` (15 min): el límite de la consulta pública de mensualidad por IP (cuentan todas las consultas). Los valores por defecto ya son los decididos: no hace falta definirlas en Render.

**No definas `PORT`**: Render lo inyecta (10000) y el servidor ya escucha en `0.0.0.0`, como exige Render.

> **Sobre `NODE_VERSION`:** la documentación de Render admite versiones completas y rangos de _semver_, pero no menciona de forma explícita que baste el número mayor (`24`). Si el despliegue falla por la versión de Node, usa una completa: `24.22.1` era la predeterminada de Render según su documentación el 24 de noviembre de 2026. El backend declara Node 24.

### Opción B — Blueprint (`render.yaml`)

El archivo [`render.yaml`](../render.yaml) de la raíz describe el mismo servicio. Desde **New → Blueprint**, Render lo lee y te pide `MONGODB_URI` (está marcada `sync: false`, así que su valor no está en el archivo). `JWT_SECRET` lleva `generateValue: true`: Render crea un valor aleatorio (base64, 256 bits) si la variable no existe, y se queda solo en su panel. **Comprueba tras el primer despliegue** que existe en _Environment_ y que **no cambia** al sincronizar de nuevo el Blueprint: la documentación de Render no lo aclara (si cambiara, solo se cerrarían las sesiones abiertas).

> ⚠️ Un Blueprint **sin `plan` explícito usa un plan de pago**; `render.yaml` ya fija `plan: free`. Además, algunos usuarios han reportado que Render pide un método de pago al crear Blueprints incluso solo con servicios gratuitos. **La documentación oficial no lo aclara.** Si te lo pide, **cancela y usa la opción A**.

### Después del primer despliegue

Marca cada punto cuando lo compruebes (sustituye `<servicio>` por la URL que te da Render):

1. **Logs** (pestaña _Logs_): aparecen `MongoDB conectado…`, `Colecciones e índices de MongoDB listos.` y `Escuchando en http://0.0.0.0:10000`. En Atlas (_Browse Collections_) verás las colecciones `clientes`, `mensualidades` y `administradores`, vacías y con sus índices.
2. **Salud:**

   ```powershell
   Invoke-RestMethod https://<servicio>.onrender.com/api/health
   ```

   Debe devolver `database: connected`. La primera vez puede tardar hasta un minuto (arranque en frío).

3. **Ruta inexistente:** `https://<servicio>.onrender.com/api/nada` responde `404` en JSON.
4. **CORS correcto:** añade temporalmente `,http://localhost:5173` a `FRONTEND_URL` en Render, ejecuta `npm run dev` en la raíz del repositorio, abre `http://localhost:5173` y en su consola del navegador ejecuta:

   ```js
   fetch("https://<servicio>.onrender.com/api/health")
     .then((r) => r.json())
     .then(console.log);
   ```

   Debe imprimir el JSON. (Hazlo desde el frontend local: el CSP del sitio de Vercel solo deja llamar a la URL escrita en `vercel.json`, y la versión anterior del sitio no permite ninguna; ver la parte 3.)

5. **CORS restrictivo:** abre cualquier otra web (por ejemplo `https://example.com`), ejecuta el mismo `fetch` en su consola y comprueba que el navegador lo **bloquea** («blocked by CORS policy»).
6. Quita `,http://localhost:5173` de `FRONTEND_URL` si no quieres dejarlo.
7. **Primer administrador:** desde tu equipo, con tu IP autorizada en Atlas, `cd backend` y `npm run admin:create` (pide nombre, correo y contraseña **oculta**). El comando usa la base de `MONGODB_URI` de `backend/.env`: para crear el administrador de prueba, cambia ahí el nombre de la base a `forja-gym-e2e` y **devuélvelo a `forja-gym` al terminar** (editar el archivo evita que la cadena quede en el historial de la terminal). Después, [prueba el inicio de sesión y `GET /api/auth/me`](./autenticacion.md#probar-get-apiauthme-a-mano). Detalles y garantías: [`autenticacion.md`](./autenticacion.md#crear-el-primer-administrador).

### Verificar TRUST_PROXY

El límite de solicitudes cuenta por IP. Si `TRUST_PROXY` no coincide con el número real de proxies de Render, todos los clientes compartirían un único contador. La documentación de Render no indica ese número, así que se comprueba **una vez** tras desplegar, sin necesidad de endpoints extra:

1. Desde tu equipo, pide una ruta inexistente varias veces y mira las cabeceras (cuentan para el límite):

   ```powershell
   1..3 | ForEach-Object { curl.exe -s -i https://<servicio>.onrender.com/api/nada | Select-String -Pattern "^ratelimit:" }
   ```

   Verás algo como `ratelimit: limit=300, remaining=297, reset=...`.

2. **Desde otra red distinta** (el móvil con datos, no con tu Wi-Fi) repite una sola petición y mira `remaining`:
   - **≈ 299** → cada cliente tiene su contador. `TRUST_PROXY=1` es correcto. ✅
   - **≈ 296** (sigue la cuenta de tu equipo) → el contador se comparte: hay más proxies de los previstos. Define `TRUST_PROXY=2` en Render y repite la prueba.

Nunca uses `TRUST_PROXY=true`: permitiría falsificar la IP y esquivar el límite.

---

## Parte 3 — Conectar el frontend

Desde la etapa 4 el panel de administración (`/admin`) llama a esta API, y desde la etapa 6 también lo hace la **consulta pública de mensualidad** de la página principal (`POST /api/public/consulta-mensualidad`, sin sesión): usa la misma `VITE_API_URL`, el mismo `connect-src` y el mismo `FRONTEND_URL` de abajo. Lo que hay hecho y lo que **debes confirmar tú**:

- **CSP de Vercel.** [`vercel.json`](../vercel.json) declara `connect-src 'self' https://forja-gym-api.onrender.com`: un único origen, sin comodines. ⚠️ **Es la URL que Render asigna por defecto al servicio `forja-gym-api`; no está confirmada.** Si tu URL real es otra, el navegador bloqueará la API hasta que cambies **a la vez** el `connect-src` de `vercel.json` y `VITE_API_URL` en Vercel.
- **URL de la API.** La variable pública `VITE_API_URL` en Vercel (_Settings → Environment Variables_; no es secreta: ver el aviso de `.env.example` de la raíz sobre `VITE_`). **Hay que volver a desplegar** para que se incruste en el bundle. Solo se admite `http://` para `localhost`.
- **Versión de Node.** El `package.json` de la raíz declara `engines.node: 24.x`, que en Vercel manda sobre el ajuste _Node.js Version_ del proyecto.
- **Rutas del panel.** `vercel.json` reescribe `/admin` y `/admin/…` a `admin.html` (el panel es una segunda página) y envía `X-Robots-Tag: noindex`. **No verificado en un despliegue real de Vercel.**
- **Arranque en frío.** La primera consulta tras 15 minutos de inactividad tarda hasta un minuto: la pantalla de acceso avisa («el servidor puede tardar hasta un minuto en despertar») pasados 6 s de espera, y el tiempo límite de la petición es de 70 s.
- **Origen exacto.** `FRONTEND_URL` debe coincidir con el origen real. Un dominio propio o los despliegues de _preview_ de Vercel (`…-git-…vercel.app`) **no están permitidos** hasta que los añadas.
- **Consulta pública (etapa 6).** Hecha y verificada **solo en local** (ver [`consulta-publica.md`](consulta-publica.md#verificación)): ni la API ni la página de Vercel con este código se han desplegado. Tras desplegar, comprueba desde la página real que una consulta con el documento y los 4 dígitos de un cliente **de prueba** responde, que con otros dígitos no y que, al agotar el cupo (30 consultas), aparece el aviso de límite. Es un proyecto demostrativo: antes de usarlo con datos de personas reales, lee el [riesgo](consulta-publica.md#riesgo-que-conviene-conocer) y la [revisión frente a la Ley 1581](consulta-publica.md#datos-personales-ley-1581-de-2012). El límite cuenta por IP: si todo el tráfico llegara con la misma IP (un `TRUST_PROXY` incorrecto), lo agotaría una sola persona.

---

## Solución de problemas

| Síntoma                                                                                     | Causa probable                                                                                                                                                                                                         | Qué hacer                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Configuración inválida del servidor: …`                                                    | Falta una variable o tiene un valor inválido.                                                                                                                                                                          | El mensaje lista **todas** las incorrectas. Corrígelas en _Environment_ (Render) o en `backend/.env` (local).                                                               |
| `No se pudo conectar con MongoDB… Network Access`                                           | La IP de Render (o la tuya) no está en la lista de Atlas, o el clúster está pausado.                                                                                                                                   | Parte 1.3. Comprueba en Atlas que el clúster no esté en pausa (_Resume_).                                                                                                   |
| `Autenticación fallida`                                                                     | Usuario o contraseña incorrectos, o contraseña con caracteres especiales sin codificar.                                                                                                                                | Regenera la contraseña solo con letras y números y actualiza `MONGODB_URI`.                                                                                                 |
| `No se pudieron preparar las colecciones e índices` + «permisos»                            | El usuario de la base de datos no puede crear colecciones o índices.                                                                                                                                                   | Dale el rol `readWrite` sobre la base `forja-gym` (paso 1.2), no un rol de solo lectura.                                                                                    |
| `No se pudieron preparar las colecciones e índices` + «datos duplicados»                    | La base ya contiene datos que impiden un índice único (p. ej. dos clientes con el mismo documento).                                                                                                                    | Corrige o elimina los duplicados que indica el mensaje (colección e índice). El valor duplicado no se muestra a propósito.                                                  |
| `No se pudo resolver el host del clúster (DNS)` / `querySrv`                                | Clúster pausado o eliminado; o tu red bloquea las consultas SRV.                                                                                                                                                       | Reanuda el clúster. En local, usa la cadena estándar `mongodb://` (parte 1.4).                                                                                              |
| `/api/health` → `503` con `database: disconnected`                                          | MongoDB dejó de estar disponible con el servidor en marcha.                                                                                                                                                            | Revisa Atlas. El driver se reconecta solo; si dura más de 60 s, Render reinicia la instancia.                                                                               |
| El navegador dice «blocked by CORS policy»                                                  | El origen no coincide **exactamente** con `FRONTEND_URL` (`http`/`https`, subdominio, puerto).                                                                                                                         | Corrige `FRONTEND_URL`. Recuerda que los _previews_ de Vercel no están permitidos.                                                                                          |
| `429 RATE_LIMITED`                                                                          | Demasiadas solicitudes desde la misma IP, o contador compartido por un `TRUST_PROXY` incorrecto.                                                                                                                       | Espera el tiempo de `Retry-After`. Si ocurre con un solo usuario, revisa [Verificar TRUST_PROXY](#verificar-trust_proxy).                                                   |
| La primera petición tarda ~1 min, o Render muestra una página de carga                      | El servicio Free estaba suspendido por inactividad (arranque en frío).                                                                                                                                                 | Espera y reintenta. No tiene solución en el plan gratuito y no se usan _pings_ para evitarlo.                                                                               |
| Tras semanas sin usarse, la API no arranca y el log habla de DNS/`querySrv`                 | Atlas pausó el clúster tras 30 días sin conexiones.                                                                                                                                                                    | En Atlas, pulsa **Resume** en el clúster. Render lo reintentará al reiniciar.                                                                                               |
| `JWT_SECRET: obligatoria` / `es demasiado corta` / `poca variedad` / `marcador de posición` | Falta el secreto de las sesiones o no cumple los requisitos.                                                                                                                                                           | Genera uno con el comando de [`.env.example`](../backend/.env.example) y ponlo en `backend/.env` o en _Environment_ de Render.                                              |
| El panel muestra «El servidor tardó…» o «No se pudo conectar con el servidor»               | CORS (el origen del frontend no está en `FRONTEND_URL`), **CSP de Vercel** (la URL de la API no coincide con el `connect-src` de `vercel.json`), `VITE_API_URL` mal puesta o sin volver a desplegar, o la API dormida. | Abre las herramientas del navegador (consola y red): un error de CSP o CORS aparece ahí con el motivo. Revisa [`autenticacion.md`](./autenticacion.md#csp-y-url-de-la-api). |
| El panel dice «La conexión con el servidor no está configurada»                             | `VITE_API_URL` no está definida (o es `http://` hacia un host que no es `localhost`).                                                                                                                                  | Defínela en Vercel (o en `.env.local` en local) y vuelve a desplegar.                                                                                                       |
| Iniciar sesión da siempre «Correo o contraseña incorrectos»                                 | Credenciales erróneas, cuenta desactivada (`activo: false`) o la cuenta no existe en **esa** base de datos. Por seguridad el mensaje es el mismo en los tres casos.                                                    | Comprueba el documento en Atlas (_Browse Collections → administradores_). Si no hay ninguno, crea uno con `npm run admin:create`.                                           |
| `429` al iniciar sesión («Demasiados intentos»)                                             | Más de 10 intentos fallidos desde esa IP en 15 minutos.                                                                                                                                                                | Espera el tiempo que indica la pantalla. Con un `TRUST_PROXY` mal puesto podrían compartir contador varios usuarios: ver [Verificar TRUST_PROXY](#verificar-trust_proxy).   |
| `npm run admin:create` dice que necesita una terminal interactiva                           | Se ejecutó con una tubería, una redirección o desde un proceso sin terminal.                                                                                                                                           | Ejecútalo a mano en PowerShell o Windows Terminal. La contraseña **no** se admite por otra vía, a propósito.                                                                |
| `/admin` da 404 en Vercel                                                                   | No se aplicó el `rewrite` de `vercel.json` (¿desplegaste desde otra rama o sin ese archivo?).                                                                                                                          | Comprueba que `vercel.json` y `admin.html` están en el despliegue.                                                                                                          |
| Local: `El puerto 3000 ya está en uso`                                                      | Otro proceso usa ese puerto.                                                                                                                                                                                           | Cierra el otro proceso o cambia `PORT` en `backend/.env`.                                                                                                                   |
| Local: Windows pregunta si permites el acceso a Node.js                                     | El servidor escucha en `0.0.0.0` (visible en tu red).                                                                                                                                                                  | Define `HOST=127.0.0.1` en `backend/.env` (la plantilla ya lo trae).                                                                                                        |

## Riesgos y limitaciones conocidos

1. **Sin IP fija en el plan gratuito.** Atlas solo puede restringirse a los rangos _compartidos_ de Render (si el plan Free los expone) o quedar abierto con `0.0.0.0/0`. En ambos casos las credenciales son la barrera principal.
2. **Atlas pausa el clúster a los 30 días sin conexiones.** Un portafolio sin visitas puede quedarse sin base de datos hasta que reanudes el clúster a mano. No se usan _pings_ artificiales para evitarlo.
3. **Arranque en frío de Render** (hasta un minuto) y reinicios posibles en cualquier momento.
4. **750 horas al mes por _workspace_**, compartidas por todos tus servicios Free.
5. **Contadores del límite de solicitudes en memoria**: se reinician al suspenderse o reiniciarse el servicio. Basta para una sola instancia.
6. **`TRUST_PROXY` sin verificar en Render** (ver arriba).
7. **El CSP de Vercel asume la URL de Render** (`https://forja-gym-api.onrender.com`). Si la real es otra, el navegador bloquea la API hasta corregir `vercel.json` y `VITE_API_URL`.
8. **Las sesiones no sobreviven a una recarga** y un token robado vale hasta que caduque (2 h) salvo que se desactive la cuenta o se cambie `JWT_SECRET` ([detalle](./autenticacion.md#estrategia-de-jwt)).
9. **Node 24 en todos los entornos** (`.nvmrc`, `engines`, CI, Render y Vercel). Con una versión anterior en tu equipo, `npm` avisa con `EBADENGINE`.

## Referencias

- Render: [Deploy for Free](https://render.com/docs/free) · [Outbound IP addresses](https://render.com/docs/outbound-ip-addresses) · [Dedicated IPs](https://render.com/docs/dedicated-ips) · [Health checks](https://render.com/docs/health-checks) · [Setting your Node.js version](https://render.com/docs/node-version) · [Web services](https://render.com/docs/web-services) · [Blueprint spec](https://render.com/docs/blueprint-spec) · [Errores 502 y `keepAliveTimeout`](https://render.com/tutorials/when-deploys-go-wrong/runtime-errors)
- Atlas: [Límites del clúster gratuito](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) · [IP access list](https://www.mongodb.com/docs/atlas/security/ip-access-list/) · [Usuarios de base de datos](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/) · [Solución de problemas de conexión](https://www.mongodb.com/docs/atlas/troubleshoot-connection/)
