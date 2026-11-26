import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { inspect } from "node:util";
import {
  ConfigError,
  JWT_SECRET_MIN_LENGTH,
  loadConfig,
  loadEnvFile,
  loadMongoUri,
} from "../src/config/env.js";
import { TEST_ENV } from "./helpers.js";

/** Devuelve los problemas que reporta loadConfig, o falla si no lanza. */
function problemsOf(env) {
  try {
    loadConfig(env);
  } catch (err) {
    assert.ok(err instanceof ConfigError, "debe lanzar ConfigError");
    return err.problems.join("\n");
  }
  return assert.fail("loadConfig debía lanzar ConfigError");
}

describe("loadConfig", () => {
  it("acepta la configuración mínima y aplica los valores por defecto", () => {
    const config = loadConfig(TEST_ENV);

    assert.equal(config.env, "test");
    assert.equal(config.port, 3000);
    assert.equal(config.host, "0.0.0.0");
    assert.deepEqual(config.frontendOrigins, ["http://localhost:5173"]);
    assert.equal(config.trustProxy, 0);
    assert.deepEqual(config.rateLimit, { windowMs: 15 * 60 * 1000, limit: 300 });
    assert.deepEqual(config.loginRateLimit, {
      windowMs: 15 * 60 * 1000,
      limit: 10,
    });
    assert.deepEqual(config.jwt, { expiresIn: "2h", expiresInSeconds: 7200 });
    assert.equal(config.mongodbUri, TEST_ENV.MONGODB_URI);
    assert.equal(config.jwtSecret, TEST_ENV.JWT_SECRET);
  });

  it("en producción confía por defecto en 1 proxy (el balanceador de Render)", () => {
    const config = loadConfig({
      ...TEST_ENV,
      NODE_ENV: "production",
      FRONTEND_URL: "https://forja-gym-landing.vercel.app",
    });
    assert.equal(config.isProduction, true);
    assert.equal(config.trustProxy, 1);
  });

  it("informa de TODAS las variables obligatorias que faltan, no solo de la primera", () => {
    const problems = problemsOf({});
    for (const name of ["NODE_ENV", "MONGODB_URI", "FRONTEND_URL", "JWT_SECRET"]) {
      assert.match(problems, new RegExp(name));
    }
  });

  it("trata una variable vacía o con solo espacios como no definida", () => {
    assert.match(problemsOf({ ...TEST_ENV, MONGODB_URI: "   " }), /MONGODB_URI/);
    assert.match(problemsOf({ ...TEST_ENV, FRONTEND_URL: "" }), /FRONTEND_URL/);
  });

  it("rechaza un NODE_ENV desconocido", () => {
    assert.match(problemsOf({ ...TEST_ENV, NODE_ENV: "staging" }), /NODE_ENV/);
  });

  it("rechaza puertos que no son un entero entre 1 y 65535", () => {
    for (const PORT of ["abc", "0", "70000", "3000.5", "-1"]) {
      assert.match(problemsOf({ ...TEST_ENV, PORT }), /PORT/, `PORT=${PORT}`);
    }
    assert.equal(loadConfig({ ...TEST_ENV, PORT: "10000" }).port, 10000);
  });

  it("valida HOST", () => {
    assert.equal(loadConfig({ ...TEST_ENV, HOST: "127.0.0.1" }).host, "127.0.0.1");
    assert.match(problemsOf({ ...TEST_ENV, HOST: "no es un host" }), /HOST/);
  });

  it("rechaza URIs de MongoDB mal formadas o con marcadores de posición", () => {
    const invalid = [
      "http://localhost:27017/db",
      "mongodb+srv://<db_username>:<db_password>@cluster0.example.mongodb.net/forja",
      "mongodb://con espacio/db",
      "cluster0.example.mongodb.net",
    ];
    for (const MONGODB_URI of invalid) {
      assert.match(
        problemsOf({ ...TEST_ENV, MONGODB_URI }),
        /MONGODB_URI/,
        MONGODB_URI
      );
    }
  });

  it("acepta cadenas mongodb+srv:// de Atlas", () => {
    const MONGODB_URI =
      "mongodb+srv://u:p@cluster0.example.mongodb.net/forja?retryWrites=true";
    assert.equal(loadConfig({ ...TEST_ENV, MONGODB_URI }).mongodbUri, MONGODB_URI);
  });

  it("los mensajes de error nunca repiten la URI ni sus credenciales", () => {
    const problems = problemsOf({
      ...TEST_ENV,
      MONGODB_URI: "http://usuario:clave-super-secreta@host/db",
    });
    assert.ok(!problems.includes("clave-super-secreta"));
    assert.ok(!problems.includes("usuario"));
  });

  it("normaliza FRONTEND_URL: quita barra final y ruta, y elimina duplicados", () => {
    const config = loadConfig({
      ...TEST_ENV,
      FRONTEND_URL:
        "https://forja-gym-landing.vercel.app/, http://localhost:5173/inicio , https://forja-gym-landing.vercel.app",
    });
    assert.deepEqual(config.frontendOrigins, [
      "https://forja-gym-landing.vercel.app",
      "http://localhost:5173",
    ]);
  });

  it("rechaza FRONTEND_URL con comodines, sin protocolo o que no es una URL", () => {
    for (const FRONTEND_URL of [
      "*",
      "https://*.vercel.app",
      "localhost:5173",
      "no-es-url",
    ]) {
      assert.match(
        problemsOf({ ...TEST_ENV, FRONTEND_URL }),
        /FRONTEND_URL/,
        FRONTEND_URL
      );
    }
  });

  it("en producción exige https en FRONTEND_URL, salvo para localhost", () => {
    const prod = { ...TEST_ENV, NODE_ENV: "production" };

    assert.match(
      problemsOf({ ...prod, FRONTEND_URL: "http://forja-gym-landing.vercel.app" }),
      /https/
    );

    const config = loadConfig({
      ...prod,
      FRONTEND_URL: "https://forja-gym-landing.vercel.app,http://localhost:5173",
    });
    assert.equal(config.frontendOrigins.length, 2);
  });

  it("TRUST_PROXY acepta un número de proxies y rechaza «true»", () => {
    assert.equal(loadConfig({ ...TEST_ENV, TRUST_PROXY: "2" }).trustProxy, 2);
    assert.equal(loadConfig({ ...TEST_ENV, TRUST_PROXY: "0" }).trustProxy, 0);
    for (const TRUST_PROXY of ["true", "yes", "-1", "1.5"]) {
      assert.match(
        problemsOf({ ...TEST_ENV, TRUST_PROXY }),
        /TRUST_PROXY/,
        TRUST_PROXY
      );
    }
  });

  it("valida RATE_LIMIT_WINDOW_MS y RATE_LIMIT_MAX", () => {
    const config = loadConfig({
      ...TEST_ENV,
      RATE_LIMIT_WINDOW_MS: "60000",
      RATE_LIMIT_MAX: "50",
    });
    assert.deepEqual(config.rateLimit, { windowMs: 60000, limit: 50 });

    assert.match(
      problemsOf({ ...TEST_ENV, RATE_LIMIT_MAX: "0" }),
      /RATE_LIMIT_MAX/
    );
    assert.match(
      problemsOf({ ...TEST_ENV, RATE_LIMIT_WINDOW_MS: "10" }),
      /RATE_LIMIT_WINDOW_MS/
    );
    assert.match(
      problemsOf({ ...TEST_ENV, RATE_LIMIT_MAX: "mucho" }),
      /RATE_LIMIT_MAX/
    );
  });

  it("la URI no aparece al serializar ni al imprimir la configuración", () => {
    const config = loadConfig(TEST_ENV);

    assert.ok(!JSON.stringify(config).includes("clave-secreta-de-prueba"));
    assert.ok(
      !inspect(config, { showHidden: false, depth: 5 }).includes(
        "clave-secreta-de-prueba"
      )
    );
    assert.ok(!Object.keys(config).includes("mongodbUri"));
  });

  describe("JWT_SECRET", () => {
    it("es obligatoria: sin ella, o vacía, el servidor no arranca", () => {
      const { JWT_SECRET, ...sinSecreto } = TEST_ENV;
      assert.ok(JWT_SECRET, "TEST_ENV debe traer un secreto");
      assert.match(problemsOf(sinSecreto), /JWT_SECRET: obligatoria/);
      assert.match(
        problemsOf({ ...TEST_ENV, JWT_SECRET: "   " }),
        /JWT_SECRET: obligatoria/
      );
    });

    it(`exige al menos ${JWT_SECRET_MIN_LENGTH} caracteres (256 bits en base64url)`, () => {
      const casiSuficiente = "aB3-_xY9kLmN0pQrStUvWzCdEfGhIjKlMnOpQrStUv".slice(
        0,
        JWT_SECRET_MIN_LENGTH - 1
      );
      assert.equal(casiSuficiente.length, JWT_SECRET_MIN_LENGTH - 1);
      assert.match(
        problemsOf({ ...TEST_ENV, JWT_SECRET: casiSuficiente }),
        /JWT_SECRET: es demasiado corta/
      );

      const justa = `${casiSuficiente}Z`;
      assert.equal(loadConfig({ ...TEST_ENV, JWT_SECRET: justa }).jwtSecret, justa);
    });

    it("rechaza el marcador de posición de la plantilla y los secretos sin variedad", () => {
      assert.match(
        problemsOf({ ...TEST_ENV, JWT_SECRET: `<${"x".repeat(60)}>` }),
        /marcador de posición/
      );
      for (const JWT_SECRET of [
        "a".repeat(64),
        "ab".repeat(40),
        "0123456789".repeat(6).slice(0, 60), // 10 caracteres distintos
      ]) {
        assert.match(
          problemsOf({ ...TEST_ENV, JWT_SECRET }),
          /poca variedad/,
          JWT_SECRET
        );
      }
    });

    it("el mensaje de error nunca repite el valor", () => {
      for (const JWT_SECRET of [
        "corta-pero-secreta-123",
        "a".repeat(64),
        `<${"q".repeat(50)}>`,
      ]) {
        assert.ok(!problemsOf({ ...TEST_ENV, JWT_SECRET }).includes(JWT_SECRET));
      }
    });

    it("no aparece al serializar ni al imprimir la configuración, ni es enumerable", () => {
      const config = loadConfig(TEST_ENV);

      assert.ok(!JSON.stringify(config).includes(TEST_ENV.JWT_SECRET));
      assert.ok(
        !inspect(config, { showHidden: false, depth: 5 }).includes(
          TEST_ENV.JWT_SECRET
        )
      );
      assert.ok(!Object.keys(config).includes("jwtSecret"));
      assert.ok(!Object.values(config).includes(TEST_ENV.JWT_SECRET));
    });
  });

  describe("JWT_EXPIRES_IN", () => {
    it("por defecto son 2 horas", () => {
      const { jwt } = loadConfig(TEST_ENV);
      assert.deepEqual(jwt, { expiresIn: "2h", expiresInSeconds: 7200 });
    });

    it("acepta un número y una unidad, entre 1 minuto y 24 horas", () => {
      const casos = {
        "60s": 60,
        "1m": 60,
        "30m": 1800,
        "8h": 28800,
        "24h": 86400,
        "1d": 86400,
        "1440m": 86400,
      };
      for (const [JWT_EXPIRES_IN, segundos] of Object.entries(casos)) {
        const { jwt } = loadConfig({ ...TEST_ENV, JWT_EXPIRES_IN });
        assert.equal(jwt.expiresInSeconds, segundos, JWT_EXPIRES_IN);
        assert.equal(jwt.expiresIn, JWT_EXPIRES_IN);
      }
    });

    it("rechaza lo que dura menos de 1 minuto, más de 24 horas o no es «número + unidad»", () => {
      for (const JWT_EXPIRES_IN of [
        "59s",
        "0m",
        "25h",
        "2d",
        "86401s",
        "2",
        "h",
        "2 h",
        "2H",
        "-1h",
        "1.5h",
        "1w",
        "una hora",
        "Infinity",
      ]) {
        assert.match(
          problemsOf({ ...TEST_ENV, JWT_EXPIRES_IN }),
          /JWT_EXPIRES_IN/,
          JWT_EXPIRES_IN
        );
      }
    });
  });

  it("valida LOGIN_RATE_LIMIT_WINDOW_MS y LOGIN_RATE_LIMIT_MAX", () => {
    const config = loadConfig({
      ...TEST_ENV,
      LOGIN_RATE_LIMIT_WINDOW_MS: "60000",
      LOGIN_RATE_LIMIT_MAX: "5",
    });
    assert.deepEqual(config.loginRateLimit, { windowMs: 60000, limit: 5 });

    assert.match(
      problemsOf({ ...TEST_ENV, LOGIN_RATE_LIMIT_MAX: "0" }),
      /LOGIN_RATE_LIMIT_MAX/
    );
    assert.match(
      problemsOf({ ...TEST_ENV, LOGIN_RATE_LIMIT_MAX: "x" }),
      /LOGIN_RATE_LIMIT_MAX/
    );
    assert.match(
      problemsOf({ ...TEST_ENV, LOGIN_RATE_LIMIT_WINDOW_MS: "10" }),
      /LOGIN_RATE_LIMIT_WINDOW_MS/
    );
  });

  it("el límite de la consulta pública es de 30 consultas cada 15 minutos por defecto", () => {
    assert.deepEqual(loadConfig(TEST_ENV).publicLookupRateLimit, {
      windowMs: 15 * 60 * 1000,
      limit: 30,
    });
  });

  it("valida PUBLIC_LOOKUP_RATE_LIMIT_WINDOW_MS y PUBLIC_LOOKUP_RATE_LIMIT_MAX", () => {
    const config = loadConfig({
      ...TEST_ENV,
      PUBLIC_LOOKUP_RATE_LIMIT_WINDOW_MS: "60000",
      PUBLIC_LOOKUP_RATE_LIMIT_MAX: "3",
    });
    assert.deepEqual(config.publicLookupRateLimit, { windowMs: 60000, limit: 3 });

    for (const malo of ["0", "x", "-1", "1.5"]) {
      assert.match(
        problemsOf({ ...TEST_ENV, PUBLIC_LOOKUP_RATE_LIMIT_MAX: malo }),
        /PUBLIC_LOOKUP_RATE_LIMIT_MAX/,
        malo
      );
    }
    assert.match(
      problemsOf({ ...TEST_ENV, PUBLIC_LOOKUP_RATE_LIMIT_WINDOW_MS: "10" }),
      /PUBLIC_LOOKUP_RATE_LIMIT_WINDOW_MS/
    );
    // Es independiente del límite del inicio de sesión y del general.
    const config2 = loadConfig({
      ...TEST_ENV,
      LOGIN_RATE_LIMIT_MAX: "99",
      RATE_LIMIT_MAX: "999",
    });
    assert.equal(config2.publicLookupRateLimit.limit, 30);
  });

  it("la configuración es inmutable", () => {
    const config = loadConfig(TEST_ENV);
    assert.throws(() => {
      config.port = 1;
    }, TypeError);
  });
});

