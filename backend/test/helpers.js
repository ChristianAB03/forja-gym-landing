import { randomBytes } from "node:crypto";
import http from "node:http";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config/env.js";

/**
 * Secreto JWT de las pruebas: se genera al azar en CADA ejecución, así que no
 * hay ningún secreto escrito en el repositorio (ni siquiera uno de mentira que
 * un escáner o un lector pudieran confundir con uno real).
 */
export const TEST_JWT_SECRET = randomBytes(48).toString("base64url");

/** Entorno mínimo y válido para las pruebas. Ninguna credencial es real. */
export const TEST_ENV = Object.freeze({
  NODE_ENV: "test",
  MONGODB_URI:
    "mongodb://usuario-de-prueba:clave-secreta-de-prueba@127.0.0.1:27017/forja-test",
  FRONTEND_URL: "http://localhost:5173",
  JWT_SECRET: TEST_JWT_SECRET,
});

/**
 * Hash con la FORMA de un bcrypt ($2b$, coste 10, 53 caracteres), pero
 * sintético: no es el hash de ninguna contraseña real.
 */
export const HASH_BCRYPT_DE_PRUEBA = `$2b$10$${"a".repeat(22)}${"b".repeat(31)}`;

/**
 * Intercepta una operación del driver (findOne, updateOne…) de un modelo para
 * ver EXACTAMENTE qué enviaría Mongoose a MongoDB, sin necesitar MongoDB.
 * Devuelve las llamadas capturadas y `restaurar()`.
 */
export function capturarOperacion(modelo, metodo, respuesta = null) {
  const llamadas = [];
  modelo.collection[metodo] = (...argumentos) => {
    llamadas.push(argumentos);
    return Promise.resolve(respuesta);
  };
  return {
    llamadas,
    restaurar: () => {
      delete modelo.collection[metodo];
    },
  };
}

/**
 * Petición HTTP real contra un puerto local. Se usa node:http y no fetch porque
 * permite fijar cabeceras como Origin y métodos como TRACE, que fetch prohíbe.
 */
export function request(port, path, { method = "GET", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, path, method, headers, agent: false },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          resolve({
            status: res.statusCode,
            headers: res.headers,
            text,
            json: () => JSON.parse(text),
          });
        });
      }
    );
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

/** Sirve cualquier app Express en un puerto libre de 127.0.0.1. */
export async function serve(app) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  return {
    request: (path, options) => request(port, path, options),
    close: () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  };
}

/**
 * Arranca la aplicación REAL (createApp) con un estado de base de datos
 * simulado. `db.state` puede cambiarse durante la prueba: "connected",
 * "disconnected", "connecting"…
 *
 * `authService` permite inyectar la autenticación (normalmente en memoria, ver
 * auth.helpers.js). Sin él se usa la real, que consulta MongoDB: las pruebas
 * que inician sesión deben pasar siempre uno.
 */
export async function startApp({
  env = {},
  dbState = "connected",
  authService,
  panel,
  publica,
} = {}) {
  const config = loadConfig({ ...TEST_ENV, ...env });
  const db = { state: dbState };
  const app = createApp({
    config,
    getDatabaseState: () => db.state,
    ...(authService ? { authService } : {}),
    ...(panel ? { panel } : {}),
    ...(publica ? { publica } : {}),
  });
  const server = await serve(app);

  return { ...server, config, db };
}
