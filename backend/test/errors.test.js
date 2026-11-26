import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import express from "express";
import { loadConfig } from "../src/config/env.js";
import { createErrorHandler } from "../src/middlewares/errorHandler.js";
import { AppError } from "../src/utils/AppError.js";
import { serve, TEST_ENV } from "./helpers.js";

const SECRETO = "clave-que-no-debe-salir";

/** App mínima con rutas que fallan de distintas maneras. */
async function startFailingApp(env) {
  const config = loadConfig({ ...TEST_ENV, ...env });
  const app = express();

  app.get("/falla", () => {
    throw new Error(`fallo interno con mongodb://usuario:${SECRETO}@host/db`);
  });
  app.get("/falla-async", async () => {
    throw new Error("rechazo dentro de una función async");
  });
  app.get("/esperado", () => {
    throw new AppError(409, "Ya existe un registro con ese código.", {
      code: "DUPLICATE",
      details: [{ campo: "codigo", mensaje: "debe ser único" }],
    });
  });
  app.use(createErrorHandler(config));

  return serve(app);
}

describe("Manejador central de errores", () => {
  afterEach(() => mock.restoreAll());

  it("en producción un fallo interno devuelve un 500 genérico, sin traza ni detalles", async () => {
    mock.method(console, "error", () => {});
    const app = await startFailingApp({
      NODE_ENV: "production",
      FRONTEND_URL: "https://forja-gym-landing.vercel.app",
    });
    try {
      const res = await app.request("/falla");

      assert.equal(res.status, 500);
      assert.deepEqual(res.json(), {
        success: false,
        message: "Error interno del servidor.",
        code: "INTERNAL_ERROR",
      });
      assert.ok(!res.text.includes("stack"));
      assert.ok(!res.text.includes("mongodb"));
      assert.ok(!res.text.includes(SECRETO));
    } finally {
      await app.close();
    }
  });

  it("registra el fallo completo en el servidor, pero con las credenciales ocultas", async () => {
    const spy = mock.method(console, "error", () => {});
    const app = await startFailingApp({
      NODE_ENV: "production",
      FRONTEND_URL: "https://x.example",
    });
    try {
      await app.request("/falla");

      assert.equal(spy.mock.callCount(), 1);
      const logged = spy.mock.calls[0].arguments[0];
      assert.match(logged, /fallo interno/);
      assert.match(logged, /GET \/falla -> 500/);
      assert.ok(!logged.includes(SECRETO), "el log contiene la contraseña");
      assert.match(logged, /\*\*\*:\*\*\*@/);
    } finally {
      await app.close();
    }
  });

  it("solo en desarrollo incluye la traza (también con las credenciales ocultas)", async () => {
    mock.method(console, "error", () => {});
    const app = await startFailingApp({ NODE_ENV: "development" });
    try {
      const body = (await app.request("/falla")).json();

      assert.equal(body.code, "INTERNAL_ERROR");
      assert.match(body.stack, /fallo interno/);
      assert.ok(!body.stack.includes(SECRETO));
    } finally {
      await app.close();
    }
  });

  it("en el entorno de pruebas tampoco se expone la traza", async () => {
    mock.method(console, "error", () => {});
    const app = await startFailingApp({ NODE_ENV: "test" });
    try {
      assert.equal((await app.request("/falla")).json().stack, undefined);
    } finally {
      await app.close();
    }
  });

  it("Express 5 captura también los errores de funciones async", async () => {
    mock.method(console, "error", () => {});
    const app = await startFailingApp({ NODE_ENV: "test" });
    try {
      const res = await app.request("/falla-async");
      assert.equal(res.status, 500);
      assert.equal(res.json().code, "INTERNAL_ERROR");
    } finally {
      await app.close();
    }
  });

  it("un AppError conserva su estado, código, mensaje y detalles (base para las validaciones)", async () => {
    const spy = mock.method(console, "error", () => {});
    const app = await startFailingApp({
      NODE_ENV: "production",
      FRONTEND_URL: "https://x.example",
    });
    try {
      const res = await app.request("/esperado");

      assert.equal(res.status, 409);
      assert.deepEqual(res.json(), {
        success: false,
        message: "Ya existe un registro con ese código.",
        code: "DUPLICATE",
        details: [{ campo: "codigo", mensaje: "debe ser único" }],
      });
      assert.equal(
        spy.mock.callCount(),
        0,
        "un error esperado no es un fallo del servidor"
      );
    } finally {
      await app.close();
    }
  });
});

describe("AppError", () => {
  it("asigna un código por defecto según el estado HTTP", () => {
    assert.equal(new AppError(401, "x").code, "UNAUTHORIZED");
    assert.equal(new AppError(403, "x").code, "FORBIDDEN");
    assert.equal(new AppError(404, "x").code, "NOT_FOUND");
    assert.equal(new AppError(422, "x").code, "UNPROCESSABLE_ENTITY");
    assert.equal(new AppError(418, "x").code, "ERROR");
  });
});
