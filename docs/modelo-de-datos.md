# Modelo de datos y reglas de negocio

Resultado de las etapas 3 y 5. Describe qué se guarda, qué se calcula, cómo se interpretan las fechas y los meses, cuánto cuesta cada plan y por qué se tomaron las decisiones de diseño. El código está en [`backend/src/`](../backend/src). La API y el panel que usan este modelo están en [`panel-administrativo.md`](./panel-administrativo.md).

Estado: **modelos, validaciones y reglas implementados y probados** de tres maneras que no se deben confundir (el desglose completo está en [Verificación](./panel-administrativo.md#verificación)):

- **pruebas unitarias** (sin base de datos);
- **pruebas con réplicas en memoria** de los repositorios (imitan la unicidad de MongoDB);
- **pruebas contra un MongoDB real** (8.2.6, efímero, en la máquina de desarrollo: `npm run test:mongo`).

**La persistencia en MongoDB Atlas no se ha verificado**: no hay un clúster conectado a este repositorio.

## Visión general

```
clientes (Client)                 mensualidades (Membership)               administradores (Admin)
┌──────────────────────┐          ┌──────────────────────────────────┐     ┌──────────────────────┐
│ _id                  │◄─────────│ clienteId   (inmutable)          │     │ _id                  │
│ nombre               │  1     N │ modalidad   mensual|semestral|   │     │ nombre               │
│ nombreBusqueda ¹ ²   │          │             anual     (inmutable)│     │ email       (único)  │
│ documento   (único) ¹│          │ duracionMeses 1|6|12 (inmutable) │     │ passwordHash ¹       │
│ codigoCliente(único) │          │ secuencia   1,2,3…   (inmutable) │     │ rol        activo    │
│ telefono?  email?    │          │ fechaInicio   "AAAA-MM-DD"       │     │ createdAt  updatedAt │
│ activo               │          │ fechaVencimiento                 │     └──────────────────────┘
│ createdAt  updatedAt │          │ valor         (inmutable)        │
└──────────────────────┘          │ valorRenovacion                  │
                                  │ createdAt  updatedAt             │
                                  └──────────────────────────────────┘
                                  únicos: (clienteId, fechaInicio) y (clienteId, secuencia)
¹ select: false — no sale en ninguna consulta si no se pide expresamente
² derivado de `nombre` (sin tildes ni mayúsculas) para buscar; no es un dato del cliente
```

- Un cliente tiene **muchas** mensualidades a lo largo del tiempo; cada mensualidad pertenece a **un único** cliente.
- Los administradores son independientes de los clientes. No hay relación entre ambos: quién registró cada mensualidad no se guarda (ver [Decisiones](#decisiones-de-diseño)).

**Principio rector: se guarda lo que se registra, se calcula lo que se deduce.** El estado de una mensualidad (vigente, por vencer, vencida), cuál es la mensualidad actual o la última, y el orden del historial se **derivan** de las fechas. Guardarlos duplicaría información que caduca a medianoche sin que nadie toque el registro.

## Tarifas y modalidades

Hay **exactamente tres** modalidades y ninguna más. No existen pruebas gratuitas, planes de cortesía ni mensualidades de valor cero.

| Modalidad   | Duración (meses calendario) | Valor (COP) |
| ----------- | --------------------------- | ----------- |
| `mensual`   | 1                           | $70.000     |
| `semestral` | 6                           | $350.000    |
| `anual`     | 12                          | $700.000    |

- **Única fuente:** [`backend/src/config/tarifas.js`](../backend/src/config/tarifas.js). El administrador elige una modalidad; **el backend pone el valor y calcula el vencimiento**. Ningún formulario puede enviar un precio: si llega `valor`, `valorRenovacion`, `fechaVencimiento`, `duracionMeses`, `secuencia` o `estado`, la API responde 422 nombrando el campo.
- **Cada mensualidad guarda una fotografía** de lo que costó (`valor`, inmutable) y de la modalidad y duración contratadas. **Cambiar una tarifa afecta solo a las mensualidades que se registren después**; las anteriores conservan su importe. Hay pruebas contra MongoDB real que lo demuestran (registrar a $70.000, cambiar el catálogo a $90.000, registrar otra: la primera queda **idéntica**, hasta su `updatedAt`).
- **Cómo cambiar una tarifa:** editar el número en `tarifas.js` y desplegar. No hay nada que migrar. Añadir una cuarta modalidad exigiría tocar el esquema, los validadores y las pruebas a propósito: el modelo rechaza cualquier modalidad que no esté en el catálogo.
- La corrección de tarifa vigente: el semestral cuesta **$350.000** (no $420.000). Una prueba lo fija y otra comprueba que ningún importe guardado sea distinto de las tres tarifas.

## Fechas y zona horaria

**Una fecha de mensualidad es un día del calendario, no un instante.** Se guarda y se transmite siempre como texto `AAAA-MM-DD` (p. ej. `"2027-01-31"`), nunca como `Date`.

¿Por qué no `Date`? Un `Date` es un instante en el tiempo. «31 de enero» guardado como medianoche UTC es, para un navegador en Bogotá (UTC-5), el 30 de enero a las 7 p. m.: el clásico error de un día. Con texto, lo que se guarda en MongoDB, lo que viaja en el JSON y lo que ve el usuario es **idéntico en cualquier zona horaria**, y no hay conversiones que puedan fallar. Además, el texto ISO ordena cronológicamente: los índices y las comparaciones (`$lt`, `$gte`, ordenar) funcionan directamente.

**«Hoy» es el día calendario de Bogotá** (`America/Bogota`, UTC-5, sin horario de verano) en el instante en que se consulta. Se obtiene con `Intl` y la zona indicada explícitamente, así que **no depende de la zona horaria del servidor**: Render corre en UTC y tu equipo en Bogotá, y el resultado es el mismo (verificado con `TZ` = UTC, Bogotá, Tokio, Los Ángeles y Kiritimati).

**Los días entre dos fechas se cuentan con números enteros de día**, no con la diferencia en milisegundos de dos instantes. Por eso el día del vencimiento da 0 días restantes a las 00:00 y a las 23:59 por igual, y nada cambia en el cambio de hora ni de día:

| Instante (UTC)             | Día en Bogotá | Mensualidad que vence el `2027-01-31` |
| -------------------------- | ------------- | ------------------------------------- |
| `2027-01-31T05:00:00.000Z` | 2027-01-31    | 0 días → **por vencer**               |
| `2027-02-01T03:00:00.000Z` | 2027-01-31    | 0 días → **por vencer** ¹             |
| `2027-02-01T04:59:59.999Z` | 2027-01-31    | 0 días → **por vencer**               |
| `2027-02-01T05:00:00.000Z` | 2027-02-01    | −1 día → **vencida**                  |

¹ En UTC ya es 1 de febrero. Calcular con el día UTC la daría por vencida tres horas antes de tiempo.

Las fechas se validan de forma estricta: `AAAA-MM-DD`, un día que exista (`2027-02-30` no), y entre los años 2000 y 2100 (para atrapar erratas como `2072` o `0227`). Un objeto `Date`, una hora o cualquier otro formato se rechazan.

## Meses calendario y fecha de vencimiento

Los planes duran **meses calendario**, no 30, 180 ni 365 días. Lo calculan `sumarMeses` y `calcularVencimiento` en [`utils/dateUtils.js`](../backend/src/utils/dateUtils.js) (nunca el frontend):

> `fechaVencimiento` = (inicio + N meses) − 1 día. El día del vencimiento **cuenta** (período inclusivo por ambos extremos) y la mensualidad siguiente empieza **el día siguiente**.

| Inicio       | Plan      | Vencimiento  | Siguiente empieza | Nota                                      |
| ------------ | --------- | ------------ | ----------------- | ----------------------------------------- |
| `2027-01-01` | mensual   | `2027-01-31` | `2027-02-01`      |                                           |
| `2027-02-01` | mensual   | `2027-02-28` | `2027-03-01`      |                                           |
| `2028-02-01` | mensual   | `2028-02-29` | `2028-03-01`      | año bisiesto                              |
| `2027-01-15` | mensual   | `2027-02-14` | `2027-02-15`      | el día de corte se conserva               |
| `2027-01-15` | semestral | `2027-07-14` | `2027-07-15`      |                                           |
| `2027-03-10` | anual     | `2028-03-09` | `2028-03-10`      |                                           |
| `2027-01-31` | mensual   | `2027-02-28` | `2027-03-01`      | **31 de enero + 1 mes no desborda marzo** |
| `2028-01-31` | mensual   | `2028-02-29` | `2028-03-01`      |                                           |
| `2027-08-31` | semestral | `2028-02-29` | `2028-03-01`      |                                           |

**Fin de mes.** Si el día de inicio **no existe** en el mes de llegada (29, 30 o 31 en un mes corto), la mensualidad llega hasta el **último día de ese mes** y la siguiente empieza el día 1. Un inicio entre el día 1 y el 28 conserva su día de corte indefinidamente: doce mensuales seguidos terminan exactamente donde terminaría un anual. Las pruebas comprueban estas reglas contra una especificación escrita a mano para **todos los días de cuatro años** y de 1 a 24 meses (más de 35.000 casos) y que, para cualquier día de inicio y cualquier mezcla de planes, cada período empieza justo el día después del anterior: **sin huecos ni superposiciones**.

**Consecuencia asumida:** como el vencimiento depende del inicio y se guarda, una mensualidad de 1 mes dura entre 28 y 31 días, y 12 meses duran 365 o 366 días. Es lo que se pidió (meses calendario); no hay un «precio por día».

## Dinero

Pesos colombianos **enteros**, de **1** a 100.000.000. El peso no se usa con centavos y un entero evita los errores de redondeo de los decimales binarios (`0,1 + 0,2 = 0,30000000000000004`). El tope no es una regla del negocio: atrapa erratas como añadir ceros de más. **El mínimo es 1 peso: no hay mensualidades gratuitas** (la etapa 3 admitía 0 para cortesías; la etapa 5 lo prohíbe y las pruebas lo fijan).

## Colecciones

### `clientes` — `Client`

| Campo                    | Tipo      | Reglas                                                                                                                                                               |
| ------------------------ | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nombre`                 | texto     | Obligatorio. 2 a 100 caracteres: letras de cualquier alfabeto, espacios, puntos, apóstrofes y guiones. Espacios normalizados.                                        |
| `nombreBusqueda`         | texto     | **Derivado** de `nombre` por el modelo (minúsculas, sin tildes ni signos). `select: false`. Solo sirve para buscar; ver [Búsqueda](#búsqueda).                       |
| `documento`              | **texto** | Obligatorio y **único**. 5 a 20 caracteres, letras y números, en mayúsculas y sin espacios, puntos ni guiones. `select: false`.                                      |
| `codigoCliente`          | texto     | Generado por el sistema, **único** e **inmutable**. Identificador interno (panel, carné). Ver [Código de cliente](#código-de-cliente).                               |
| `telefono`               | texto     | Opcional. Solo dígitos, 7 a 15. No se añade ningún indicativo de país. Sus 4 últimos son el segundo dato de la consulta pública: sin teléfono no se puede consultar. |
| `email`                  | texto     | Opcional. Minúsculas, formato válido. No es único: una familia puede compartirlo.                                                                                    |
| `activo`                 | booleano  | Por defecto `true`. Un cliente **se desactiva, no se borra**: conserva su historial.                                                                                 |
| `createdAt`, `updatedAt` | fecha     | Automáticos (estos sí son instantes).                                                                                                                                |

Datos personales mínimos: no se guarda dirección, fecha de nacimiento, foto ni nada más. El documento es **texto** porque como número perdería los ceros iniciales y la precisión. Se normaliza para que `1.012.345.678` y `1012345678` sean el mismo documento y la unicidad funcione; **la normalización se aplica también al buscar**.

### `mensualidades` — `Membership`

| Campo              | Tipo                | Reglas                                                                                                                                                                                   |
| ------------------ | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clienteId`        | ObjectId → `Client` | Obligatorio, **inmutable**. El cliente debe existir al crear la mensualidad.                                                                                                             |
| `modalidad`        | texto               | `mensual`, `semestral` o `anual`. **Obligatoria en las nuevas**, inmutable. Ver [Mensualidades anteriores](#mensualidades-anteriores-a-la-etapa-5).                                      |
| `duracionMeses`    | entero              | 1, 6 o 12: la de su modalidad (el modelo lo comprueba). **Obligatoria en las nuevas**, inmutable.                                                                                        |
| `secuencia`        | entero ≥ 1          | Número de orden de la mensualidad dentro del cliente (1, 2, 3…). **Obligatoria en las nuevas**, inmutable. Es la pieza de la [protección contra operaciones simultáneas](#concurrencia). |
| `fechaInicio`      | `AAAA-MM-DD`        | Obligatoria.                                                                                                                                                                             |
| `fechaVencimiento` | `AAAA-MM-DD`        | Obligatoria. No puede ser anterior al inicio. **En una nueva debe ser exactamente `calcularVencimiento(inicio, duracionMeses)`**: el modelo rechaza cualquier otra fecha.                |
| `valor`            | entero (COP)        | Obligatorio, ≥ 1, **inmutable**. Lo cobrado por **esa** mensualidad: una fotografía de la tarifa del momento.                                                                            |
| `valorRenovacion`  | entero (COP)        | Obligatorio, ≥ 1. El precio de referencia de la **siguiente** renovación, tal como estaba al registrarla.                                                                                |

**`valor` y `valorRenovacion` van separados** porque responden a preguntas distintas. `valor` es historia: lo que se cobró en enero sigue siendo lo que se cobró aunque en marzo suban las tarifas. `valorRenovacion` mira hacia delante.

**No se guarda** el estado, ni «es la actual», ni «es la última»: todo se deduce de las fechas.

#### Mensualidades anteriores a la etapa 5

Una mensualidad guardada **antes** de la etapa 5 no tiene `modalidad`, `duracionMeses` ni `secuencia`. **No se reescribe ni se inventa nada**:

- Se sigue leyendo y validando (esos tres campos son obligatorios solo al **crear**).
- Su modalidad es «**desconocida**»: la API la devuelve como `null` y el panel muestra «Anterior (sin modalidad)». No se le asigna ninguna.
- Cuenta con normalidad para el estado, la última mensualidad y la no-superposición (se calculan solo con las fechas), y conserva su `valor` y su vencimiento tal cual (aunque no sean de meses calendario).
- No se filtra por modalidad (no coincide con ninguna) pero sí por estado.
- A un cliente con mensualidades anteriores se le puede añadir una nueva: toma `secuencia` = 1 (las anteriores no cuentan para el orden), y el índice del número de orden es **parcial** precisamente para que varias mensualidades sin el campo convivan.

Hoy no existen mensualidades anteriores en producción (ninguna ruta las creaba); esta regla existe para no romper nada si llegara a haberlas. Una prueba contra MongoDB real lo comprueba con documentos insertados «a mano».

### `administradores` — `Admin`

| Campo          | Tipo     | Reglas                                                                                                                                    |
| -------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `nombre`       | texto    | Obligatorio. Mismas reglas que el nombre de un cliente.                                                                                   |
| `email`        | texto    | Obligatorio y **único**. Se guarda en minúsculas y sin espacios: es el usuario de acceso.                                                 |
| `passwordHash` | texto    | Obligatorio. **Solo un hash bcrypt** (el esquema comprueba su forma y rechaza texto plano). `select: false`; `toJSON` lo elimina siempre. |
| `rol`          | texto    | Por defecto `admin`. Hoy es el único valor; la lista está en `validators/admin.validator.js`.                                             |
| `activo`       | booleano | Por defecto `true`. Las cuentas se desactivan, no se borran.                                                                              |

No existe ningún campo `password`: con `strict: "throw"`, intentar asignar una lanza un error. El hash lo calcula `services/password.service.js` (bcrypt, coste 10) cuando se crea un administrador con `npm run admin:create`; ver [`autenticacion.md`](./autenticacion.md).

## Índices

Los construye `initModels()` al arrancar, **antes de abrir el puerto**, y el arranque falla si MongoDB rechaza alguno. Sin ellos, las restricciones de unicidad **no existen**: las garantiza MongoDB, no Mongoose. La prueba `models.index.test.js` fija esta lista exacta, y una prueba contra MongoDB real comprueba que existen **con estas opciones** (incluido el filtro parcial).

| Colección         | Índice                                                                             | Único | Para qué                                                                                                                                                                                                |
| ----------------- | ---------------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clientes`        | `documento_unico` `{ documento }`                                                  | Sí    | Un documento, un cliente. Es el índice de la consulta pública (por documento) y sirve para buscar por prefijo de documento.                                                                             |
| `clientes`        | `codigo_cliente_unico` `{ codigoCliente }`                                         | Sí    | Un código, un cliente. Es el índice de la búsqueda por prefijo de código en el panel.                                                                                                                   |
| `mensualidades`   | `cliente_inicio_unico` `{ clienteId, fechaInicio }`                                | Sí    | Un cliente no puede tener dos mensualidades que empiecen el mismo día: un doble clic no duplica. Sirve para leer el historial ordenado.                                                                 |
| `mensualidades`   | `cliente_secuencia_unica` `{ clienteId, secuencia }` **parcial** (`secuencia ≥ 1`) | Sí    | **Impide los períodos superpuestos por operaciones simultáneas** (ver [Concurrencia](#concurrencia)). Parcial para que las mensualidades anteriores a la etapa 5 (sin `secuencia`) no choquen entre sí. |
| `mensualidades`   | `cliente_ultima` `{ clienteId, fechaVencimiento: -1, fechaInicio: -1 }`            | No    | Saca la última mensualidad de cada cliente (la que termina más tarde) sin ordenar en memoria.                                                                                                           |
| `mensualidades`   | `vencimiento` `{ fechaVencimiento }`                                               | No    | Los listados del panel por estado son rangos sobre el vencimiento.                                                                                                                                      |
| `administradores` | `email_unico` `{ email }`                                                          | Sí    | Un correo, una cuenta. Es el índice del inicio de sesión.                                                                                                                                               |

**Lo que no se indexa:** `nombreBusqueda` (buscar «contiene» no puede usar un índice; con cientos o miles de clientes el recorrido es trivial), `activo` y `createdAt`.

## Búsqueda

Una sola caja busca por nombre, documento o código (`utils/busqueda.js`; la misma definición la usan el repositorio real y la réplica de las pruebas, y una prueba de paridad lo comprueba):

- **Nombre**: sin tildes ni mayúsculas. «jose perez» encuentra «José Pérez», «munoz» encuentra «Muñoz». Cada palabra escrita debe aparecer en el nombre, en cualquier orden (hasta 5 palabras).
- **Documento**: por **prefijo**, con o sin puntos y guiones (mínimo 3 caracteres).
- **Código**: por **prefijo**, en cualquier formato (mínimo 4 caracteres: todos empiezan por `FG`).
- Todo lo escrito se reduce a letras y números antes de llegar a una expresión regular y además se escapa: no se puede inyectar un patrón ni un operador. Solo signos (p. ej. `.*`) = nada que buscar = sin filtro.

Los clientes anteriores a la etapa 5 no existen en la práctica; si algún cliente se hubiera insertado sin pasar por el modelo, le faltaría `nombreBusqueda` y no se encontraría por nombre hasta volver a guardarlo.

## Estado de una mensualidad

Se calcula siempre a partir de la fecha de vencimiento y de «hoy» en Bogotá:

| Días restantes | Estado       | Regla                           |
| -------------- | ------------ | ------------------------------- |
| 30, 10, 6      | `vigente`    | más de 5 días                   |
| 5, 3, 1, 0     | `por_vencer` | de 0 a 5 días, ambos incluidos  |
| −1, −10        | `vencida`    | la fecha de vencimiento ya pasó |

Funciones (en `utils/membershipStatus.js`): `calcularDiasRestantes`, `clasificarDiasRestantes`, `obtenerEstadoMembresia`, `estaVencida`. Todas reciben `ahora` como parámetro, así que se prueban en cualquier momento del día.

**Los listados filtran por estado en la base de datos**, sin traer todo. Para eso `rangoDeVencimientoParaEstado` expresa **la misma tabla** como un rango de fechas de vencimiento (`vencida` = hasta ayer; `por_vencer` = de hoy a hoy+5; `vigente` = desde hoy+6). Una prueba comprueba, día a día alrededor de cada límite, que el rango y las reglas de arriba dan el mismo estado, y otra (con MongoDB real) que cada fila devuelta por un filtro tiene precisamente ese estado.

### Situación de un cliente

Las funciones de `services/membership.service.js` trabajan sobre el **historial** (un arreglo de mensualidades) y distinguen tres conceptos, cada uno con su función:

| Concepto | Función                   | Significado                                                                             |
| -------- | ------------------------- | --------------------------------------------------------------------------------------- |
| Vigente  | `obtenerMembresiaVigente` | La que **cubre hoy** (`inicio ≤ hoy ≤ vencimiento`). Puede no haber ninguna.            |
| Actual   | `obtenerMembresiaActual`  | La vigente; si no hay, la más reciente que ya empezó; si todas son futuras, la primera. |
| Última   | `obtenerUltimaMembresia`  | La que **termina más tarde**: la última registrada, aunque todavía no haya empezado.    |

`resumirEstadoCliente` reúne todo y calcula el estado y los días restantes sobre la **última**. Con una renovación anticipada hay dos mensualidades a la vez (la que está en curso y la ya pagada que empieza mañana); a quien consulta le importa **cuándo termina lo ya pagado**, así que el estado es el de la última, y `cubiertoHoy` indica aparte si hoy hay una mensualidad en curso. Un cliente sin mensualidades no tiene estado (`null`): «sin mensualidades» no es uno de los tres.

La agregación de MongoDB que saca «la última mensualidad de cada cliente» (`$sort` por cliente y vencimiento descendente + `$group` con `$first`) usa **la misma definición**; el contrato de los repositorios lo comprueba contra MongoDB real, incluida una renovación anticipada.

## Registrar y renovar

La lógica vive en `services/mensualidad.service.js` y **reutiliza** `planificarRenovacion` / `validarPeriodo` de la etapa 3 (que siguen siendo funciones puras): el servicio solo añade la modalidad, el precio, el vencimiento en meses calendario y el número de orden. Hay una **vista previa** que ejecuta exactamente los mismos pasos sin guardar nada: lo que el administrador revisa es lo que se guardaría.

**Cuándo empieza la nueva, si no se indica:**

| Situación del cliente                                        | Inicio de la nueva                               |
| ------------------------------------------------------------ | ------------------------------------------------ |
| Sin mensualidades                                            | hoy                                              |
| La última sigue vigente (incluye «por vencer» y «vence hoy») | el día **siguiente** al vencimiento de la última |
| La última ya venció                                          | hoy (la fecha de renovación)                     |

Un período va de `fechaInicio` a `fechaVencimiento` con **ambos días incluidos**. Dos períodos se superponen si comparten al menos un día: uno que termina el 31 y otro que empieza el 1 **no** se superponen; uno que termina el 31 y otro que empieza el 31, sí.

**Registrar y renovar son operaciones distintas:**

|                  | Registrar                                              | Renovar                                                                                                                 |
| ---------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Cuándo           | Primera mensualidad, o una con fecha de inicio propia. | El cliente ya tiene mensualidades.                                                                                      |
| Fecha de inicio  | La regla de arriba o la que indique el administrador.  | **La fija la regla.** Si el administrador envía la que vio en la vista previa y ya no coincide: 409 `RENEWAL_OUTDATED`. |
| Sin historial    | Vale.                                                  | 409 `NO_PREVIOUS_MEMBERSHIP`.                                                                                           |
| Cliente inactivo | 409 `CLIENT_INACTIVE`.                                 | 409 `CLIENT_INACTIVE`.                                                                                                  |

La mensualidad anterior **no se toca nunca**: una renovación es un registro nuevo. Se puede renovar por adelantado: la nueva empieza al día siguiente del vencimiento de la última, que sigue intacta.

**Dos guardas propias** (no estaban en el enunciado; se documentan para que se confirmen o se quiten): en un sistema que no permite editar ni borrar, un año tecleado mal no se puede deshacer, así que **no se registra una mensualidad que ya nace vencida** (`vencimiento < hoy`; vencer hoy sí vale) **ni una que empiece a más de 366 días de hoy**. Un socio que ya existía y cuyo anual sigue vigente se puede registrar con su fecha de inicio real.

**Errores** (siempre `AppError`, con detalles por campo):

| Caso                                                               | Respuesta                    |
| ------------------------------------------------------------------ | ---------------------------- |
| Faltan datos, tipos incorrectos, fechas inválidas                  | 422 `VALIDATION_ERROR`       |
| Campo prohibido (`valor`, `fechaVencimiento`…)                     | 422 `VALIDATION_ERROR`       |
| Ya habría vencido / empieza a más de 366 días                      | 422 `VALIDATION_ERROR`       |
| El período comparte un día con otra mensualidad                    | 409 `MEMBERSHIP_OVERLAP`     |
| El cliente está inactivo                                           | 409 `CLIENT_INACTIVE`        |
| La situación cambió desde la vista previa (renovar)                | 409 `RENEWAL_OUTDATED`       |
| Renovar sin mensualidades previas                                  | 409 `NO_PREVIOUS_MEMBERSHIP` |
| Otra operación guardó a la vez (ver [Concurrencia](#concurrencia)) | 409 `MEMBERSHIP_CONFLICT`    |
| Cliente inexistente                                                | 404 `CLIENT_NOT_FOUND`       |

## Concurrencia

**El problema (etapa 3):** `validarPeriodo` comprueba la superposición contra el historial que **leyó**. Si dos solicitudes leen el mismo historial a la vez, las dos lo dan por bueno y las dos guardan: períodos superpuestos y un doble cobro. El índice `(clienteId, fechaInicio)` solo frena las que empiezan **el mismo día**; no ve dos períodos con inicios distintos que se pisan (p. ej. un mensual desde el 10 y un anual desde el 20).

**Por qué una transacción sola no lo arregla:** con el aislamiento por _snapshot_ de MongoDB, las dos transacciones leen lo mismo y escriben documentos **distintos**: no hay conflicto de escritura y las dos confirman. Se necesitaría además escribir un documento común (un contador en el cliente) en cada operación. Las transacciones tampoco funcionan en un MongoDB independiente.

**La solución (sin transacciones):** toda mensualidad nueva **reclama un número de orden** (`secuencia` = el mayor del historial leído + 1) y MongoDB **no permite dos con el mismo número para un cliente** (índice único parcial `cliente_secuencia_unica`). Dos operaciones que parten del mismo historial reclaman el mismo número: una gana; la otra recibe un E11000 que la API convierte en **409 `MEMBERSHIP_CONFLICT`**. Una operación que leyó **después** de la primera ya ve su mensualidad y se valida contra ella. Por tanto, **toda mensualidad aceptada se validó contra todas las anteriores**.

- **No se reintenta automáticamente.** Reintentar convertiría un doble clic en dos cobros. Quien opera ve el 409 («Revisa su historial antes de volver a intentarlo») y decide.
- Si las dos operaciones son idénticas (mismo día de inicio, mismo número), MongoDB informa del primer índice que viola (`cliente_inicio_unico` o `cliente_secuencia_unica`): cualquiera de los dos las frena. El caso que **solo** frena el índice del número de orden es el de fechas distintas y superpuestas.
- El panel envía la fecha de inicio que mostró la vista previa: si otra persona renovó mientras tanto, la renovación se rechaza (`RENEWAL_OUTDATED`) en lugar de registrar una segunda.
- **Carrera residual aceptada:** desactivar a un cliente justo mientras otra persona le registra una mensualidad puede dejar una mensualidad válida en un cliente que acaba de quedar inactivo. No hay incoherencia (la mensualidad pertenece a un cliente que existe) y nada se pierde.

**Cómo se demostró** (no solo se afirma): una BARRERA detiene a N operaciones justo después de leer el historial para que **todas** partan del mismo y luego guarden a la vez (el peor entrelazado posible, siempre y no por suerte). Resultado, tanto con réplicas en memoria como contra **MongoDB real**: con 2 y con 10 renovaciones simultáneas, **una se guarda y las demás reciben el 409**, el historial queda sin superposiciones y con números de orden consecutivos. Cada garantía lleva su **control negativo**: la misma prueba **sin** el índice (borrado de verdad en MongoDB) **sí crea períodos superpuestos**, y al restaurar el índice vuelve la protección. Además, 150 rondas aleatorias reproducibles con réplicas y 30 contra MongoDB real, sin barrera.

## Código de cliente

Identificador interno que se ve en el panel (búsqueda, carné): **no es la cédula**. La consulta pública de mensualidad **ya no lo usa**; se consulta con el documento y los últimos 4 dígitos del teléfono (ver [`consulta-publica.md`](consulta-publica.md)).

```
FG-K7M3P-9XQ2R   (como se muestra)        FGK7M3P9XQ2R   (como se guarda)
```

- Diez caracteres aleatorios de un alfabeto de 30 símbolos (≈ 5,9 × 10¹⁴ combinaciones, unos 49 bits). El prefijo `FG` solo ayuda a reconocerlo.
- Se genera con `crypto.randomInt` (generador criptográficamente seguro, sin sesgo de módulo). `Math.random` no sirve: es predecible; una prueba lo vigila.
- No es secuencial ni se deriva de ningún dato del cliente. **El cliente no puede elegirlo ni modificarlo**: el validador de entrada lo rechaza, y el esquema lo marca inmutable.
- El alfabeto excluye `0/O`, `1/I/L` y `U`, que se confunden al leerlos o dictarlos.
- Se normaliza (mayúsculas, sin guiones ni espacios) al guardar y al buscar: `fg-k7m3p-9xq2r` encuentra `FGK7M3P9XQ2R`.
- La unicidad la garantiza el **índice único**, no el generador. Con ese espacio una colisión es prácticamente imposible; si ocurriera, el alta falla con clave duplicada sobre `codigoCliente` y el servicio **genera otro código y reintenta** (hasta 3 veces); un documento repetido, en cambio, no se reintenta.

El código no da acceso a nada en la parte pública. La consulta pública usa el **documento** (que no es un secreto) y los **4 últimos dígitos del teléfono**: lo que eso protege y lo que no está en [`consulta-publica.md`](consulta-publica.md#riesgo-que-conviene-conocer).

## Integridad: qué garantiza cada regla

| Regla                                                                                     | Dónde se garantiza                                                                     | Si se viola                                      |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Cliente sin nombre / documento                                                            | Validador de entrada y esquema                                                         | 422                                              |
| Documento duplicado                                                                       | Índice único de MongoDB                                                                | 409 `DUPLICATE_KEY`                              |
| Código de cliente duplicado                                                               | Índice único de MongoDB                                                                | se genera otro; si no, 409 `DUPLICATE_KEY`       |
| Correo de administrador duplicado                                                         | Índice único de MongoDB                                                                | 409 `DUPLICATE_KEY`                              |
| Mensualidad sin cliente / con id inválido                                                 | Esquema (`required`, `ObjectId`)                                                       | 422 / 400                                        |
| Referencia a un cliente inexistente                                                       | Validador asíncrono del esquema, al **crear**                                          | 422                                              |
| Fechas inconsistentes o con formato incorrecto                                            | Validadores de entrada y de esquema                                                    | 422                                              |
| Modalidad que no es una de las tres                                                       | Catálogo, validador de entrada y `enum` del esquema                                    | 422                                              |
| Precio o vencimiento enviados por el formulario                                           | Lista blanca del validador de entrada                                                  | 422                                              |
| Duración o vencimiento que no cuadran con el plan                                         | Esquema (solo mensualidades nuevas)                                                    | 422                                              |
| Importes ≤ 0, decimales o fuera de rango                                                  | Validadores de entrada y de esquema                                                    | 422                                              |
| Inicio repetido en un cliente                                                             | Índice único `(clienteId, fechaInicio)`                                                | 409 `MEMBERSHIP_CONFLICT`                        |
| Número de orden repetido (operaciones simultáneas)                                        | Índice único parcial `(clienteId, secuencia)`                                          | 409 `MEMBERSHIP_CONFLICT`                        |
| **Períodos que se solapan**                                                               | `validarPeriodo` (lo que se lee) **+** el índice anterior (lo que se escribe a la vez) | 409 `MEMBERSHIP_OVERLAP` / `MEMBERSHIP_CONFLICT` |
| Propiedades no permitidas                                                                 | Lista blanca del validador + `strict: "throw"` del esquema                             | 422 / error                                      |
| Cambiar `valor`, `modalidad`, `duracionMeses`, `secuencia`, `clienteId` o `codigoCliente` | `immutable` del esquema                                                                | `doc.save()` falla; `updateOne` los descarta     |
| Modificar o borrar una mensualidad por la API                                             | No existe la ruta (405)                                                                | 405 `METHOD_NOT_ALLOWED`                         |
| Guardar una contraseña en texto plano                                                     | Esquema (forma de bcrypt) y ausencia de campo `password`                               | 422 / error                                      |

## Decisiones de diseño

- **Fechas como texto, no `Date`.** Ver [Fechas y zona horaria](#fechas-y-zona-horaria). La alternativa habitual (`Date` a medianoche UTC) funciona, pero obliga a convertir en cada frontera (JSON, consultas, pantalla), y un solo olvido da un error de un día.
- **El estado no se guarda.** Caduca a medianoche. Tampoco se guardan «es la última» ni «es la actual»: se deducen de las fechas (que además no pueden desincronizarse). (`secuencia` **sí** se guarda, pero no es un derivado: es el número que reclama cada operación y es lo que la protege de las simultáneas.)
- **Sin campo `anulada` ni «estado administrativo».** Se consideró para corregir registros erróneos sin borrarlos, pero obligaría a filtrarlas en cada consulta, cálculo de estado y comprobación de solapes. La etapa 5 **prohíbe editar y borrar** lo registrado. **Consecuencia: no hay forma de corregir desde el panel una mensualidad registrada por error** (por ejemplo, un plan equivocado). La vista previa con confirmación y las guardas de fecha son la mitigación; una corrección hoy exige intervenir la base de datos a mano. Si el negocio lo necesita, se añadirá una anulación con auditoría (quién y por qué) en una etapa futura.
- **`valor` inmutable.** Protege la historia contra una edición o un reajuste masivo por error.
- **Sin puntero «última mensualidad» en el cliente.** Sería información derivable y un dato más que mantener sincronizado (y reabriría el problema de concurrencia en dos colecciones).
- **El listado de mensualidades muestra la última de cada cliente ACTIVO**, no cada registro: un historial de 12 mensuales llenaría de «vencidas» que ya están renovadas. Los clientes inactivos quedan fuera de los listados y de los contadores del resumen; su historial completo está en su ficha.
- **Desactivar, no borrar.** Un cliente inactivo conserva el historial; su documento sigue ocupado (para volver se reactiva, no se registra de nuevo); y no admite mensualidades nuevas hasta reactivarlo.
- **`documento` sin tipo.** Una cédula y un pasaporte con el mismo número chocarían. Es muy improbable y añadir el tipo complicaría la búsqueda; se revisa si hace falta.
- **Sin quién registró cada mensualidad.** No se pidió; añadirlo obligaría a guardar el administrador en cada registro. Si se quiere auditoría, va junto a la anulación.

## Limitaciones conocidas

1. **Los períodos superpuestos se impiden con la combinación `validarPeriodo` + índice del número de orden**, no con una restricción de exclusión (MongoDB no las tiene). Es sólido contra operaciones simultáneas de **un mismo cliente** (probado), pero depende de que **todas** las mensualidades nuevas se creen por el servicio: una inserción manual que reclame un número cualquiera podría saltarse la validación de períodos.
2. **No hay anulación ni corrección** de una mensualidad registrada (ver Decisiones).
3. **No hay protección de borrado en cascada.** Si se elimina un cliente a mano en la base de datos, sus mensualidades quedarían huérfanas. Ninguna ruta de la API borra clientes.
4. **La existencia del cliente se comprueba al crear** la mensualidad, no después.
5. **`updateOne` / `findOneAndUpdate` descartan en silencio** los campos inmutables. Para editar, usa `doc.save()` (falla con un error claro). Y un cambio de nombre hecho con `updateOne` **no** actualiza `nombreBusqueda`.
6. **Año 2000-2100** para las fechas. Una mensualidad fuera de ese rango se rechaza.
7. **Búsqueda «contiene» sin índice.** Vale para miles de clientes; con decenas de miles habría que pasar a Atlas Search.
8. **Persistencia verificada en un MongoDB real efímero (8.2.6), no en Atlas.** Atlas M0 (versión, límites de la capa gratuita) no se ha probado: ver la lista de lo no verificado en [`panel-administrativo.md`](./panel-administrativo.md#qué-no-está-verificado).
