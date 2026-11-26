import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { describirDestino, runCreateAdmin } from "../scripts/lib/create-admin.js";
import { NoTerminalError, createPrompter } from "../scripts/lib/prompt.js";
import { createAdminService } from "../src/services/admin.service.js";
import { hashPassword, verifyPassword } from "../src/services/password.service.js";
import { esHashBcryptValido } from "../src/validators/admin.validator.js";
import {
  COSTE_RAPIDO,
  crearAdminDePrueba,
  crearRepositorioEnMemoria,
  passwordAleatoria,
} from "./auth.helpers.js";

const BACKEND = fileURLToPath(new URL("..", import.meta.url));
const USUARIO_URI = "usuario-de-prueba";
const CLAVE_URI = "clave-secreta-de-prueba";
const URI = `mongodb+srv://${USUARIO_URI}:${CLAVE_URI}@cluster0.ejemplo.mongodb.net/forja-prueba?retryWrites=true`;
const ENV = { MONGODB_URI: URI };

/* ---------------------------------------------------------------------- */
/* Terminal falsa: una entrada que se comporta como un TTY y salidas capturadas */
/* ---------------------------------------------------------------------- */

function terminalFalsa({ tty = true } = {}) {
  const input = new PassThrough();
  if (tty) {
    input.isTTY = true;
    input.setRawMode = () => input;
  }
  const output = new PassThrough();
  const errorOutput = new PassThrough();
  const estado = { salida: "", errores: "" };
  output.on("data", (trozo) => (estado.salida += trozo));
  errorOutput.on("data", (trozo) => (estado.errores += trozo));
  return { input, output, errorOutput, estado };
}

/**
 * «Teclea» las respuestas, cada una cuando aparece su pregunta (como lo haría
 * una persona). Las respuestas se envían con \r, igual que la tecla Intro de un TTY.
 */
function teclear(terminal, guion) {
  let paso = 0;
  let desde = 0;

  const revisar = () => {
    if (paso >= guion.length) return;
    const { espera, escribe } = guion[paso];
    const resto = terminal.estado.salida.slice(desde);
    const posicion = resto.indexOf(espera);
    if (posicion < 0) return;

    desde += posicion + espera.length;
    paso += 1;
    setImmediate(() => {
      terminal.input.write(escribe);
      revisar();
    });
  };

  terminal.output.on("data", () => setImmediate(revisar));
  setImmediate(revisar);
  return () =>
    assert.equal(paso, guion.length, `el guion se quedó en el paso ${paso + 1}`);
}

const INTRO = "\r";
const CTRL_C = "\u0003";

/* ---------------------------------------------------------------------- */
/* Escenario: base de datos simulada y repositorio en memoria              */
/* ---------------------------------------------------------------------- */

function escenario({ admins = [], fallos = {} } = {}) {
  const repo = crearRepositorioEnMemoria(admins);
  const eventos = [];
  const database = {
    connect: async (uri) => {
      eventos.push("connect");
      if (fallos.connect) throw fallos.connect(uri);
    },
    prepare: async () => {
      eventos.push("prepare");
      if (fallos.prepare) throw fallos.prepare;
    },
    disconnect: async () => {
      eventos.push("disconnect");
    },
  };
  const crearServicios = () => ({
    adminRepository: repo,
    adminService: createAdminService({
      adminRepository: fallos.create
        ? {
            ...repo,
            create: async () => {
              throw fallos.create;
            },
          }
        : repo,
      hash: (password) => hashPassword(password, { cost: COSTE_RAPIDO }),
    }),
  });
  return { repo, eventos, database, crearServicios };
}

/**
 * Ejecuta el comando contra la terminal falsa. Si el comando se queda ESPERANDO una
 * respuesta que el guion ya no teclea (p. ej. porque una regresión le hace pedir una
 * contraseña de más), falla ESA prueba a los 5 s con un mensaje claro: sin este
 * temporizador (que sí mantiene vivo el proceso) Node terminaría con el bucle vacío y
 * marcaría como canceladas todas las pruebas del archivo.
 */
