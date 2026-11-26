# Panel de administración: clientes y mensualidades

Resultado de la etapa 5. Qué hace el panel, qué API usa, qué reglas aplica el backend y **cómo se comprobó cada cosa** (y qué no). El modelo de datos, las tarifas y la estrategia de concurrencia están en [`modelo-de-datos.md`](./modelo-de-datos.md); el acceso y las sesiones, en [`autenticacion.md`](./autenticacion.md).

## Qué es

Una pantalla privada (`/admin`) para que el equipo del gimnasio gestione **clientes y mensualidades** con datos reales de MongoDB. Es simple, rápida y práctica: nada de gráficos financieros ni de cifras de relleno.

| Pantalla (ruta)              | Para qué                                                                                                                                 |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `/admin/login`               | Acceso (etapa 4).                                                                                                                        |
| `/admin`                     | Resumen: clientes activos, mensualidades vigentes / por vencer / vencidas, clientes sin mensualidad y los 5 vencimientos más próximos.   |
| `/admin/clientes`            | Lista con búsqueda (nombre, documento o código), filtro activo/inactivo y paginación.                                                    |
| `/admin/clientes/nuevo`      | Alta de un cliente. El código lo genera el sistema y se muestra al terminar, listo para copiar.                                          |
| `/admin/clientes/:id`        | Ficha: datos (editables), activar / desactivar (con confirmación) e historial completo de mensualidades.                                 |
| `/admin/mensualidades`       | La **última** mensualidad de cada cliente activo, con filtros por estado y modalidad, búsqueda por cliente o código, orden y paginación. |
| `/admin/mensualidades/nueva` | Registrar o renovar: cliente → plan → **vista previa** (período, valor, estado) → confirmar.                                             |

- **Navegación propia** del panel (barra lateral en pantallas anchas, pestañas fijas abajo en las estrechas), separada de la del sitio público, con cabecera que muestra quién tiene la sesión y «Cerrar sesión».
- **Todas las rutas son privadas**: sin sesión no se monta nada y se lleva al acceso (y se vuelve a donde se quería ir tras entrar).
- **Estados que se ven de un vistazo**: Vigente, Por vencer, Vencida, Activo, Inactivo, Sin mensualidad. Cada etiqueta lleva su **texto** (el color nunca es la única señal).
- **Responsive**: por debajo de 1280 px las tablas se muestran como **tarjetas** (en dos columnas en tablet); no hay desbordamiento lateral (comprobado a 375 px en el recorrido manual).
- Carga con aviso, errores con «Reintentar», estados vacíos que dicen qué hacer, botones deshabilitados mientras se envía (un doble clic no duplica nada) y mensajes de éxito y error en español, sin trazas.
- Accesible: etiquetas enlazadas, errores asociados al campo (`aria-describedby`), anuncios para lectores de pantalla, «Saltar al contenido», foco al contenido al cambiar de pantalla, `prefers-reduced-motion` respetado.

## Lo que el frontend nunca hace

**No decide ninguna regla del negocio.** El estado, los días restantes, los importes, los períodos y los vencimientos los calcula el backend; el frontend solo les da forma de texto (`src/admin/lib/formato.js`, sin crear un `Date`: sin desfases de zona horaria).

Al confirmar una mensualidad **solo viajan tres datos**: `clienteId`, `modalidad` y `fechaInicio` (la que mostró la vista previa). Jamás un valor ni un vencimiento (una prueba lo exige con el cuerpo exacto de la solicitud).

## API (`/api/admin/*`)

Todo exige `Authorization: Bearer <token>` de un administrador **activo** (se comprueba en la base de datos en cada solicitud). Sin sesión, incluso una ruta inexistente bajo `/api/admin` responde 401: no se revela qué rutas hay. Formato de éxito `{ success, message, data }`; de error `{ success: false, message, code, details? }`.

