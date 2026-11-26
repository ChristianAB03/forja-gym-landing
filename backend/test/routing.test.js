import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { startApp } from "./helpers.js";

describe("Rutas inexistentes y métodos", () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(() => app.close());

  it("una ruta que no existe responde 404 en JSON y no repite la URL pedida", async () => {
    const res = await app.request("/api/esta-ruta-no-existe?x=<script>");
    const body = res.json();

    assert.equal(res.status, 404);
    assert.match(res.headers["content-type"], /application\/json/);
    assert.deepEqual(body, {
      success: false,
      message: "Ruta no encontrada.",
      code: "NOT_FOUND",
    });
    assert.ok(!res.text.includes("script"));
  });

  it("la raíz y rutas fuera de /api también responden 404 en JSON", async () => {
    for (const path of ["/", "/admin", "/api"]) {
      const res = await app.request(path);
      assert.equal(res.status, 404, path);
      assert.equal(res.json().code, "NOT_FOUND");
    }
  });

  it("descarta métodos que la API nunca usará (TRACE) con 405 y Allow", async () => {
    const res = await app.request("/api/health", { method: "TRACE" });

    assert.equal(res.status, 405);
    assert.match(res.headers.allow, /GET/);
    assert.ok(!res.headers.allow.includes("TRACE"));
    assert.equal(res.json().code, "METHOD_NOT_ALLOWED");
  });
});

describe("Puerta de la base de datos", () => {
  let app;
  before(async () => {
    app = await startApp({ dbState: "disconnected" });
  });
  after(() => app.close());

  it("con MongoDB caído, todo lo que cuelga de /api (salvo /health) responde 503", async () => {
    const res = await app.request("/api/cualquier-cosa");
    const body = res.json();

    assert.equal(res.status, 503);
    assert.equal(body.code, "DATABASE_UNAVAILABLE");
    assert.equal(res.headers["retry-after"], "5");
  });

  it("/api/health sigue respondiendo (503 informativo) aunque MongoDB esté caído", async () => {
    const res = await app.request("/api/health");
    assert.equal(res.status, 503);
    assert.equal(res.json().server, "up");
  });

  it("al volver MongoDB, la puerta se abre sin reiniciar la app", async () => {
    app.db.state = "connected";
    const res = await app.request("/api/cualquier-cosa");
    assert.equal(res.status, 404); // ya no es 503: la ruta simplemente no existe
  });
});