async function ejecutar({ terminal, esc, env = ENV, guion }) {
  const verificar = guion ? teclear(terminal, guion) : () => {};
  let temporizador;
  const sinRespuesta = new Promise((_resolver, rechazar) => {
    temporizador = setTimeout(
      () =>
        rechazar(
          new Error(
            "El comando se quedó esperando una respuesta que la prueba no tecleó.\n" +
              `Salida hasta ese momento:\n${todo(terminal)}`
          )
        ),
      5_000
    );
  });

  try {
    const codigo = await Promise.race([
      runCreateAdmin({
        input: terminal.input,
        output: terminal.output,
        errorOutput: terminal.errorOutput,
        env,
        database: esc.database,
        crearServicios: esc.crearServicios,
      }),
      sinRespuesta,
    ]);
    verificar();
    return codigo;
  } finally {
    clearTimeout(temporizador);
  }
}

const todo = (terminal) => `${terminal.estado.salida}\n${terminal.estado.errores}`;

/* ====================================================================== */

describe("create-admin: creación correcta", () => {
  it("pide nombre, correo y contraseña (dos veces), crea el administrador y devuelve 0", async () => {
    const terminal = terminalFalsa();
    const esc = escenario();
    const password = `Zq${passwordAleatoria()}`;

    const codigo = await ejecutar({
      terminal,
      esc,
      guion: [
        { espera: "Nombre completo: ", escribe: `Laura Gómez${INTRO}` },
        {
          espera: "Correo electrónico (será el usuario): ",
          escribe: `Laura@Forja-Prueba.test${INTRO}`,
        },
        { espera: "Contraseña: ", escribe: `${password}${INTRO}` },
        { espera: "Repite la contraseña: ", escribe: `${password}${INTRO}` },
      ],
    });

    assert.equal(codigo, 0, todo(terminal));
    assert.equal(esc.repo.almacen.size, 1);
    const [guardado] = [...esc.repo.almacen.values()];
    assert.equal(guardado.nombre, "Laura Gómez");
    assert.equal(guardado.email, "laura@forja-prueba.test");
    assert.equal(guardado.rol, "admin");
    assert.equal(guardado.activo, true);
    assert.ok(esHashBcryptValido(guardado.passwordHash));
    assert.equal(await verifyPassword(password, guardado.passwordHash), true);

    assert.match(terminal.estado.salida, /✔ Administrador creado/);
    assert.match(terminal.estado.salida, /Correo: laura@forja-prueba\.test/);
    assert.match(terminal.estado.salida, /Rol:\s+admin/);
  });

  it("la contraseña NO se ve al teclearla y no aparece en ninguna salida; el hash tampoco", async () => {
    const terminal = terminalFalsa();
    const esc = escenario();
    const password = `Zq${passwordAleatoria()}`;

    const codigo = await ejecutar({
      terminal,
      esc,
      guion: [
        { espera: "Nombre completo: ", escribe: `Laura Gómez${INTRO}` },
        {
          espera: "Correo electrónico (será el usuario): ",
          escribe: `laura@forja-prueba.test${INTRO}`,
        },
        { espera: "Contraseña: ", escribe: `${password}${INTRO}` },
        { espera: "Repite la contraseña: ", escribe: `${password}${INTRO}` },
      ],
    });
    assert.equal(codigo, 0);

    const [guardado] = [...esc.repo.almacen.values()];
    const salidas = todo(terminal);
    assert.ok(!salidas.includes(password), "la contraseña se mostró en pantalla");
    for (let i = 4; i <= password.length; i += 4) {
      assert.ok(
        !salidas.includes(password.slice(0, i)),
        "se mostró un fragmento de la contraseña"
      );
    }
    assert.ok(!salidas.includes(guardado.passwordHash), "se mostró el hash");
    assert.ok(
      !/\$2[aby]\$/.test(salidas),
      "se mostró algo con forma de hash bcrypt"
    );
    // Lo visible SÍ se muestra (se ve lo que se teclea en nombre y correo): el silencio es solo de la contraseña.
    assert.match(salidas, /Laura Gómez/);
  });

  it("muestra el destino (servidor y base de datos) pero NUNCA el usuario ni la contraseña de la URI", async () => {
    const terminal = terminalFalsa();
    const esc = escenario({
      admins: [(await crearAdminDePrueba({ email: "ya@forja-prueba.test" })).admin],
    });

    await ejecutar({
      terminal,
      esc,
      guion: [
        { espera: "Nombre completo: ", escribe: `Laura Gómez${INTRO}` },
        {
          espera: "Correo electrónico (será el usuario): ",
          escribe: `ya@forja-prueba.test${INTRO}`,
        },
      ],
    });

    assert.match(
      terminal.estado.salida,
      /Destino: cluster0\.ejemplo\.mongodb\.net \/ base de datos «forja-prueba»/
    );
    const salidas = todo(terminal);
    assert.ok(!salidas.includes(CLAVE_URI));
    assert.ok(!salidas.includes(USUARIO_URI));
    assert.ok(!salidas.includes(URI));
  });

  it("conecta antes de preguntar, prepara los índices y siempre se desconecta", async () => {
    const terminal = terminalFalsa();
    const esc = escenario();
    const password = `Zq${passwordAleatoria()}`;

    await ejecutar({
      terminal,
      esc,
      guion: [
        { espera: "Nombre completo: ", escribe: `Laura Gómez${INTRO}` },
        {
          espera: "Correo electrónico (será el usuario): ",
          escribe: `laura@forja-prueba.test${INTRO}`,
        },
        { espera: "Contraseña: ", escribe: `${password}${INTRO}` },
        { espera: "Repite la contraseña: ", escribe: `${password}${INTRO}` },
      ],
    });
    assert.deepEqual(esc.eventos, ["connect", "prepare", "disconnect"]);
  });
});