| Método y ruta                                               | Descripción                                                                                                                                                                      |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /dashboard`                                            | Resumen real: `hoy`, `clientes {total, activos, inactivos}`, `mensualidades {vigentes, porVencer, vencidas, sinMensualidad}`, `proximosVencimientos` (5).                        |
| `GET /tarifas`                                              | Las tres tarifas `{ modalidad, nombre, duracionMeses, valor }`.                                                                                                                  |
| `GET /clientes?q&activo&orden&pagina&limite`                | Página de clientes, cada uno con el resumen de su última mensualidad. `orden`: `nombre_asc` (por defecto), `nombre_desc`, `recientes`.                                           |
| `POST /clientes`                                            | Alta `{ nombre, documento, telefono?, email? }`. Devuelve el cliente con su `codigoCliente`. 201. Sin teléfono el cliente no puede usar la consulta pública (el panel lo avisa). |
| `GET /clientes/:id`                                         | Un cliente con su última mensualidad.                                                                                                                                            |
| `PATCH /clientes/:id`                                       | Edita nombre, documento, teléfono o correo (al menos uno). El código y el estado **no** se pueden enviar.                                                                        |
| `PATCH /clientes/:id/estado`                                | `{ activo: true \| false }`. Idempotente. No borra nada.                                                                                                                         |
| `GET /clientes/:id/mensualidades`                           | El cliente y su historial completo (de la más reciente a la más antigua), con estado, `esUltima` y `enCurso`.                                                                    |
| `GET /mensualidades?q&estado&modalidad&orden&pagina&limite` | La última mensualidad de cada cliente **activo**. `estado`: `vigente`, `por_vencer`, `vencida`. `orden`: `vencimiento_asc` (por defecto), `vencimiento_desc`, `nombre_asc`.      |
| `GET /mensualidades/:id`                                    | Una mensualidad con su cliente resumido.                                                                                                                                         |
| `POST /mensualidades/previsualizar`                         | `{ clienteId, modalidad, fechaInicio?, tipo?: "registro" \| "renovacion" }`. Calcula y **no guarda**.                                                                            |
| `POST /mensualidades`                                       | **Registrar** `{ clienteId, modalidad, fechaInicio? }`. 201.                                                                                                                     |
| `POST /mensualidades/renovar`                               | **Renovar** `{ clienteId, modalidad, fechaInicio? }` (si se envía, debe ser la que marca la regla). 201.                                                                         |

- **Paginación** (`pagina` desde 1; `limite` por defecto 20, máximo 50): `data.paginacion = { pagina, limite, total, totalPaginas }`. Siempre en el servidor.
- **No existe ningún `DELETE`, ni `PATCH`/`PUT` de mensualidades**: lo registrado no se modifica ni se borra (405 con la cabecera `Allow`).
- **Códigos de error**: 400 `INVALID_ID`, `INVALID_JSON`; 401 `AUTH_REQUIRED`, `INVALID_TOKEN`, `TOKEN_EXPIRED`; 404 `CLIENT_NOT_FOUND`, `MEMBERSHIP_NOT_FOUND`; 405; 409 `DUPLICATE_KEY`, `CLIENT_INACTIVE`, `MEMBERSHIP_OVERLAP`, `MEMBERSHIP_CONFLICT`, `RENEWAL_OUTDATED`, `NO_PREVIOUS_MEMBERSHIP`; 413; 422 `VALIDATION_ERROR` (con `details` por campo); 429; 503.

## Seguridad

| Medida                                                                                                                                                                                                                                                            | Cómo se comprobó                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Todas las rutas detrás de autenticación + rol (el panel se monta con `requireAdmin`); fallan cerrado                                                                                                                                                              | Pruebas HTTP: 401 en cada ruta, token manipulado / sin firma / ajeno / caducado, token en la URL.      |
| Un administrador desactivado pierde el acceso en el acto                                                                                                                                                                                                          | Pruebas HTTP (réplicas) y contra MongoDB real.                                                         |
| Lista blanca de campos: lo no previsto se rechaza **por su nombre**                                                                                                                                                                                               | Pruebas por cada operación (`valor`, `codigoCliente`, `activo` al editar, `_id`, `rol`…).              |
| Parámetros de la URL en lista blanca; repetidos, desconocidos, con operadores (`?activo[$ne]=…`) → 422                                                                                                                                                            | Pruebas HTTP.                                                                                          |
| Identificadores validados (24 hex) antes de tocar la base de datos                                                                                                                                                                                                | Pruebas HTTP: 400 sin consulta.                                                                        |
| Sin inyección NoSQL: `sanitizeFilter` + `mongoose.trusted` solo con ids validados; las agregaciones (que **no** pasan por el saneado) solo reciben modalidad del catálogo, rangos `AAAA-MM-DD` y expresiones regulares construidas con letras y números escapados | Contrato de repositorios (réplica y MongoDB real) con entradas hostiles.                               |
| El texto de búsqueda nunca actúa como expresión regular ni como operador                                                                                                                                                                                          | Pruebas unitarias, de contrato y HTTP.                                                                 |
| El **documento** solo sale en el panel (clientes); jamás en listados de mensualidades ni en el resumen                                                                                                                                                            | Pruebas HTTP y contra MongoDB real.                                                                    |
| Sin `passwordHash` ni campos internos (`nombreBusqueda`, `secuencia`) en ninguna respuesta                                                                                                                                                                        | Presentadores con lista blanca; pruebas.                                                               |
| Precio y vencimiento los pone el backend; el formulario no puede enviarlos                                                                                                                                                                                        | Pruebas HTTP y de frontend (cuerpo exacto de la solicitud).                                            |
| Nunca se modifica ni se borra el historial ni sus importes                                                                                                                                                                                                        | Pruebas contra MongoDB real: el registro anterior queda **idéntico** (hasta `updatedAt`) tras renovar. |
| Protección frente a operaciones simultáneas                                                                                                                                                                                                                       | Ver [Concurrencia](./modelo-de-datos.md#concurrencia): barrera, MongoDB real, control negativo.        |
| Límite de solicitudes por IP, CORS con orígenes exactos, cuerpo máximo de 10 kB, `Cache-Control: no-store`                                                                                                                                                        | Heredado de las etapas 2 y 4; las pruebas HTTP del panel comprueban `no-store`, 413 y CORS.            |
| No se registran datos personales: el registro de solicitudes guarda solo método, ruta y estado                                                                                                                                                                    | Revisión del código y recorrido manual (registro del servidor).                                        |

## Verificación

Tres tipos de prueba, **que no se deben confundir** (qué demuestra cada uno y qué no):

| Tipo                        | Qué usa                                                                                                        | Qué demuestra                                                                                                                           | Qué NO demuestra                                                                 |
| --------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **Unitarias**               | Funciones puras, modelos validados sin base de datos, componentes de React con una API falsa.                  | Reglas de fechas y meses, tarifas, estados, validadores, formato, comportamiento de pantallas.                                          | Nada de lo que depende de MongoDB.                                               |
| **Con réplicas en memoria** | La aplicación Express real con repositorios en memoria que **imitan** la unicidad y las consultas de MongoDB.  | Rutas, permisos, validación, servicios y flujos completos por HTTP; la lógica de concurrencia con la unicidad simulada.                 | Que MongoDB se comporte igual: eso lo comprueban las pruebas del tipo siguiente. |
| **Contra MongoDB real**     | `npm run test:mongo`: un MongoDB 8.2.6 efímero (`mongodb-memory-server-core`) o la base de `MONGODB_URI_TEST`. | Índices únicos (incluido el parcial), agregaciones, búsqueda, orden, paginación, persistencia y renovaciones simultáneas **de verdad**. | Atlas M0: versión del servidor, límites de la capa gratuita y red.               |

Además de las pruebas, se hizo un **recorrido manual en el navegador** contra la API real y un MongoDB real efímero, y una **campaña de mutaciones** (se rompen reglas a propósito y se comprueba que alguna prueba lo detecta).

### Resultados de la última ejecución (25 de noviembre de 2026)

| Tipo                    | Qué se ejecutó                                                                                                                                                                                                                   | Pruebas | Resultado   |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------: | ----------- |
| **Unitarias**           | Backend (`cd backend; npm test`): fechas, tarifas, estados, validadores, modelos, búsqueda, configuración, seguridad HTTP sin almacenamiento…                                                                                    |     480 | todas pasan |
| **Unitarias**           | Frontend (`npm test` en la raíz, 21 archivos): pantallas con una API falsa, ganchos, formato, errores, parámetros de la URL                                                                                                      |     305 | todas pasan |
| **Réplicas en memoria** | Backend (`npm test`): panel por HTTP (77), acceso por HTTP (67), contrato de repositorios (46), concurrencia (20), servicios de acceso (26), de administradores (14) y de clientes (6), alta de administradores por comando (25) |     281 | todas pasan |
| **MongoDB real**        | `cd backend; npm run test:mongo` (MongoDB 8.2.6 efímero): contrato de repositorios (46), persistencia (24), panel por HTTP (16), concurrencia (8)                                                                                |      94 | todas pasan |

- `npm test` del backend informa **768** porque Node 20 ejecuta además 7 archivos auxiliares de `test/` como pruebas vacías (761 pruebas reales + 7). Las 4 suites de MongoDB real aparecen como omitidas en esa ejecución, a propósito.
- La concurrencia se repitió tres veces seguidas con cada tipo de prueba: 3 × 20/20 con réplicas y 3 × 8/8 contra MongoDB real.
- **Mutaciones: 61** (44 del backend y 17 del frontend), **todas detectadas al final**. La primera pasada (60) dejó **un superviviente**: quitar el cerrojo de `useEnvio`. Las pruebas de pantalla pasaban porque el botón deshabilitado ya frena el segundo clic; el cerrojo en sí no tenía prueba. Se añadió `useEnvio.test.jsx` y el mutante muere. El mutante 61 comprobó que la prueba corregida de `formato` sigue detectando un `Date`.

El **contrato de los repositorios** (`backend/test/contract/`) es una única suite que se ejecuta contra las réplicas y contra MongoDB real: si la réplica se desviara de MongoDB, el mismo caso fallaría en una de las dos. Ya sirvió: contra MongoDB real destapó que `$in` necesita `mongoose.trusted` con `sanitizeFilter`, algo que ninguna réplica podía ver.

### Cómo ejecutarlas

```powershell
# Todo lo que no necesita MongoDB (rápido, no descarga nada)
npm test                     # raíz: frontend (Vitest)
cd backend; npm test         # backend: unitarias + réplicas (las de MongoDB real se omiten solas)

