import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { startApp } from "./helpers.js";

describe("GET /api/health", () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(() => app.close());

  it("responde 200 y separa el estado del servidor del de MongoDB", async () => {
    app.db.state = "connected";
    const res = await app.request("/api/health");
    const body = res.json();

    assert.equal(res.status, 200);
    assert.match(res.headers["content-type"], /application\/json/);
    assert.equal(body.success, true);
    assert.equal(body.message, "Forja Gym API funcionando");
    assert.equal(body.server, "up");
    assert.equal(body.database, "connected");
    assert.ok(!Number.isNaN(Date.parse(body.timestamp)));
  });

  it("no revela credenciales, cadena de conexión, entorno ni ningún otro dato interno", async () => {
    const res = await app.request("/api/health");

    assert.deepEqual(Object.keys(res.json()).sort(), [
      "database",
      "message",
      "server",
      "success",
      "timestamp",
    ]);
    for (const secret of [
      "clave-secreta-de-prueba",
      "usuario-de-prueba",
      "mongodb",
      "127.0.0.1:27017",
      "forja-test",
      "NODE_ENV",
    ]) {
      assert.ok(!res.text.includes(secret), `la respuesta contiene «${secret}»`);
    }
  });

  it("responde 503 si MongoDB no está conectado, pero informa de que el servidor sigue arriba", async () => {
    for (const state of ["disconnected", "connecting", "disconnecting"]) {
      app.db.state = state;
      const res = await app.request("/api/health");
      const body = res.json();

      assert.equal(res.status, 503, state);
      assert.equal(body.success, false);
      assert.equal(body.server, "up");
      assert.equal(body.database, state);
    }
    app.db.state = "connected";
  });

  it("acepta HEAD (sin cuerpo)", async () => {
    const res = await app.request("/api/health", { method: "HEAD" });
    assert.equal(res.status, 200);
    assert.equal(res.text, "");
  });

  it("rechaza el resto de métodos con 405 y la cabecera Allow", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const res = await app.request("/api/health", { method });
      assert.equal(res.status, 405, method);
      assert.equal(res.headers.allow, "GET, HEAD");
      assert.equal(res.json().code, "METHOD_NOT_ALLOWED");
    }
  });

  it("no se guarda en caché", async () => {
    const res = await app.request("/api/health");
    assert.equal(res.headers["cache-control"], "no-store");
  });

  it("incluye las cabeceras de seguridad de Helmet y no anuncia Express", async () => {
    const res = await app.request("/api/health");

    assert.equal(res.headers["x-content-type-options"], "nosniff");
    assert.ok(res.headers["strict-transport-security"]);
    assert.ok(
      res.headers["x-frame-options"] || res.headers["content-security-policy"]
    );
    assert.equal(res.headers["x-powered-by"], undefined);
  });
});

describe("/api/health y el límite de solicitudes", () => {
  let app;
  before(async () => {
    app = await startApp({ env: { RATE_LIMIT_MAX: "2" } });
  });
  after(() => app.close());

  it("no cuenta para el límite: Render lo consulta cada pocos segundos", async () => {
    for (let i = 0; i < 10; i++) {
      const res = await app.request("/api/health");
      assert.equal(res.status, 200, `solicitud ${i + 1}`);
    }
  });
});