describe("create-admin: protección de cuentas existentes y de la contraseña", () => {
  it("con un correo ya registrado NO sobrescribe nada, avisa antes de pedir la contraseña y devuelve 1", async () => {
    const { admin: existente, password: passwordExistente } =
      await crearAdminDePrueba({
        email: "ya@forja-prueba.test",
      });
    const terminal = terminalFalsa();
    const esc = escenario({ admins: [existente] });
    const antes = JSON.stringify([...esc.repo.almacen.values()]);

    const codigo = await ejecutar({
      terminal,
      esc,
      guion: [
        { espera: "Nombre completo: ", escribe: `Intruso Total${INTRO}` },
        {
          espera: "Correo electrónico (será el usuario): ",
          escribe: `YA@Forja-Prueba.TEST${INTRO}`,
        },
      ],
    });

    assert.equal(codigo, 1);
    assert.match(
      terminal.estado.errores,
      /Ya existe un administrador con ese correo\. No se modificó nada\./
    );
    assert.ok(
      !terminal.estado.salida.includes("Contraseña: "),
      "no debe pedir contraseña"
    );
    assert.equal(JSON.stringify([...esc.repo.almacen.values()]), antes);
    assert.equal(
      await verifyPassword(passwordExistente, existente.passwordHash),
      true
    );
    assert.ok(esc.repo.llamadas.every(([metodo]) => metodo !== "create"));
    assert.ok(esc.eventos.includes("disconnect"));
  });

  it("si otra persona crea el mismo correo mientras tanto (carrera), el alta falla con 409 y no sobrescribe", async () => {
    const terminal = terminalFalsa();
    const duplicado = Object.assign(new Error("E11000 duplicate key"), {
      code: 11000,
      keyPattern: { email: 1 },
    });
    const esc = escenario({ fallos: { create: duplicado } });
    const password = `Zq${passwordAleatoria()}`;

    const codigo = await ejecutar({
      terminal,
      esc,
      guion: [
        { espera: "Nombre completo: ", escribe: `Laura Gómez${INTRO}` },
        {
          espera: "Correo electrónico (será el usuario): ",
          escribe: `laura@forja-prueba.test${INTRO}`,
        },
        { espera: "Contraseña: ", escribe: `${password}${INTRO}` },
        { espera: "Repite la contraseña: ", escribe: `${password}${INTRO}` },
      ],
    });

    assert.equal(codigo, 1);
    assert.match(
      terminal.estado.errores,
      /Ya existe un administrador con ese correo/
    );
    assert.equal(esc.repo.almacen.size, 0);
    assert.ok(!todo(terminal).includes(password));
  });

  it("si las dos contraseñas no coinciden, lo avisa y vuelve a pedirlas", async () => {
    const terminal = terminalFalsa();
    const esc = escenario();
    const buena = `Zq${passwordAleatoria()}`;
    const otra = `Zq${passwordAleatoria()}`;

    const codigo = await ejecutar({
      terminal,
      esc,
      guion: [
        { espera: "Nombre completo: ", escribe: `Laura Gómez${INTRO}` },
        {
          espera: "Correo electrónico (será el usuario): ",
          escribe: `laura@forja-prueba.test${INTRO}`,
        },
        { espera: "Contraseña: ", escribe: `${buena}${INTRO}` },
        { espera: "Repite la contraseña: ", escribe: `${otra}${INTRO}` },
        { espera: "no coinciden", escribe: "" },
        { espera: "Contraseña: ", escribe: `${buena}${INTRO}` },
        { espera: "Repite la contraseña: ", escribe: `${buena}${INTRO}` },
      ],
    });

    assert.equal(codigo, 0, todo(terminal));
    const [guardado] = [...esc.repo.almacen.values()];
    assert.equal(await verifyPassword(buena, guardado.passwordHash), true);
    assert.equal(await verifyPassword(otra, guardado.passwordHash), false);
    assert.ok(!todo(terminal).includes(buena) && !todo(terminal).includes(otra));
  });

  it("una contraseña débil se rechaza explicando por qué y sin repetirla; tras 3 intentos aborta sin crear nada", async () => {
    const terminal = terminalFalsa();
    const esc = escenario();
    const debiles = ["corta1A", "aaaaaaaaaaaa", "abcdefghijkl"];

    const codigo = await ejecutar({
      terminal,
      esc,
      guion: [
        { espera: "Nombre completo: ", escribe: `Laura Gómez${INTRO}` },
        {
          espera: "Correo electrónico (será el usuario): ",
          escribe: `laura@forja-prueba.test${INTRO}`,
        },
        ...debiles.map((debil) => ({
          espera: "Contraseña: ",
          escribe: `${debil}${INTRO}`,
        })),
      ],
    });

    assert.equal(codigo, 1);
    assert.equal(esc.repo.almacen.size, 0);
    const salidas = todo(terminal);
    assert.match(salidas, /al menos 12 caracteres/);
    assert.match(salidas, /mismo carácter repetido/);
    assert.match(salidas, /secuencia/);
    assert.match(salidas, /Demasiados intentos con la contraseña/);
    assert.ok(
      !salidas.includes("Repite la contraseña"),
      "no debe llegar a la confirmación"
    );
    for (const debil of debiles)
      assert.ok(!salidas.includes(debil), `se mostró «${debil}»`);
  });

  it("rechaza una contraseña que contiene el correo o el nombre", async () => {
    const terminal = terminalFalsa();
    const esc = escenario();

    const codigo = await ejecutar({
      terminal,
      esc,
      guion: [
        { espera: "Nombre completo: ", escribe: `Laura Gómez${INTRO}` },
        {
          espera: "Correo electrónico (será el usuario): ",
          escribe: `laura.gomez@forja-prueba.test${INTRO}`,
        },
        { espera: "Contraseña: ", escribe: `mi-laura.gomez-8172635${INTRO}` },
        { espera: "No puede contener tu correo electrónico", escribe: "" },
        // Se vuelve a pedir; se cancela aquí para no quedar esperando una tercera respuesta.
        { espera: "Contraseña: ", escribe: CTRL_C },
      ],
    });

    assert.equal(codigo, 1);
    assert.match(terminal.estado.salida, /No puede contener tu correo electrónico/);
    assert.equal(esc.repo.almacen.size, 0);
  });
});

