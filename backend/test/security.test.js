import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { startApp } from "./helpers.js";

const VERCEL = "https://forja-gym-landing.vercel.app";
const LOCAL = "http://localhost:5173";

describe("CORS", () => {
  let app;
  before(async () => {
    app = await startApp({
      env: { NODE_ENV: "production", FRONTEND_URL: `${VERCEL},${LOCAL}` },
    });
  });
  after(() => app.close());

  it("permite el frontend de producción y el entorno local, y los refleja en la respuesta", async () => {
    for (const origin of [VERCEL, LOCAL]) {
      const res = await app.request("/api/health", { headers: { Origin: origin } });

      assert.equal(res.status, 200, origin);
      assert.equal(res.headers["access-control-allow-origin"], origin);
      assert.match(res.headers.vary, /Origin/);
    }
  });

  it("no usa credenciales (cookies): el token irá en la cabecera Authorization", async () => {
    const res = await app.request("/api/health", { headers: { Origin: VERCEL } });
    assert.equal(res.headers["access-control-allow-credentials"], undefined);
  });

  it("responde la petición previa (preflight) con los métodos y cabeceras permitidos", async () => {
    const res = await app.request("/api/health", {
      method: "OPTIONS",
      headers: {
        Origin: VERCEL,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type,authorization",
      },
    });

    assert.equal(res.status, 204);
    assert.equal(res.headers["access-control-allow-origin"], VERCEL);
    assert.match(res.headers["access-control-allow-methods"], /POST/);
    assert.match(res.headers["access-control-allow-headers"], /Authorization/);
    assert.match(res.headers["access-control-allow-headers"], /Content-Type/);
    assert.equal(res.headers["access-control-max-age"], "600");
  });

  it("expone las cabeceras de límite de solicitudes al frontend", async () => {
    const res = await app.request("/api/health", { headers: { Origin: VERCEL } });
    assert.match(res.headers["access-control-expose-headers"], /Retry-After/);
    assert.match(res.headers["access-control-expose-headers"], /RateLimit/);
  });

  it("rechaza con 403 un origen que no está en la lista, sin cabeceras CORS", async () => {
    const res = await app.request("/api/health", {
      headers: { Origin: "https://sitio-ajeno.example" },
    });

    assert.equal(res.status, 403);
    assert.equal(res.json().code, "CORS_ORIGIN_DENIED");
    assert.equal(res.headers["access-control-allow-origin"], undefined);
  });

  it("rechaza también el preflight de un origen ajeno", async () => {
    const res = await app.request("/api/health", {
      method: "OPTIONS",
      headers: {
        Origin: "https://sitio-ajeno.example",
        "Access-Control-Request-Method": "GET",
      },
    });
    assert.equal(res.status, 403);
    assert.equal(res.headers["access-control-allow-origin"], undefined);
  });

  it("compara el origen completo: no vale un subdominio, otro esquema ni otro puerto", async () => {
    const lookalikes = [
      `${VERCEL}.sitio-ajeno.example`,
      "http://forja-gym-landing.vercel.app",
      "https://otro.forja-gym-landing.vercel.app",
      "http://localhost:5174",
      "http://localhost",
    ];
    for (const origin of lookalikes) {
      const res = await app.request("/api/health", { headers: { Origin: origin } });
      assert.equal(res.status, 403, origin);
    }
  });

  it("las peticiones sin cabecera Origin (curl, health check de Render) pasan sin cabeceras CORS", async () => {
    const res = await app.request("/api/health");
    assert.equal(res.status, 200);
    assert.equal(res.headers["access-control-allow-origin"], undefined);
  });

  it("localhost NO se permite de forma implícita: solo si figura en FRONTEND_URL", async () => {
    const prodOnly = await startApp({
      env: { NODE_ENV: "production", FRONTEND_URL: VERCEL },
    });
    try {
      const res = await prodOnly.request("/api/health", {
        headers: { Origin: LOCAL },
      });
      assert.equal(res.status, 403);
    } finally {
      await prodOnly.close();
    }
  });
});

