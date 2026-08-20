# Política de seguridad

## Qué es este proyecto

Una landing page de **demostración** para un gimnasio **ficticio** (Forja Gym
Fitness Center). Es una pieza de portafolio: no hay negocio detrás, no hay
backend y no se procesa ningún dato real.

## Alcance

Es un sitio estático. No tiene servidor, base de datos, autenticación ni
almacenamiento persistente. Todo ocurre en el navegador.

### Lo que parece funcional pero no lo es

Estas pantallas son maquetas navegables. **Ninguna procesa datos reales:**

| Pantalla                               | Qué hace en realidad                                                       |
| -------------------------------------- | -------------------------------------------------------------------------- |
| Pagos (Nequi, Daviplata, PSE, tarjeta) | No pide ni transmite datos financieros. Solo cambia de estado en pantalla. |
| Inscripción y reservas                 | Los formularios no envían nada a ningún sitio.                             |
| Portal del cliente                     | Datos de muestra fijos en el código. No hay sesión ni login.               |
| Tienda                                 | Carrito en memoria. No hay pasarela ni inventario.                         |
| Diagnóstico corporal                   | Cálculo local en el navegador. No guarda ni transmite nada.                |

Un aviso permanente en la parte superior del sitio lo advierte al visitante.

## Datos personales

**No se recoge ninguno.** Los formularios no tienen destino: los valores viven
en el estado de React y se pierden al recargar. No hay cookies, ni analítica,
ni almacenamiento local, ni rastreadores de terceros.

Todos los datos de contacto del sitio son ficticios: el correo usa el dominio
`example.com` (reservado por la IANA para documentación) y los enlaces de
WhatsApp e Instagram no apuntan a ninguna cuenta ni número reales mientras
`brand.demo` sea `true` en `src/data/site.js`.

## Recursos de terceros

- **Google Fonts** — hoja de estilos y tipografías.
- **Unsplash** — imágenes por enlace directo.
- **OpenStreetMap** — mapa embebido, sin clave de API ni seguimiento.

## Secretos

El repositorio no contiene claves, tokens ni credenciales, y el código no
realiza llamadas de red autenticadas.

Si en el futuro se añade una integración, ten presente que **`VITE_*` no es un
mecanismo de secretos**: esas variables se incrustan en el bundle público. Las
claves privadas van en un backend o función serverless. Ver `.env.example`.

## Reportar un problema

Abre un _issue_ en el repositorio describiendo el problema y cómo reproducirlo.
Dado que el proyecto no maneja datos reales, no existe un proceso de divulgación
coordinada.