# Contra un MongoDB real
cd backend; npm run test:mongo
```

`npm run test:mongo` usa `mongodb-memory-server-core` (devDependency): **la primera vez descarga el binario de MongoDB** (en este equipo fueron unos 780 MB de descarga y el binario ocupa 74 MB) a `~/.cache/mongodb-binaries`. Con `MONGODB_URI_TEST` definida (una base cuyo nombre contenga «test»: **se borran sus colecciones**) usa esa base en lugar del MongoDB efímero. `npm test` nunca descarga nada.

### Qué no está verificado

- **MongoDB Atlas** (ni su versión, ni los límites de M0, ni la red): ningún clúster está conectado a este repositorio.
- **Render y Vercel**: el panel no se ha desplegado. La CSP de `vercel.json` ya permite la API (`connect-src`), pero no se ha comprobado en producción.
- **El panel en dispositivos reales**: el recorrido se hizo en el navegador integrado (escritorio y emulación de 375 px), no en teléfonos.
- **Lectores de pantalla**: se cuidó la semántica y se probó con las herramientas de Testing Library, pero no con NVDA, VoiceOver ni TalkBack.
- **Carga y rendimiento**: no se midió con miles de clientes; el diseño (agregación en la base de datos, paginación, índices) está pensado para ello.

## Archivos

Backend (`backend/src/`): `config/tarifas.js`, `config/listados.js`, `utils/busqueda.js`, `utils/dateUtils.js` (`sumarMeses`, `calcularVencimiento`), `utils/membershipStatus.js` (`rangoDeVencimientoParaEstado`), `models/{Client,Membership}.js`, `validators/{listado,mensualidadOperacion}.validator.js`, `repositories/{client,membership}.repository.js`, `repositories/ids.js`, `presenters/panel.presenter.js`, `services/{cliente,mensualidad,dashboard}.service.js`, `services/panel.js`, `controllers/{clientes,mensualidades,dashboard}.controller.js`, `routes/admin.routes.js`.

Frontend (`src/admin/`): `AdminRoutes.jsx`, `components/` (armazón, etiquetas de estado, tabla responsive, paginación, estados, campos), `hooks/` (`useConsulta`, `useEnvio`, `useBusqueda`), `lib/` (`formato`, `errores`, `parametros`), `pages/` (resumen, clientes, ficha, alta, mensualidades, registrar/renovar), `testing/panel.jsx` (ayudantes de prueba).
