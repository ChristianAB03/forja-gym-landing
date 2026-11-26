import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { describeDatabaseError } from "../src/utils/describeDatabaseError.js";
import { logger } from "../src/utils/logger.js";
import { redactSecrets } from "../src/utils/redact.js";

const CLAVE = "clave-super-secreta";

describe("redactSecrets", () => {
  it("oculta usuario y contraseña de mongodb:// y mongodb+srv://", () => {
    for (const scheme of ["mongodb://", "mongodb+srv://"]) {
      const out = redactSecrets(
        `falló ${scheme}admin:${CLAVE}@cluster0.example.net/forja`
      );
      assert.ok(!out.includes(CLAVE));
      assert.ok(!out.includes("admin"));
      assert.ok(out.includes(`${scheme}***:***@cluster0.example.net/forja`));
    }
  });

  it("oculta varias URIs y contraseñas con @ sin codificar", () => {
    const out = redactSecrets(
      `a mongodb://u:p@ss@h1/db y mongodb://x:${CLAVE}@h2/db`
    );
    assert.ok(!out.includes("p@ss"));
    assert.ok(!out.includes(CLAVE));
  });

  it("no toca URIs sin credenciales ni texto ajeno", () => {
    const text =
      "conectando a mongodb://localhost:27017/forja?x=a@b y https://example.com";
    assert.equal(redactSecrets(text), text);
  });
});

describe("redactSecrets: sesiones y contraseñas", () => {
  // Un JWT con la forma real (cabecera.carga.firma en base64url), sin ser de nadie.
  const JWT_FALSO =
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI2NWYxYTJiM2M0ZDVlNmY3MDgxOTJhM2IifQ.c2lnbmF0dXJlLWRlLXBydWViYS0xMjM0NTY3ODkw";

  it("oculta el token de una cabecera Authorization: Bearer, sin distinguir mayúsculas", () => {
    for (const esquema of ["Bearer", "bearer", "BEARER"]) {
      const out = redactSecrets(`Authorization: ${esquema} ${JWT_FALSO}`);
      assert.ok(!out.includes(JWT_FALSO), esquema);
      assert.ok(!out.includes("eyJ"), esquema);
      assert.match(out, /Authorization: Bearer \*\*\*/i);
    }
  });

  it("oculta un JWT suelto, esté donde esté", () => {
    const out = redactSecrets(`falló la sesión ${JWT_FALSO} para el usuario`);
    assert.ok(!out.includes(JWT_FALSO));
    assert.equal(out, "falló la sesión [JWT] para el usuario");
  });

  it("oculta los valores de campos sensibles de un JSON y respeta los demás", () => {
    const json = JSON.stringify({
      nombre: "Ana Prueba",
      email: "ana@forja-prueba.test",
      password: "valor-secreto-1",
      passwordHash: "valor-secreto-2",
      contraseña: "valor-secreto-3",
      token: "valor-secreto-4",
      authorization: "valor-secreto-5",
      JWT_SECRET: "valor-secreto-6",
      tokenType: "Bearer",
    });
    const out = redactSecrets(`cuerpo recibido: ${json}`);

    for (let i = 1; i <= 6; i++)
      assert.ok(!out.includes(`valor-secreto-${i}`), `valor ${i}`);
    assert.ok(out.includes('"nombre":"Ana Prueba"'));
    assert.ok(
      out.includes('"tokenType":"Bearer"'),
      "tokenType no es un campo sensible"
    );
    assert.ok(out.includes('"password":"***"'));
  });

  it("oculta TODO el valor aunque contenga comillas escapadas", () => {
    const json = JSON.stringify({ password: 'ab"cd\\"ef', otro: "visible" });
    const out = redactSecrets(json);

    assert.ok(!out.includes("ab"), out);
    assert.ok(!out.includes("cd"), out);
    assert.ok(!out.includes("ef"), out);
    assert.ok(out.includes('"otro":"visible"'));
  });

  it("no altera texto corriente que solo menciona estas palabras", () => {
    for (const texto of [
      "Tu sesión expiró. Inicia sesión de nuevo.",
      "El token de la API tiene 3 partes",
      "Inicio de sesión rechazado (motivo: contraseña incorrecta).",
      "un password no se imprime nunca",
      'respuesta: {"tokenType":"Bearer","expiresIn":7200}',
    ]) {
      assert.equal(redactSecrets(texto), texto);
    }
  });

  it("ante la duda oculta de MÁS: lo que sigue a «Bearer» se tapa aunque no sea un token", () => {
    // Es una red de seguridad: es preferible tapar una palabra que filtrar un token.
    assert.equal(redactSecrets("bearer es el esquema"), "bearer *** el esquema");
  });

  it("es lineal: una entrada patológica larga se procesa al instante", () => {
    const inicio = performance.now();
    redactSecrets(`"password":"${'\\"'.repeat(20000)}`);
    redactSecrets(`Bearer ${"a".repeat(50000)}`);
    redactSecrets(`eyJ${"a".repeat(50000)}.${"b".repeat(50000)}`);
    assert.ok(performance.now() - inicio < 500, "tardó demasiado: posible ReDoS");
  });
});

