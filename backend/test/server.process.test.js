import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { TEST_JWT_SECRET } from "./helpers.js";

/*
 * Arranca el servidor REAL como un proceso aparte (igual que `npm start` o que
 * Render) y comprueba cómo termina. Cubre lo que las pruebas en memoria no
 * pueden: la validación de variables al iniciar y la caída de MongoDB al arrancar.
 */
const SERVER = fileURLToPath(new URL("../src/server.js", import.meta.url));
const CLAVE = "clave-secreta-de-prueba";

// Todas las variables que lee el servidor se fijan SIEMPRE (vacías si no se
// indican): una variable definida, aunque vacía, no la pisa ningún backend/.env
// que el desarrollador tenga en su máquina.
const CLEAN_ENV = {
  NODE_ENV: "",
  PORT: "",
  HOST: "",
  MONGODB_URI: "",
  FRONTEND_URL: "",
  TRUST_PROXY: "",
  RATE_LIMIT_WINDOW_MS: "",
  RATE_LIMIT_MAX: "",
  JWT_SECRET: "",
  JWT_EXPIRES_IN: "",
  LOGIN_RATE_LIMIT_WINDOW_MS: "",
  LOGIN_RATE_LIMIT_MAX: "",
};

function runServer(env, { timeoutMs = 30_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVER], {
      env: { ...process.env, ...CLEAN_ENV, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });

    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));

    const timer = setTimeout(() => {
      child.kill();
      reject(
        new Error(`El servidor no terminó en ${timeoutMs} ms. Salida:\n${output}`)
      );
    }, timeoutMs);

    child.on("error", reject);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}

describe("Arranque del servidor (proceso real)", () => {
  it("sin variables de entorno termina con código 1 y lista TODO lo que falta", async () => {
    const { code, output } = await runServer({});

    assert.equal(code, 1);
    assert.match(output, /Configuración inválida del servidor/);
    for (const name of ["NODE_ENV", "MONGODB_URI", "FRONTEND_URL", "JWT_SECRET"]) {
      assert.match(output, new RegExp(name));
    }
    assert.match(output, /\.env\.example/);
  });

  it("con la URI de ejemplo sin sustituir termina con código 1 y lo explica", async () => {
    const { code, output } = await runServer({
      NODE_ENV: "development",
      FRONTEND_URL: "http://localhost:5173",
      JWT_SECRET: TEST_JWT_SECRET,
      MONGODB_URI:
        "mongodb+srv://<db_username>:<db_password>@cluster0.example.mongodb.net/forja",
    });

    assert.equal(code, 1);
    assert.match(output, /marcadores de posición/);
    assert.ok(!output.includes("<db_password>@cluster0"), "no debe repetir la URI");
  });

  it("sin JWT_SECRET válido NO arranca: termina con código 1 y no repite el valor", async () => {
    const secretoCorto = "demasiado-corto-123";
    for (const JWT_SECRET of ["", secretoCorto, "<genera-un-secreto-aleatorio>"]) {
      const { code, output } = await runServer({
        NODE_ENV: "development",
        FRONTEND_URL: "http://localhost:5173",
        MONGODB_URI: `mongodb://usuario-de-prueba:${CLAVE}@127.0.0.1:1/forja-test`,
        JWT_SECRET,
      });

      assert.equal(code, 1);
      assert.match(output, /JWT_SECRET/);
      assert.ok(!output.includes(secretoCorto), "la salida repite el secreto");
      assert.ok(
        !output.includes(CLAVE),
        "la salida contiene la contraseña de Mongo"
      );
      assert.ok(
        !/Escuchando en|MongoDB conectado/.test(output),
        "no debe seguir arrancando con un secreto inválido"
      );
    }
  });

  it("si MongoDB no está disponible NO abre el puerto: termina con código 1, un mensaje claro y sin credenciales", async () => {
    const { code, output } = await runServer({
      NODE_ENV: "development",
      FRONTEND_URL: "http://localhost:5173",
      HOST: "127.0.0.1",
      PORT: "39123",
      JWT_SECRET: TEST_JWT_SECRET,
      MONGODB_URI: `mongodb://usuario-de-prueba:${CLAVE}@127.0.0.1:1/forja-test`,
    });

    assert.equal(code, 1);
    assert.match(output, /No se pudo conectar con MongoDB/);
    assert.match(output, /Network Access/);
    assert.ok(!output.includes(CLAVE), "la salida contiene la contraseña");
    assert.ok(
      !output.includes("usuario-de-prueba"),
      "la salida contiene el usuario"
    );
    assert.ok(
      !output.includes(TEST_JWT_SECRET),
      "la salida contiene el secreto JWT"
    );
    assert.ok(
      !/Escuchando en/.test(output),
      "el servidor no debe abrir el puerto sin base de datos"
    );
  });
});
