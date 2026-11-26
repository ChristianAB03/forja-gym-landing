# Forja Gym — web y gestión de mensualidades (demostración)

Aplicación completa para un gimnasio **ficticio**: página pública, consulta de
mensualidad sin cuenta y panel privado de administración. Es una pieza de
portafolio.

> **Proyecto de demostración.** Forja Gym Fitness Center no existe. La marca, la
> dirección y el contacto son inventados, no se procesan pagos y no deben
> cargarse datos de personas reales. Ver [SECURITY.md](SECURITY.md).

**Demo en vivo:** pendiente. Este código todavía no está desplegado; la dirección
<https://forja-gym-landing.vercel.app/> muestra aún la versión anterior (solo la
página de presentación).

## Objetivo

Resolver el ciclo básico de un gimnasio de barrio sin servicios de pago:

- quien quiere informarse ve horarios y contacto;
- quien ya es cliente consulta cuándo vence su mensualidad sin crear una cuenta;
- quien administra registra clientes, cobra mensualidades y las renueva sin
  perder el historial.

## Funcionalidades

**Página pública**

- Presentación, horarios con el estado «abierto ahora» en hora de Colombia, y
  contacto con mapa.
- Consulta de mensualidad con el documento y los últimos 4 dígitos del teléfono
  registrado. Muestra lo mínimo: nombre abreviado, estado, vencimiento, días
  restantes, plan y valor de renovación.

**Panel de administración** (`/admin`)

- Acceso con correo y contraseña; las cuentas se crean solo desde una terminal.
- Resumen: clientes activos y mensualidades vigentes, por vencer y vencidas.
- Clientes: alta, búsqueda, filtros, paginación, edición, activar y desactivar.
- Mensualidades: registrar y renovar con vista previa, e historial completo.
- No se borra nada: los clientes se desactivan y las mensualidades no se
  modifican.

**Reglas principales**

| Plan      | Duración           | Valor    |
| --------- | ------------------ | -------- |
| Mensual   | 1 mes calendario   | $70.000  |
| Semestral | 6 meses calendario | $350.000 |
| Anual     | 12 meses           | $700.000 |

El estado se calcula con la fecha de Bogotá: _vigente_ (más de 5 días), _por
vencer_ (de 0 a 5) o _vencida_.

## Capturas

Pendientes: se harán sobre la versión desplegada y con datos ficticios.

## Tecnologías

| Parte    | Tecnologías                                                            |
| -------- | ---------------------------------------------------------------------- |
| Frontend | React 18 · Vite 6 · Tailwind CSS 4 · Framer Motion 11 · React Router 7 |
| Backend  | Node.js 24 · Express 5 · Mongoose 9 · JWT (`jose`) · bcrypt · Helmet   |
| Datos    | MongoDB Atlas (clúster gratuito)                                       |
| Pruebas  | Vitest y Testing Library · `node:test` · MongoDB efímero para pruebas  |
| Hosting  | Vercel (frontend) y Render (API), ambos en plan gratuito               |
| CI       | GitHub Actions: formato, lint, pruebas y build                         |

## Arquitectura

```
Navegador ──▶ Vercel: página pública (index.html) y panel (admin.html)
    │
    └── HTTPS + CORS ──▶ Render: API Express ── TLS ──▶ MongoDB Atlas
                          /api/health
                          /api/public/…   sin sesión, solo lectura
                          /api/auth/…     inicio de sesión
                          /api/admin/…    sesión de administrador
```

- El panel es una **segunda página**: la web pública no descarga su código.
- Las reglas de dinero, fechas y estados viven **solo en el backend**.
- Tres colecciones: `clientes`, `mensualidades` y `administradores`.

```
src/              Frontend: página pública y, en src/admin/, el panel
backend/src/      API: rutas → controladores → servicios → repositorios → modelos
backend/scripts/  Alta de administradores y pruebas contra MongoDB
docs/             Documentación técnica
```

## Instalación local