describe("logger", () => {
  afterEach(() => mock.restoreAll());

  it("antepone fecha y nivel, y escribe en la salida correcta", () => {
    const info = mock.method(console, "log", () => {});
    const warn = mock.method(console, "warn", () => {});
    const error = mock.method(console, "error", () => {});

    logger.info("hola");
    logger.warn("cuidado");
    logger.error("mal");

    assert.match(
      info.mock.calls[0].arguments[0],
      /^\d{4}-\d{2}-\d{2}T[\d:.]+Z INFO {2}hola$/
    );
    assert.match(warn.mock.calls[0].arguments[0], /WARN {2}cuidado$/);
    assert.match(error.mock.calls[0].arguments[0], /ERROR mal$/);
  });

  it("nunca escribe credenciales, ni en textos ni dentro de errores u objetos", () => {
    const spy = mock.method(console, "error", () => {});
    const uri = `mongodb+srv://admin:${CLAVE}@cluster0.example.net/forja`;

    logger.error(`texto ${uri}`);
    logger.error("error:", new Error(`no conecta a ${uri}`));
    logger.error({ uri });

    assert.equal(spy.mock.callCount(), 3);
    for (const call of spy.mock.calls) {
      assert.ok(!call.arguments[0].includes(CLAVE), call.arguments[0]);
    }
  });
});

describe("describeDatabaseError", () => {
  const error = (name, message, extra = {}) =>
    Object.assign(new Error(message), { name, ...extra });

  const cases = [
    {
      label: "URI con formato inválido",
      err: error(
        "MongoParseError",
        "Invalid scheme, expected connection string to start with mongodb://"
      ),
      expected: /MONGODB_URI tiene un formato inválido/,
    },
    {
      label: "autenticación fallida (Atlas: bad auth)",
      err: error("MongoServerError", "bad auth : authentication failed", {
        code: 8000,
      }),
      expected: /Autenticación fallida.*Database Access/,
    },
    {
      // Error real observado: la consulta SRV falla con un Error genérico, sin
      // nombre propio; por eso se detecta por el mensaje y no por la clase.
      label: "SRV bloqueado por la red (llega como Error genérico)",
      err: error(
        "Error",
        "querySrv ECONNREFUSED _mongodb._tcp.cluster0.example.net"
      ),
      expected: /DNS.*mongodb:\/\//,
    },
    {
      label: "host que no resuelve (clúster pausado)",
      err: error(
        "MongoServerSelectionError",
        "getaddrinfo ENOTFOUND cluster0-shard-00-00.example.net"
      ),
      expected: /pausado/,
    },
    {
      label: "IP no autorizada o clúster inalcanzable (error del driver)",
      err: error(
        "MongoServerSelectionError",
        "Server selection timed out after 10000 ms"
      ),
      expected: /Network Access/,
    },
    {
      // Error real observado: Mongoose envuelve el del driver con otro nombre.
      label: "IP no autorizada o clúster inalcanzable (envuelto por Mongoose)",
      err: error(
        "MongooseServerSelectionError",
        "connect ECONNREFUSED 127.0.0.1:1"
      ),
      expected: /Network Access/,
    },
    {
      label: "el usuario no tiene permisos para crear colecciones o índices",
      err: error(
        "MongoServerError",
        'not authorized on forja-gym to execute command { createIndexes: "clientes" }',
        { code: 13 }
      ),
      expected: /rol readWrite/,
    },
    {
      label: "datos duplicados que impiden crear un índice único",
      err: error(
        "MongoServerError",
        'E11000 duplicate key error collection: forja-gym.clientes index: documento_unico dup key: { documento: "1012345678" }',
        { code: 11000 }
      ),
      expected: /datos duplicados.*documento_unico/s,
    },
    {
      label: "error desconocido",
      err: error("OtroError", "algo raro"),
      expected: /No se pudo completar la conexión.*OtroError: algo raro/,
    },
  ];

  for (const { label, err, expected } of cases) {
    it(`explica la causa probable: ${label}`, () => {
      assert.match(describeDatabaseError(err), expected);
    });
  }

  it("nunca incluye credenciales aunque el error del driver arrastre la URI", () => {
    const err = error(
      "MongoServerSelectionError",
      `no se pudo conectar a mongodb+srv://admin:${CLAVE}@cluster0.example.net/forja`
    );
    const message = describeDatabaseError(err);

    assert.ok(!message.includes(CLAVE));
    assert.ok(!message.includes("admin"));
  });

  it("al fallar un índice único no repite el valor duplicado (es un dato personal)", () => {
    const err = error(
      "MongoServerError",
      'E11000 duplicate key error collection: forja-gym.clientes index: documento_unico dup key: { documento: "1012345678" }',
      { code: 11000 }
    );
    const message = describeDatabaseError(err);

    assert.ok(!message.includes("1012345678"), message);
    assert.match(message, /dup key: \{…\}/);
  });

  it("tolera errores raros (undefined, texto) sin lanzar", () => {
    assert.match(
      describeDatabaseError(undefined),
      /No se pudo completar la conexión/
    );
    assert.match(describeDatabaseError("fallo en texto"), /fallo en texto/);
  });
});