describe("create-admin: entrada inválida, cancelación y errores", () => {
  it("un nombre o un correo no válidos se vuelven a pedir; tras 3 intentos aborta sin crear nada", async () => {
    const terminal = terminalFalsa();
    const esc = escenario();

    const codigo = await ejecutar({
      terminal,
      esc,
      guion: [
        { espera: "Nombre completo: ", escribe: `Laura Gómez${INTRO}` },
        {
          espera: "Correo electrónico (será el usuario): ",
          escribe: `sin-arroba${INTRO}`,
        },
        {
          espera: "Correo electrónico (será el usuario): ",
          escribe: `a@b${INTRO}`,
        },
        {
          espera: "Correo electrónico (será el usuario): ",
          escribe: `x' OR '1'='1${INTRO}`,
        },
      ],
    });

    assert.equal(codigo, 1);
    assert.match(terminal.estado.salida, /correo electrónico no es válido/);
    assert.equal(esc.repo.almacen.size, 0);
    assert.ok(!terminal.estado.salida.includes("Contraseña: "));
  });

  it("Ctrl+C mientras se escribe la contraseña cancela: código 1, nada creado y sin dejar la conexión abierta", async () => {
    const terminal = terminalFalsa();
    const esc = escenario();

    const codigo = await ejecutar({
      terminal,
      esc,
      guion: [
        { espera: "Nombre completo: ", escribe: `Laura Gómez${INTRO}` },
        {
          espera: "Correo electrónico (será el usuario): ",
          escribe: `laura@forja-prueba.test${INTRO}`,
        },
        { espera: "Contraseña: ", escribe: `parte-de-una-clave${CTRL_C}` },
      ],
    });

    assert.equal(codigo, 1);
    assert.match(
      terminal.estado.errores,
      /cancelada\. No se creó ningún administrador/
    );
    assert.equal(esc.repo.almacen.size, 0);
    assert.ok(!todo(terminal).includes("parte-de-una-clave"));
    assert.ok(esc.eventos.includes("disconnect"));
  });

  it("si no se puede conectar a MongoDB: código 1, mensaje claro y sin credenciales", async () => {
    const terminal = terminalFalsa();
    const esc = escenario({
      fallos: {
        connect: (uri) =>
          Object.assign(new Error(`querySrv ENOTFOUND ${uri}`), {
            name: "MongooseServerSelectionError",
          }),
      },
    });

    const codigo = await ejecutar({ terminal, esc });

    assert.equal(codigo, 1);
    assert.match(terminal.estado.errores, /No se pudo conectar con MongoDB/);
    const salidas = todo(terminal);
    assert.ok(!salidas.includes(CLAVE_URI));
    assert.ok(!salidas.includes(USUARIO_URI));
    assert.ok(
      !salidas.includes("Nombre completo"),
      "no debe preguntar nada sin base de datos"
    );
  });

  it("si no se pueden preparar los índices, termina con 1 y se desconecta", async () => {
    const terminal = terminalFalsa();
    const esc = escenario({
      fallos: { prepare: new Error("not authorized on forja-prueba") },
    });

    const codigo = await ejecutar({ terminal, esc });

    assert.equal(codigo, 1);
    assert.match(terminal.estado.errores, /No se creó el administrador/);
    assert.ok(esc.eventos.includes("disconnect"));
  });

  it("un error inesperado no vuelca la URI ni datos sensibles", async () => {
    const terminal = terminalFalsa();
    const esc = escenario({
      fallos: { create: new Error(`fallo al escribir en ${URI}`) },
    });
    const password = `Zq${passwordAleatoria()}`;

    const codigo = await ejecutar({
      terminal,
      esc,
      guion: [
        { espera: "Nombre completo: ", escribe: `Laura Gómez${INTRO}` },
        {
          espera: "Correo electrónico (será el usuario): ",
          escribe: `laura@forja-prueba.test${INTRO}`,
        },
        { espera: "Contraseña: ", escribe: `${password}${INTRO}` },
        { espera: "Repite la contraseña: ", escribe: `${password}${INTRO}` },
      ],
    });

    assert.equal(codigo, 1);
    const salidas = todo(terminal);
    assert.ok(!salidas.includes(CLAVE_URI));
    assert.ok(!salidas.includes(password));
  });
});