describe("loadEnvFile", () => {
  it("carga el archivo sin pisar las variables que ya estaban definidas", () => {
    const dir = mkdtempSync(join(tmpdir(), "forja-env-"));
    const file = join(dir, ".env");
    writeFileSync(
      file,
      "FORJA_TEST_NUEVA=desde-archivo\nFORJA_TEST_EXISTENTE=desde-archivo\nFORJA_TEST_VACIA=desde-archivo\n"
    );

    process.env.FORJA_TEST_EXISTENTE = "del-entorno";
    process.env.FORJA_TEST_VACIA = ""; // vacía pero definida: también debe respetarse

    try {
      assert.equal(loadEnvFile(file), true);
      assert.equal(process.env.FORJA_TEST_NUEVA, "desde-archivo");
      assert.equal(process.env.FORJA_TEST_EXISTENTE, "del-entorno");
      assert.equal(process.env.FORJA_TEST_VACIA, "");
    } finally {
      delete process.env.FORJA_TEST_NUEVA;
      delete process.env.FORJA_TEST_EXISTENTE;
      delete process.env.FORJA_TEST_VACIA;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("devuelve false si el archivo no existe (caso normal en Render)", () => {
    assert.equal(loadEnvFile(join(tmpdir(), "no-existe-forja", ".env")), false);
  });
});

describe("loadMongoUri (scripts que no arrancan el servidor)", () => {
  it("solo exige MONGODB_URI: no pide NODE_ENV, FRONTEND_URL ni JWT_SECRET", () => {
    assert.equal(
      loadMongoUri({ MONGODB_URI: TEST_ENV.MONGODB_URI }),
      TEST_ENV.MONGODB_URI
    );
  });

  it("rechaza una URI ausente, con marcadores de posición o mal formada, sin repetirla", () => {
    for (const MONGODB_URI of [
      undefined,
      "",
      "mongodb+srv://<db_username>:<db_password>@cluster0.example.mongodb.net/forja",
      "http://usuario:clave-super-secreta@host/db",
    ]) {
      assert.throws(
        () => loadMongoUri({ MONGODB_URI }),
        (err) => {
          assert.ok(err instanceof ConfigError);
          assert.match(err.message, /MONGODB_URI/);
          assert.ok(!err.message.includes("clave-super-secreta"));
          return true;
        },
        String(MONGODB_URI)
      );
    }
  });
});