Necesitas **Node.js 24** (ver `.nvmrc`) y una base de datos MongoDB (un clúster
gratuito de Atlas sirve; ver la [guía](docs/despliegue-backend.md#parte-1--mongodb-atlas)).
Los comandos son de PowerShell.

**1. API**

```powershell
cd backend
npm ci
Copy-Item .env.example .env
```

En `backend/.env` pon tu `MONGODB_URI` y un `JWT_SECRET` aleatorio, que puedes
generar así:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Crea el primer administrador (la contraseña se escribe en la terminal, oculta) y
arranca:

```powershell
npm run admin:create
```

```powershell
npm run dev
```

**2. Frontend**, en otra terminal y desde la raíz:

```powershell
npm ci
Copy-Item .env.example .env
```

```powershell
npm run dev
```

La web queda en <http://localhost:5173> y el panel en
<http://localhost:5173/admin>.

## Variables de entorno

- **Frontend:** `VITE_API_URL`, la dirección de la API. Toda variable `VITE_` es
  **pública**: nunca pongas secretos en ellas. Plantilla: [`.env.example`](.env.example).
- **Backend:** `NODE_ENV`, `MONGODB_URI`, `FRONTEND_URL` y `JWT_SECRET` son
  obligatorias. Tabla completa en
  [`backend/README.md`](backend/README.md#variables-de-entorno) y plantilla en
  [`backend/.env.example`](backend/.env.example).

Los archivos `.env` están ignorados por Git.

## Scripts y pruebas

| Dónde     | Comando                | Qué hace                                                                       |
| --------- | ---------------------- | ------------------------------------------------------------------------------ |
| Raíz      | `npm run dev`          | Frontend en desarrollo                                                         |
| Raíz      | `npm run build`        | Build de producción                                                            |
| Raíz      | `npm test`             | Pruebas del frontend                                                           |
| Raíz      | `npm run lint`         | ESLint de frontend y backend                                                   |
| Raíz      | `npm run format:check` | Prettier                                                                       |
| `backend` | `npm test`             | Pruebas sin MongoDB                                                            |
| `backend` | `npm run test:mongo`   | Pruebas contra un MongoDB real y efímero (la primera vez descarga unos 780 MB) |

## Despliegue

Paso a paso, con planes gratuitos: [`docs/despliegue-backend.md`](docs/despliegue-backend.md).

## Limitaciones conocidas

- La consulta pública usa dos datos que **no prueban identidad**; sin teléfono
  registrado no se puede consultar.
- Los contadores del límite de solicitudes viven en memoria y se reinician con el
  servicio.
- Al recargar el panel hay que volver a iniciar sesión (el token solo está en
  memoria).
- No hay pantalla para gestionar administradores, ni forma de anular una
  mensualidad registrada.
- Render suspende el servicio tras 15 minutos sin tráfico: la primera petición
  tarda cerca de un minuto.
- Atlas pausa un clúster gratuito tras 30 días sin conexiones y hay que
  reanudarlo a mano.
- No hay pagos en línea.
- La integración continua **no ejecuta las pruebas contra MongoDB**
  (`npm run test:mongo`): hay que ejecutarlas en local antes de publicar cambios
  del backend.

## Documentación

- [API y backend](backend/README.md)
- [Modelo de datos y reglas](docs/modelo-de-datos.md)
- [Autenticación](docs/autenticacion.md)
- [Panel de administración](docs/panel-administrativo.md)
- [Consulta pública](docs/consulta-publica.md)
- [Despliegue](docs/despliegue-backend.md)
- [Sistema de diseño](docs/design-system.md)
- [Seguridad](SECURITY.md)

## Contenido, créditos y licencia

- **Marca y datos de contacto:** ficticios.
- **Fotografías:** [Unsplash](https://unsplash.com/license), por enlace directo.
- **Tipografías:** [Archivo](https://fonts.google.com/specimen/Archivo) y
  [Big Shoulders Display](https://fonts.google.com/specimen/Big+Shoulders+Display)
  (SIL Open Font License).
- **Iconos:** [Lucide](https://lucide.dev) (ISC).
- **Mapa:** [OpenStreetMap](https://www.openstreetmap.org/copyright).

Código bajo [MIT](LICENSE). El contenido visual tiene sus propias licencias.