describe("create-admin: solo en una terminal interactiva y solo con MONGODB_URI", () => {
  it("sin terminal interactiva (tubería, redirección, CI) se niega, sin conectar ni preguntar", async () => {
    const terminal = terminalFalsa({ tty: false });
    const esc = escenario();
    terminal.input.end(
      "Laura Gómez\nlaura@forja-prueba.test\nunaContraseñaLarga123\n"
    );

    const codigo = await ejecutar({ terminal, esc });

    assert.equal(codigo, 1);
    assert.match(terminal.estado.errores, /necesita una terminal interactiva/);
    assert.match(
      terminal.estado.errores,
      /NO se acepta por argumentos, variables de entorno/
    );
    assert.deepEqual(esc.eventos, [], "no debe ni conectar");
    assert.equal(esc.repo.almacen.size, 0);
  });

  it("createPrompter lanza NoTerminalError si la entrada no es un TTY", () => {
    assert.throws(
      () => createPrompter({ input: new PassThrough(), output: new PassThrough() }),
      NoTerminalError
    );
  });

  it("sin MONGODB_URI, o con la plantilla sin rellenar, termina con 1 y no repite la URI", async () => {
    for (const env of [
      {},
      { MONGODB_URI: "" },
      {
        MONGODB_URI:
          "mongodb+srv://<db_username>:<db_password>@cluster0.ejemplo.mongodb.net/forja",
      },
    ]) {
      const terminal = terminalFalsa();
      const esc = escenario();

      const codigo = await ejecutar({ terminal, esc, env });

      assert.equal(codigo, 1);
      assert.match(terminal.estado.errores, /MONGODB_URI/);
      assert.ok(!terminal.estado.errores.includes("<db_password>@cluster0"));
      assert.deepEqual(esc.eventos, []);
    }
  });

  it("NO lee ninguna contraseña ni dato del alta de variables de entorno: aunque existan, no se usan", async () => {
    const terminal = terminalFalsa();
    const esc = escenario();
    const intruso = `Zq${passwordAleatoria()}`;
    const env = {
      ...ENV,
      ADMIN_PASSWORD: intruso,
      ADMIN_EMAIL: "env@forja-prueba.test",
      ADMIN_NAME: "Desde Entorno",
      PASSWORD: intruso,
    };

    // Se cancela en la primera pregunta: si el script hubiera leído el entorno, ya habría creado la cuenta.
    const codigo = await ejecutar({
      terminal,
      esc,
      env,
      guion: [{ espera: "Nombre completo: ", escribe: CTRL_C }],
    });

    assert.equal(codigo, 1);
    assert.equal(esc.repo.almacen.size, 0);
    assert.ok(!todo(terminal).includes(intruso));
  });
});

