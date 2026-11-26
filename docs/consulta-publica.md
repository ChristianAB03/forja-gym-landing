# Consulta pública de mensualidad (etapa 6)

Un cliente escribe su **cédula o número de documento** y los **últimos 4 dígitos del teléfono registrado** en el gimnasio y ve el estado de su mensualidad. No necesita cuenta, contraseña, código ni sesión. Es una operación de **solo lectura**: no crea, edita ni borra nada.

El código de cliente se conserva como dato interno, pero **no sirve para consultar**.

> **Proyecto demostrativo** (portafolio): no lo usa un gimnasio real. Por eso la protección contra la automatización se limita al [límite de consultas](#límite-de-consultas), sin ningún servicio externo. Antes de usarlo con datos de personas reales habría que revisar el [riesgo](#riesgo-que-conviene-conocer) y la [Ley 1581](#datos-personales-ley-1581-de-2012).

## Estado de verificación

| Elemento                                                                                 | Estado                                                                                                                                                       |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Backend: validación, comprobación de los 4 dígitos, privacidad, respuesta única, límites | **Verificado en local**: pruebas unitarias, con réplicas en memoria y contra un **MongoDB real efímero** (cifras en [Verificación](#verificación)).          |
| Frontend: formulario, resultados, errores, consultas repetidas                           | **Verificado en local** con Vitest/jsdom y una función de consulta falsa.                                                                                    |
| Navegador (escritorio y móvil: 375, 360 y 320 px) contra la API y un MongoDB reales      | **Verificado a mano, en local** (detalle en [Verificación](#verificación)).                                                                                  |
| Campaña de mutaciones (se rompen reglas a propósito)                                     | Todos los mutantes detectados (detalle abajo).                                                                                                               |
| **Servicios desplegados**: API en Render, página en Vercel, MongoDB Atlas                | **No verificado**. Ninguno tiene este código desplegado; todo lo anterior ocurrió en un equipo local. Ver [Qué no está verificado](#qué-no-está-verificado). |
| Teléfonos reales, lectores de pantalla, enlace de WhatsApp con un número real            | **No verificado**.                                                                                                                                           |

## Cómo funciona

1. El visitante escribe su documento (con o sin puntos) y los 4 últimos dígitos de su teléfono, y pulsa **Consultar mensualidad**.
2. El navegador envía un `POST /api/public/consulta-mensualidad`. Los datos viajan en el **cuerpo**, nunca en la URL (las URLs acaban en registros, historiales y proxies).
3. El backend, en este orden: aplica el [límite de consultas](#límite-de-consultas), lee el cuerpo, valida y normaliza, busca ese documento exacto, comprueba que el cliente esté **activo** y que los 4 dígitos sean el **final de su teléfono registrado**, trae su **última** mensualidad (la que termina más tarde: si renovó por adelantado, la renovación) y calcula el estado y los días restantes con la fecha de Bogotá.
4. Responde con una lista blanca de campos. El frontend solo les da forma de texto: no comprueba identidad ni calcula nada.

## El endpoint

```json
POST /api/public/consulta-mensualidad
{ "cedula": "1012345678", "ultimosDigitosTelefono": "4567" }
```

```json
200
{
  "success": true,
  "message": "Consulta realizada.",
  "data": {
    "cliente": { "nombre": "Juan P." },
    "mensualidad": {
      "estado": "vigente",
      "fechaVencimiento": "2027-04-09",
      "diasRestantes": 30,
      "modalidad": "mensual",
      "modalidadNombre": "Mensual",
      "valorRenovacion": 70000
    }
  }
}
```

| Estado | `code`                 | Cuándo                                                                                                                 |
| ------ | ---------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 200    | —                      | Hay mensualidad que mostrar.                                                                                           |
| 400    | `INVALID_JSON`         | El cuerpo no es un JSON válido.                                                                                        |
| 403    | `CORS_ORIGIN_DENIED`   | La solicitud viene de un origen no autorizado.                                                                         |
| 404    | `LOOKUP_NOT_FOUND`     | Documento no registrado, dígitos que no coinciden, sin teléfono, inactivo o sin mensualidades: **la misma respuesta**. |
| 405    | `METHOD_NOT_ALLOWED`   | Cualquier método que no sea `POST` (con la cabecera `Allow: POST`).                                                    |
| 413    | `PAYLOAD_TOO_LARGE`    | Cuerpo de más de 10 kb.                                                                                                |
| 422    | `VALIDATION_ERROR`     | Un dato ausente, mal formado o que no es texto; o un campo no previsto.                                                |
| 429    | `RATE_LIMITED`         | Más de 30 consultas desde la misma IP en 15 minutos (lleva `Retry-After`), o se superó el límite general.              |
| 500    | `INTERNAL_ERROR`       | Fallo interno: genérico, sin detalles.                                                                                 |
| 503    | `DATABASE_UNAVAILABLE` | MongoDB no está disponible.                                                                                            |

- `estado` es `vigente` (más de 5 días), `por_vencer` (de 0 a 5; el día del vencimiento aún vale) o `vencida` (menos de 0). Las reglas son las de la etapa 3.
- `modalidad`, `modalidadNombre` y `valorRenovacion` pueden ser `null` en una mensualidad anterior a las modalidades.
- Las respuestas de la consulta llevan `Cache-Control: no-store`.

## Los dos datos

### Documento: formato y unicidad

- Se guarda como **texto**, normalizado: mayúsculas y sin espacios, puntos ni guiones (`1.012.345.678` → `1012345678`). La consulta usa **la misma función** que el alta.
- Formato: de **5 a 20 letras o números** (cédulas y pasaportes). En la página el campo se llama **«Cédula o número de documento»** y no se limita a dígitos.
- Entrada admitida: hasta 32 caracteres entre letras, números, espacios, puntos y guiones. Cualquier otro símbolo se rechaza **antes** de normalizar. Los ceros iniciales cuentan.
- **Unicidad:** índice único `documento_unico`. Si aun así hubiera dos clientes con el mismo documento (datos insertados a mano, índice borrado), la consulta **no devuelve a ninguno**.

### Teléfono: cómo se guarda y se compara

- Es **opcional**. Al guardarlo se quitan espacios, guiones, puntos, paréntesis y el «+»; quedan solo dígitos, de **7 a 15**. No se añade ni se quita ningún indicativo de país.
- Se comparan los **4 últimos dígitos** del teléfono guardado, así que da igual si está con `+57` o sin él.
- Solo cuenta un teléfono que cumpla esa regla: vacío, ausente o cargado a mano con otro formato (por ejemplo, solo 4 cifras) **no coincide con nada**.
- Lo escrito debe ser **exactamente 4 dígitos**, como texto (los ceros iniciales cuentan).
- El teléfono se lee de la base **solo para compararlo**; nunca sale en una respuesta ni en un registro. Si el administrador lo cambia, los dígitos antiguos dejan de servir.

### Clientes sin teléfono registrado

No pueden usar la consulta web: sin segundo dato no hay forma de comprobar quién pregunta.

- Reciben **la misma respuesta genérica** que cualquier consulta sin resultado: no se revela que el documento existe ni que falta el teléfono. La respuesta (igual para todos) invita a comunicarse con el gimnasio «si no has registrado un teléfono».
- El panel avisa al administrador: en la ayuda del campo teléfono, al registrar un cliente sin él y en su ficha («Sin teléfono no puede consultar su mensualidad en la web»). La lista de clientes muestra «—» a quien no lo tiene.
- **No se migró ni se inventó ningún dato.**

## Qué se muestra y qué no

**Se muestra, y nada más:** primer nombre e inicial del primer apellido, estado, fecha de vencimiento, días restantes, modalidad, valor de renovación y el contacto del gimnasio (de la configuración central del sitio, `src/data/site.js`, no de la API).

**Nunca sale:** el documento (ni entero ni a trozos), el teléfono (ni sus 4 dígitos), el correo, el código de cliente, el identificador de MongoDB, las fechas de alta o cambio, el historial ni ningún dato administrativo.

Cómo se garantiza, en capas:

- El repositorio lee solo `id`, `nombre`, `activo` y `telefono` (para compararlo); el documento y el correo ni salen de la base. De la mensualidad se lee **una sola fila**, y **solo** si la comprobación se superó.
- Un presentador **propio** construye la respuesta campo a campo; no reutiliza el del panel.
- Hay pruebas que buscan en la respuesta cada dato privado de un cliente de prueba.

## Valor de renovación

Es la **tarifa comercial vigente** de la modalidad de la última mensualidad: mensual **$70.000**, semestral **$350.000**, anual **$700.000**. No es el importe guardado en aquel registro: una semestral guardada a $420.000 se muestra a $350.000. Los registros históricos **no se modifican**.

Si la mensualidad es anterior a las modalidades se usa el `valorRenovacion` guardado, cuando es válido; si no lo hay, `null` y la pantalla dice «Consúltalo con el gimnasio».

## Nombre abreviado

«Juan Carlos Pérez Gómez» → **Juan P.** El sistema guarda **un solo campo** `nombre`, así que se sigue la convención más habitual:

| Palabras del nombre | Primer apellido                      |
| ------------------- | ------------------------------------ |
| 1                   | no hay: solo se muestra esa palabra  |
| 2 o 3               | la segunda                           |
| 4 o más             | la tercera (dos nombres y apellidos) |

Las partículas («de», «del», «de la», «van»…) no cuentan: «Juan de la Cruz» → **Juan C.** **Limitación conocida:** con tres palabras la regla puede equivocarse («Ana María Pérez» → «Ana M.»).

## Una sola respuesta sin resultado

Documento no registrado, dígitos incorrectos, cliente sin teléfono, **inactivo** o **sin mensualidades** (y documento duplicado) reciben **exactamente la misma respuesta**: mismo estado (404), mismo código, mismo texto y mismas cabeceras. Se compara byte a byte, con réplicas y contra MongoDB real.

En todos los casos se hacen **las mismas dos consultas** a la base (si la comprobación no se supera, la segunda usa un identificador que no existe). El **tiempo de respuesta no se midió**: puede haber diferencias pequeñas.

Lo único distinguible sin resultado es lo que no depende de los datos guardados: un formato inválido (422) o el límite (429).

## Límite de consultas

Con `express-rate-limit`, contadores **en memoria** (sin Redis ni servicios externos):

| Límite           | Por defecto, por IP y cada 15 minutos         | Variable                       |
| ---------------- | --------------------------------------------- | ------------------------------ |
| Consulta pública | **30** solicitudes (cuentan todas)            | `PUBLIC_LOOKUP_RATE_LIMIT_MAX` |
| Inicio de sesión | **10** intentos fallidos (los correctos no)   | `LOGIN_RATE_LIMIT_MAX`         |
| General (`/api`) | **300** solicitudes (`/api/health` no cuenta) | `RATE_LIMIT_MAX`               |

En la consulta pública:

- Cuenta **toda solicitud `POST`**, termine como termine: con resultado, sin él, dígitos incorrectos, datos mal escritos, JSON roto, cuerpo demasiado grande o base de datos caída.
- Es lo **primero** de la ruta: se aplica antes de leer el cuerpo y de la base de datos.
- No gastan cupo las solicitudes que no llegan a la ruta (comprobación previa de CORS, origen no autorizado, otro método o las que ya frenó el límite general).
- Al superarlo: `429` con un mensaje claro y `Retry-After`; la página dice cuánto esperar.
- Es **por IP** (con `TRUST_PROXY` correcto no se esquiva falsificando `X-Forwarded-For`). Los contadores se reinician al suspenderse o reiniciarse el servicio. Quienes comparten IP comparten cupo.

## Riesgo que conviene conocer

Los dos datos **no son secretos fuertes**. La cédula la conocen familiares, empleadores y quien haya visto el documento; los 4 últimos dígitos del teléfono, quien tenga ese número. Quien conozca **ambos** puede ver el nombre abreviado, el estado, el vencimiento, el plan y el valor, y saber que esa persona es cliente.

**Adivinar los 4 dígitos:** hay 10.000 combinaciones. Con 30 consultas por IP cada 15 minutos, recorrerlas todas desde una sola conexión llevaría unas 83 horas (tres días y medio); repartido entre muchas conexiones, mucho menos (con 100, unos 50 minutos). **No hay verificación anti-automatización ni límite por documento**: el límite por IP es la única barrera.

Es aceptable para un proyecto demostrativo con datos ficticios. Con datos reales convendría, como mínimo, limitar también los intentos fallidos **por documento** (a cambio, alguien podría bloquear a propósito la consulta de otra persona) o comprobar la identidad con un código de un solo uso o con cuentas de cliente.

## Datos personales (Ley 1581 de 2012)

> Esto es una **revisión técnica**, no un concepto jurídico ni una certificación: **los controles técnicos no bastan para cumplir la ley**. Mientras sea una demostración con datos ficticios no hay datos reales que tratar; si algún día los hubiera, debe revisarlo quien asesore legalmente. Texto consultado en el [Gestor Normativo de Función Pública](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=49981) el 26 de noviembre de 2026.

| Principio (art. 4)                         | Lo que hace el sistema                                                                                                                                                       | Lo que faltaría con datos reales                                                                                                                                                                                                                    |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Finalidad** (debe informarse)            | Usa el documento y los 4 dígitos solo para comprobar quién consulta y mostrar su mensualidad; no los guarda aparte ni en el navegador. La página lo dice bajo el formulario. | Informar y autorizar que el teléfono se use **también para verificar la identidad en la web**, si se recogió con otro fin.                                                                                                                          |
| **Libertad** (consentimiento; arts. 9, 12) | El teléfono es opcional; quien no lo da consulta en recepción.                                                                                                               | Autorización previa, expresa e informada (y poder probarla), y aviso de privacidad con el responsable, su contacto y los derechos del titular.                                                                                                      |
| **Acceso y circulación restringida**       | Datos no publicados: se exigen dos datos, la respuesta es mínima y uniforme y hay límite de consultas.                                                                       | La ley pide que lo accesible por internet tenga acceso **técnicamente controlable** solo para el titular o terceros autorizados. Dos datos **restringen pero no prueban identidad** (ver [Riesgo](#riesgo-que-conviene-conocer)); valorar si basta. |
| **Seguridad** (también art. 17)            | Sin documentos ni teléfonos en registros; errores sin datos; solo lectura; CORS y Helmet; secretos fuera del repositorio.                                                    | Verificarlo en el entorno desplegado (HTTPS, variables, accesos y copias de Atlas) y tener un procedimiento ante incidentes.                                                                                                                        |
| **Veracidad**                              | El administrador puede actualizar el teléfono y los dígitos antiguos dejan de servir.                                                                                        | Mantener los teléfonos al día.                                                                                                                                                                                                                      |
| **Transparencia** (derechos, art. 8)       | —                                                                                                                                                                            | Un canal para consultar, corregir y suprimir datos, y una política de tratamiento.                                                                                                                                                                  |
| **Confidencialidad**                       | El panel exige sesión de administrador.                                                                                                                                      | Compromiso de reserva de quien administra.                                                                                                                                                                                                          |

Además, MongoDB Atlas, Render y Vercel **probablemente traten datos fuera de Colombia**: revisar las reglas de transferencia (art. 26) y de encargados, y la reglamentación (Decreto 1377 de 2013).

## Seguridad y privacidad

| Medida                                                                                     | Cómo se comprueba                                                                             |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Los dos datos, solo por el cuerpo de un `POST`; no valen el código ni un id de MongoDB     | Pruebas HTTP: 422 con la cédula en la query, ids, campos antiguos, `$where`, `__proto__`…     |
| Los campos de más se rechazan **sin repetir su nombre ni su valor**                        | Pruebas del validador y HTTP.                                                                 |
| Entradas hostiles: operadores (`$ne`, `$regex`…) en cualquiera de los dos datos, arreglos… | Pruebas HTTP, del repositorio y de las colecciones antes y después (réplicas y MongoDB real). |
| Solo coincide el final de un teléfono válido; sin teléfono, nada                           | Pruebas unitarias, HTTP, MongoDB real y mutantes.                                             |
| Ni documento, ni teléfono, ni dígitos en registros o respuestas                            | Pruebas con la consola capturada (también cuando el error repite los datos).                  |
| Solo lectura                                                                               | Compara las colecciones antes y después, con réplicas y contra MongoDB real.                  |
| El navegador no guarda nada y la URL no cambia                                             | Comprobación global de Vitest tras cada prueba y revisión en el navegador.                    |
| CORS con orígenes exactos; CSP sin scripts ni marcos de terceros salvo el mapa             | Pruebas HTTP; guardas de configuración sobre `vercel.json`.                                   |

## La página pública

La sección «Consulta tu mensualidad» (`MembershipLookup.jsx`) conserva el diseño de la etapa 1. Dos campos: **«Cédula o número de documento»** (teclado de texto) y **«Últimos 4 dígitos de tu teléfono»** (teclado numérico). Ninguno se autocompleta ni tiene `name`. El de los dígitos no recorta a 4: si se pega el teléfono entero, lo dice en vez de enviar las primeras cifras.

- **Valida el formato antes de enviar**; el backend vuelve a validar y decide.
- **Una consulta a la vez**; al editar cualquiera de los datos, el resultado desaparece y la consulta en vuelo se cancela.
- **No guarda nada** en el navegador.
- **Aviso de arranque en frío** a los 6 s.

| Situación                                 | Qué ve la persona                                                                                                    |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Resultado                                 | Saludo, **Vigente / Por vencer / Vencida**, vencimiento, días, plan y valor. Aviso y contacto si hace falta renovar. |
| Sin resultado (cualquiera de los casos)   | Un único mensaje: revisar los datos; si continúa o no ha registrado un teléfono, comunicarse con el gimnasio.        |
| Límite alcanzado                          | El aviso del servidor y cuánto esperar.                                                                              |
| Servicio no disponible o sin configurar   | «El servicio de consulta no está disponible temporalmente…»                                                          |
| Sin conexión / otro fallo                 | Mensajes genéricos, sin detalles técnicos.                                                                           |
| Formato rechazado (antes de enviar o 422) | Se explica junto al campo correspondiente.                                                                           |

El contacto sale de `src/data/site.js` (hoy en **modo demostración**). El mensaje de WhatsApp no lleva datos del cliente. No hay pagos.

## Configuración

| Dónde                 | Qué                                                                                                                        |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Vercel `VITE_API_URL` | La URL pública de la API. Sin ella, la página dice que el servicio no está disponible.                                     |
| `vercel.json`         | `connect-src` con la URL de Render (**sin confirmar**).                                                                    |
| Render `FRONTEND_URL` | El origen exacto de la página (CORS).                                                                                      |
| Render `TRUST_PROXY`  | `1` (por defecto en producción): para que los límites cuenten por IP real.                                                 |
| Render (opcional)     | `PUBLIC_LOOKUP_RATE_LIMIT_MAX` (30) y `PUBLIC_LOOKUP_RATE_LIMIT_WINDOW_MS` (900000); los otros límites tienen su variable. |

## Verificación

Tres tipos de prueba, que no se deben confundir (ver también [`panel-administrativo.md`](panel-administrativo.md#verificación)):

| Tipo                    | Qué se ejecutó                                                                                                                            | Pruebas nuevas de la etapa 6 | Total de ese tipo hoy |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------: | --------------------: |
| **Unitarias**           | Backend (`cd backend; npm test`) y frontend (`npm test`): validadores, comparación de dígitos, configuración, pantalla, avisos del panel. |                          105 |                   890 |
| **Réplicas en memoria** | La API por HTTP con repositorios en memoria (respuesta, 4 dígitos, sin teléfono, límites, registros, autenticación) y el contrato.        |                           63 |                   344 |
| **MongoDB real**        | `cd backend; npm run test:mongo` (MongoDB 8.2.6 efímero): de punta a punta, teléfonos guardados o cargados a mano, índices y contrato.    |                           28 |                   122 |

- Todas pasan. `npm test` del backend informa **869** (862 pruebas: 518 unitarias y 344 con réplicas; más 7 archivos auxiliares que Node 20 cuenta como pruebas vacías). Frontend: **372** en 24 archivos (incluidas en las unitarias).
- **Mutaciones:** 78 de 78 sobre el código final: 17 del segundo dato y los avisos del panel, 57 de las reglas anteriores (límite y su orden, respuesta única, tarifa, nombre, validación, repositorios, formulario) y 4 sobre los valores de los tres límites. La lista la elegí yo: no es exhaustiva.
- **Navegador**: build de producción servido con las cabeceras de `vercel.json` (en local solo se añadió la API a `connect-src` y se quitó `upgrade-insecure-requests`), la API real con los límites reales y un MongoDB real efímero con clientes ficticios. Comprobado: la consulta correcta; ningún origen externo en el formulario (la página solo carga fuentes, imágenes y el mapa); tras 1 consulta correcta y 29 intentos de dígitos, la 31.ª recibe el aviso de 30 consultas cada 15 minutos; registros sin documentos ni teléfonos; nada guardado; sin infracciones de CSP; a 375, 360 y 320 px sin desbordes ni recortes.

## Qué no está verificado

- **Servicios desplegados** (Render, Vercel, Atlas): CSP real, CORS entre dominios reales, arranque en frío, `TRUST_PROXY`, datos reales (documentos repetidos o con otro formato, clientes sin teléfono).
- **Teléfonos reales** y **lectores de pantalla**.
- **Avisos del panel sobre el teléfono**: cubiertos por pruebas de componentes, no revisados a mano en el navegador.
- **El enlace de WhatsApp con un número real** (modo demostración).
- **Carga** y **tiempos de respuesta**.

## Limitaciones conocidas

1. **Los dos datos no prueban identidad** y los dígitos se pueden adivinar con varios días desde una conexión o mucho menos repartido (ver [Riesgo](#riesgo-que-conviene-conocer)).
2. **Sin teléfono registrado no hay consulta web.**
3. **El nombre abreviado** puede equivocarse con tres palabras.
4. **Contadores del límite en memoria** e **IP compartida = cupo compartido**.
5. **Un 404 por cada consulta sin resultado** aparece en la consola del navegador: es el registro estándar del navegador.

## Preparación para la etapa 7

La consulta no depende de nada que la etapa 7 deba cambiar. Tener presente: el despliegue real (variables de Render y Vercel, URL definitiva de la API en `vercel.json`) y la verificación contra los servicios desplegados.