describe("Cuerpo de las solicitudes", () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(() => app.close());

  const json = { "Content-Type": "application/json" };

  it("un JSON malformado responde 400 sin filtrar el mensaje interno del parser", async () => {
    const res = await app.request("/api/lo-que-sea", {
      method: "POST",
      headers: json,
      body: '{"codigo": ',
    });

    assert.equal(res.status, 400);
    assert.equal(res.json().code, "INVALID_JSON");
    assert.ok(!/unexpected|position|token/i.test(res.text));
  });

  it("un cuerpo mayor al límite (10 kb) responde 413", async () => {
    const body = JSON.stringify({ relleno: "a".repeat(11 * 1024) });
    const res = await app.request("/api/lo-que-sea", {
      method: "POST",
      headers: { ...json, "Content-Length": Buffer.byteLength(body) },
      body,
    });

    assert.equal(res.status, 413);
    assert.equal(res.json().code, "PAYLOAD_TOO_LARGE");
  });

  it("un JSON válido atraviesa el parser y llega al final de la cadena (404: aún no hay rutas)", async () => {
    const res = await app.request("/api/lo-que-sea", {
      method: "POST",
      headers: json,
      body: '{"codigo":"FG-1"}',
    });
    assert.equal(res.status, 404);
  });

  it("con MongoDB caído, un POST válido recibe 503 y no se queda esperando", async () => {
    app.db.state = "disconnected";
    try {
      const res = await app.request("/api/lo-que-sea", {
        method: "POST",
        headers: json,
        body: "{}",
      });
      assert.equal(res.status, 503);
    } finally {
      app.db.state = "connected";
    }
  });
});

describe("Límite de solicitudes", () => {
  it("responde 429 en JSON, con Retry-After y cabeceras RateLimit, al superar el límite", async () => {
    const app = await startApp({ env: { RATE_LIMIT_MAX: "3" } });
    try {
      for (let i = 1; i <= 3; i++) {
        const res = await app.request("/api/lo-que-sea");
        assert.equal(res.status, 404, `solicitud ${i}`);
        assert.ok(res.headers.ratelimit, "falta la cabecera RateLimit");
        assert.ok(res.headers["ratelimit-policy"]);
      }

      const blocked = await app.request("/api/lo-que-sea");
      assert.equal(blocked.status, 429);
      assert.equal(blocked.json().code, "RATE_LIMITED");
      assert.ok(Number(blocked.headers["retry-after"]) > 0);

      // El health check de Render nunca se bloquea.
      assert.equal((await app.request("/api/health")).status, 200);
    } finally {
      await app.close();
    }
  });

  it("con el valor real: 300 solicitudes por IP cada 15 minutos (la 301.ª recibe 429)", async () => {
    const app = await startApp();
    try {
      assert.deepEqual(app.config.rateLimit, {
        windowMs: 15 * 60 * 1000,
        limit: 300,
      });
      for (let i = 1; i <= 300; i++) {
        const res = await app.request("/api/lo-que-sea");
        assert.equal(res.status, 404, `solicitud ${i}`);
      }
      const bloqueada = await app.request("/api/lo-que-sea");
      assert.equal(bloqueada.status, 429);
      assert.equal(bloqueada.json().code, "RATE_LIMITED");
    } finally {
      await app.close();
    }
  });

  it("cuenta por cliente: con 1 proxy de confianza usa la IP que añadió el balanceador", async () => {
    const app = await startApp({
      env: {
        NODE_ENV: "production",
        FRONTEND_URL: VERCEL,
        TRUST_PROXY: "1",
        RATE_LIMIT_MAX: "2",
      },
    });
    const as = (ip) => ({ headers: { "X-Forwarded-For": ip } });

    try {
      assert.equal((await app.request("/api/x", as("203.0.113.7"))).status, 404);
      assert.equal((await app.request("/api/x", as("203.0.113.7"))).status, 404);
      assert.equal((await app.request("/api/x", as("203.0.113.7"))).status, 429);

      // Otro cliente tiene su propio contador: un abusador no bloquea a los demás.
      assert.equal((await app.request("/api/x", as("198.51.100.9"))).status, 404);
    } finally {
      await app.close();
    }
  });

  it("no se puede esquivar el límite falsificando X-Forwarded-For", async () => {
    const app = await startApp({
      env: {
        NODE_ENV: "production",
        FRONTEND_URL: VERCEL,
        TRUST_PROXY: "1",
        RATE_LIMIT_MAX: "2",
      },
    });

    try {
      for (let i = 0; i < 2; i++) {
        await app.request("/api/x", {
          headers: { "X-Forwarded-For": "203.0.113.7" },
        });
      }
      // El atacante antepone una IP inventada distinta en cada intento: Express usa
      // la última (la que añadió el balanceador), así que sigue siendo el mismo cliente.
      for (const fake of ["10.0.0.1", "10.0.0.2", "10.0.0.3"]) {
        const res = await app.request("/api/x", {
          headers: { "X-Forwarded-For": `${fake}, 203.0.113.7` },
        });
        assert.equal(res.status, 429, `X-Forwarded-For falsificado: ${fake}`);
      }
    } finally {
      await app.close();
    }
  });
});