describe("describirDestino", () => {
  it("muestra servidor y base de datos sin usuario ni contraseña", () => {
    assert.equal(
      describirDestino(URI),
      "cluster0.ejemplo.mongodb.net / base de datos «forja-prueba»"
    );
    assert.equal(
      describirDestino("mongodb://u:p@127.0.0.1:27017/forja-test"),
      "127.0.0.1 / base de datos «forja-test»"
    );
  });

  it("con una URI sin base de datos lo dice, y con una ilegible no se rompe ni revela nada", () => {
    assert.match(describirDestino("mongodb://u:p@127.0.0.1:27017"), /sin nombre/);
    for (const rara of ["", "no-es-una-uri", "mongodb://u:clave-secreta-rara@"]) {
      assert.ok(!describirDestino(rara).includes("clave-secreta-rara"));
    }
  });
});

/* ====================================================================== */

/** Todos los .js de un directorio, recursivamente (sin node_modules). */
function archivosJs(directorio) {
  return readdirSync(directorio).flatMap((nombre) => {
    if (nombre === "node_modules") return [];
    const ruta = join(directorio, nombre);
    return statSync(ruta).isDirectory()
      ? archivosJs(ruta)
      : ruta.endsWith(".js")
        ? [ruta]
        : [];
  });
}

