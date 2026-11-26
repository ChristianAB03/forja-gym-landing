# Política de seguridad

## Qué es este proyecto

Una **demostración de portafolio** para un gimnasio **ficticio** (Forja Gym
Fitness Center): página pública, consulta de mensualidad, panel de
administración y una API con base de datos.

No la usa un negocio real. **No cargues datos de personas reales**: usa siempre
datos inventados. No se ha hecho una auditoría de seguridad externa ni se afirma
el cumplimiento de ninguna norma.

## Datos que se guardan

En MongoDB, solo lo que escribe quien administra:

| Colección         | Datos                                                                              |
| ----------------- | ---------------------------------------------------------------------------------- |
| `clientes`        | Nombre, documento y, opcionalmente, teléfono y correo; código interno y estado     |
| `mensualidades`   | Plan, fechas y valores cobrados                                                    |
| `administradores` | Nombre, correo, rol, estado y el **hash bcrypt** de la contraseña (nunca el texto) |

El navegador no guarda nada: ni cookies ni `localStorage` ni analítica. La sesión
del administrador vive solo en memoria y se pierde al recargar.

## Medidas aplicadas

- **Panel:** todas las rutas de `/api/admin` exigen un token JWT (HS256, con
  emisor, audiencia y caducidad) y comprueban en la base de datos que la cuenta
  siga activa y tenga rol de administrador.
- **Cuentas:** no hay registro por internet; se crean desde una terminal, con
  contraseñas de al menos 12 caracteres.
- **Límites por IP cada 15 minutos:** 30 consultas públicas, 10 inicios de sesión
  fallidos y 300 solicitudes en general. Los contadores viven en memoria.
- **Consulta pública:** solo lectura, pide documento y 4 dígitos del teléfono,
  responde lo mínimo y da la misma respuesta en todos los casos sin resultado.
- **Navegador y red:** CORS con orígenes exactos, Helmet en la API y una CSP en
  el frontend.
- **Registros y errores:** sin cuerpos, cabeceras ni parámetros de consulta; las
  credenciales se ocultan y las respuestas de error no revelan detalles internos
  en producción.
- **Entradas:** validación estricta y filtros de Mongoose contra operadores
  inyectados.

Detalle y forma de comprobarlo: [autenticación](docs/autenticacion.md),
[panel](docs/panel-administrativo.md#seguridad) y
[consulta pública](docs/consulta-publica.md#seguridad-y-privacidad).

## Límites que conviene conocer

- El documento y los 4 dígitos **no son secretos fuertes**: quien conozca ambos
  puede ver el estado de esa mensualidad. Además, solo hay 10.000 combinaciones
  de 4 dígitos: con tiempo se pueden adivinar
  ([riesgo](docs/consulta-publica.md#riesgo-que-conviene-conocer)).
- No hay límite de intentos por documento ni verificación anti-automatización.
- No hay lista de tokens revocados: para cortar una sesión se desactiva la cuenta
  o se cambia `JWT_SECRET`.
- No hay un registro de auditoría de las acciones del panel.
- Antes de usarlo con datos reales habría que revisar la
  [Ley 1581 de 2012](docs/consulta-publica.md#datos-personales-ley-1581-de-2012).

## Servicios de terceros

- **Vercel**, **Render** y **MongoDB Atlas** alojan el frontend, la API y la base
  de datos, probablemente fuera de Colombia.
- El navegador carga **Google Fonts**, imágenes de **Unsplash** y un mapa de
  **OpenStreetMap**; esos servicios reciben la dirección IP de quien visita.

Los enlaces de contacto no apuntan a cuentas ni números reales mientras
`brand.demo` sea `true` en `src/data/site.js`.

## Secretos

`MONGODB_URI` y `JWT_SECRET` van solo en `backend/.env` (ignorado por Git) y en
el panel de Render, con un `JWT_SECRET` distinto en cada entorno. Las plantillas
`.env.example` solo llevan marcadores de posición.

**`VITE_*` no es un mecanismo de secretos:** esas variables se incrustan en el
bundle público.

Si una credencial se filtra, cámbiala (contraseña en Atlas, `JWT_SECRET` en
Render): borrarla del repositorio no basta.

## Reportar un problema

Abre un _issue_ en el repositorio con la descripción y cómo reproducirlo, **sin
incluir credenciales ni datos personales**.