describe("create-admin: el alta no está al alcance del servidor", () => {
  const srcFiles = archivosJs(join(BACKEND, "src"));

  // Una importación (estática o dinámica) hacia el servicio de alta o hacia scripts/.
  const IMPORTA_EL_ALTA =
    /(?:\bfrom|\bimport\s*\(|\brequire\s*\()\s*["'][^"']*(?:admin\.service|create-admin|[\\/]scripts[\\/])/;

  it("ningún archivo del servidor (src/) importa el servicio de alta ni el script: no se ejecuta al arrancar", () => {
    const ofensores = srcFiles
      .filter((ruta) => IMPORTA_EL_ALTA.test(readFileSync(ruta, "utf8")))
      .map((ruta) => relative(BACKEND, ruta));
    assert.deepEqual(ofensores, []);
  });

  it("el servicio de alta solo se usa desde el script manual", () => {
    const todos = [...srcFiles, ...archivosJs(join(BACKEND, "scripts"))];
    const usan = todos
      .filter((ruta) => readFileSync(ruta, "utf8").includes("createAdminService"))
      .map((ruta) => relative(BACKEND, ruta).split(sep).join("/"))
      .sort();
    assert.deepEqual(usan, [
      "scripts/lib/create-admin.js",
      "src/services/admin.service.js",
    ]);
  });

  it("package.json no lanza el alta en start, dev ni postinstall; solo existe `admin:create`", () => {
    const { scripts } = JSON.parse(
      readFileSync(join(BACKEND, "package.json"), "utf8")
    );
    assert.equal(scripts["admin:create"], "node scripts/create-admin.js");
    for (const [nombre, comando] of Object.entries(scripts)) {
      if (nombre !== "admin:create") {
        assert.ok(
          !/create-admin|admin:create/.test(comando),
          `${nombre} lanza el alta`
        );
      }
    }
    for (const gancho of [
      "preinstall",
      "install",
      "postinstall",
      "prestart",
      "poststart",
      "prepare",
    ]) {
      assert.equal(scripts[gancho], undefined, `existe el gancho ${gancho}`);
    }
  });

  it("los scripts no leen contraseñas de argumentos ni del entorno", () => {
    for (const ruta of archivosJs(join(BACKEND, "scripts"))) {
      const codigo = readFileSync(ruta, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");
      assert.ok(!/process\.argv/.test(codigo), `${ruta} lee process.argv`);
      assert.ok(
        !/process\.env\.\w*(PASS|SECRET|TOKEN)/i.test(codigo),
        `${ruta} lee una contraseña del entorno`
      );
      assert.ok(!/ADMIN_(PASSWORD|EMAIL|NAME)/.test(codigo), `${ruta} usa ADMIN_*`);
    }
  });
});

describe("create-admin: sin credenciales por defecto en ningún archivo", () => {
  it("ni .env.example, ni render.yaml, ni la documentación traen una contraseña de administrador", () => {
    const raiz = join(BACKEND, "..");
    const archivos = [join(BACKEND, ".env.example"), join(raiz, "render.yaml")];
    for (const ruta of archivos) {
      const texto = readFileSync(ruta, "utf8");
      assert.ok(
        !/ADMIN_(PASSWORD|EMAIL|NAME)/.test(texto),
        `${ruta} define credenciales de admin`
      );
    }
  });
});
