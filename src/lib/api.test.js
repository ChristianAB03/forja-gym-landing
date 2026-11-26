import { describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient, normalizarBaseUrl } from "./api";
import {
  API,
  crearFetchFalso,
  respuestaError,
  respuestaJson,
  tokenAleatorio,
} from "@/test/fakeApi";

const OK = () =>
  respuestaJson({ success: true, message: "ok", data: { valor: 1 } });

/** Un fetch que no termina nunca, como el real: solo acaba (rechazando) si se aborta. */
const fetchColgado = (_url, { signal }) =>
  new Promise((_resolver, rechazar) => {
    const abortar = () => rechazar(new DOMException("Aborted", "AbortError"));
    if (signal.aborted) abortar();
    else signal.addEventListener("abort", abortar, { once: true });
  });

function cliente(manejadores, opciones = {}) {
  const falso = crearFetchFalso(manejadores);
  const api = createApiClient({
    baseUrl: API,
    fetchImpl: falso.fetch,
    ...opciones,
  });
  return { api, ...falso };
}

describe("normalizarBaseUrl", () => {
  it("acepta https y http solo hacia localhost, y quita las barras finales", () => {
    const casos = {
      "https://forja-gym-api.onrender.com": "https://forja-gym-api.onrender.com",
      "https://forja-gym-api.onrender.com/": "https://forja-gym-api.onrender.com",
      "  https://forja-gym-api.onrender.com//  ":
        "https://forja-gym-api.onrender.com",
      "https://api.ejemplo.test/v1/": "https://api.ejemplo.test/v1",
      "http://localhost:3000": "http://localhost:3000",
      "http://127.0.0.1:3000/": "http://127.0.0.1:3000",
      "http://[::1]:3000": "http://[::1]:3000",
    };
    for (const [entrada, esperada] of Object.entries(casos)) {
      expect(normalizarBaseUrl(entrada), entrada).toBe(esperada);
    }
  });

  it("rechaza lo ausente, lo que no es http(s), http fuera de localhost y credenciales, parámetros o fragmentos en la URL", () => {
    const malas = [
      undefined,
      null,
      "",
      "   ",
      42,
      "no-es-una-url",
      "//api.ejemplo.test",
      "ftp://api.ejemplo.test",
      "javascript:alert(1)",
      "data:text/plain,hola",
      "http://api.ejemplo.test", // el token viajaría sin cifrar
      "http://localhost.evil.test",
      "https://usuario:clave@api.ejemplo.test",
      "https://usuario@api.ejemplo.test",
      "https://api.ejemplo.test?x=1",
      "https://api.ejemplo.test#parte",
    ];
    for (const entrada of malas) {
      expect(normalizarBaseUrl(entrada), String(entrada)).toBeNull();
    }
  });
});

describe("createApiClient: cómo se construye cada petición", () => {
  it("une la base y la ruta, y envía solo lo necesario", async () => {
    const { api, llamadas } = cliente({ "GET /api/ping": OK() });
    await api.get("/api/ping");

    const [llamada] = llamadas;
    expect(llamada.url).toBe(`${API}/api/ping`);
    expect(llamada.method).toBe("GET");
    expect(llamada.headers).toEqual({ Accept: "application/json" });
    expect(llamada.opciones.body).toBeUndefined();
  });

  it("no usa cookies ni caché y no sigue redirecciones (el token no puede acabar en otro sitio)", async () => {
    const { api, llamadas } = cliente({ "GET /api/ping": OK() });
    await api.get("/api/ping");

    expect(llamadas[0].opciones.credentials).toBe("omit");
    expect(llamadas[0].opciones.cache).toBe("no-store");
    expect(llamadas[0].opciones.redirect).toBe("error");
  });

  it("envía el cuerpo como JSON con su Content-Type", async () => {
    const { api, llamadas } = cliente({ "POST /api/x": OK() });
    await api.post("/api/x", { email: "a@b.co", n: 1 });

    expect(llamadas[0].headers["Content-Type"]).toBe("application/json");
    expect(llamadas[0].body).toEqual({ email: "a@b.co", n: 1 });
  });

  it("put, patch y delete usan su método", async () => {
    const { api, llamadas } = cliente({
      "PUT /api/x": OK(),
      "PATCH /api/x": OK(),
      "DELETE /api/x": OK(),
    });
    await api.put("/api/x", { a: 1 });
    await api.patch("/api/x", { b: 2 });
    await api.delete("/api/x");

    expect(llamadas.map((l) => l.method)).toEqual(["PUT", "PATCH", "DELETE"]);
    expect(llamadas[2].opciones.body).toBeUndefined();
  });

  it("devuelve el cuerpo interpretado de la respuesta", async () => {
    const { api } = cliente({ "GET /api/ping": OK() });
    await expect(api.get("/api/ping")).resolves.toEqual({
      success: true,
      message: "ok",
      data: { valor: 1 },
    });
  });
});

describe("createApiClient: el token", () => {
  it("se adjunta como «Authorization: Bearer» cuando hay sesión", async () => {
    const token = tokenAleatorio();
    const { api, llamadas } = cliente(
      { "GET /api/ping": OK() },
      { getToken: () => token }
    );
    await api.get("/api/ping");

    expect(llamadas[0].headers.Authorization).toBe(`Bearer ${token}`);
  });

  it("NO se envía sin sesión", async () => {
    const { api, llamadas } = cliente(
      { "GET /api/ping": OK() },
      { getToken: () => null }
    );
    await api.get("/api/ping");
    expect(llamadas[0].headers.Authorization).toBeUndefined();
  });

  it("NO se envía en las llamadas marcadas auth:false (el inicio de sesión) aunque exista", async () => {
    const { api, llamadas } = cliente(
      { "POST /api/auth/login": OK() },
      { getToken: () => tokenAleatorio() }
    );
    await api.post("/api/auth/login", { email: "a@b.co" }, { auth: false });
    expect(llamadas[0].headers.Authorization).toBeUndefined();
  });

  it("nunca va en la URL ni en el cuerpo", async () => {
    const token = tokenAleatorio();
    const { api, llamadas } = cliente(
      { "POST /api/x": OK() },
      { getToken: () => token }
    );
    await api.post("/api/x", { dato: "valor" });

    const [llamada] = llamadas;
    expect(llamada.url).not.toContain(token);
    expect(llamada.search).toBe("");
    expect(JSON.stringify(llamada.body)).not.toContain(token);
  });
});

describe("createApiClient: la ruta nunca puede cambiar de servidor", () => {
  it("rechaza rutas que no sean «/algo» limpio, sin llegar a llamar a fetch", async () => {
    const { api, fetch } = cliente({});
    const malas = [
      "api/x",
      "//evil.example.com/x",
      "https://evil.example.com/x",
      "http://evil.example.com",
      "\\\\evil.example.com",
      "/a\\b",
      "/con espacio",
      "/salto\nde-linea",
      "/tab\taqui",
      "/nulo\u0000",
      "/del\u007f",
      "",
      undefined,
      null,
      5,
      {},
    ];
    for (const ruta of malas) {
      await expect(api.get(ruta), JSON.stringify(ruta)).rejects.toThrow(TypeError);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("con rutas raras pero admitidas, el host de destino sigue siendo el de la API", async () => {
    const rutas = [
      "/@evil.example.com",
      "/.evil.example.com",
      "/%2F%2Fevil.example.com",
      "/x/../../evil",
      "/?next=//evil.example.com",
      "/api@evil.example.com/x",
    ];
    const manejadores = Object.fromEntries(
      rutas.map((r) => [`GET ${new URL(`${API}${r}`).pathname}`, OK()])
    );
    const { api, llamadas } = cliente(manejadores);

    for (const ruta of rutas) await api.get(ruta);

    for (const { url } of llamadas)
      expect(new URL(url).host).toBe(new URL(API).host);
  });
});

describe("createApiClient: errores", () => {
  it("convierte el formato de error de la API en un ApiError con su código", async () => {
    const { api } = cliente({
      "POST /api/x": respuestaError(
        422,
        "VALIDATION_ERROR",
        "Los datos enviados no son válidos.",
        {
          details: [{ campo: "email", mensaje: "No es válido." }],
        }
      ),
    });

    const error = await api.post("/api/x", {}).catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      name: "ApiError",
      status: 422,
      code: "VALIDATION_ERROR",
      message: "Los datos enviados no son válidos.",
      details: [{ campo: "email", mensaje: "No es válido." }],
    });
  });

  it("lee Retry-After de un 429 en segundos y descarta valores raros", async () => {
    const casos = [
      ["120", 120],
      [" 30 ", 30],
      ["0", undefined],
      ["-5", undefined],
      ["abc", undefined],
      ["Wed, 21 Oct 2026 07:28:00 GMT", undefined],
      [undefined, undefined],
    ];
    for (const [valor, esperado] of casos) {
      const headers = valor === undefined ? {} : { "Retry-After": valor };
      const { api } = cliente({
        "GET /api/x": respuestaError(
          429,
          "RATE_LIMITED",
          "Demasiadas solicitudes.",
          {},
          headers
        ),
      });
      const error = await api.get("/api/x").catch((e) => e);
      expect(error.code).toBe("RATE_LIMITED");
      expect(error.retryAfter, String(valor)).toBe(esperado);
    }
  });

  it("una respuesta de error que no es de la API (HTML de un proxy, JSON ajeno) da un mensaje genérico", async () => {
    const html = new Response("<html><body>Bad Gateway</body></html>", {
      status: 502,
      headers: { "Content-Type": "text/html" },
    });
    const ajeno = respuestaJson(
      { message: "algo-interno-del-proxy", stack: "…" },
      { status: 503 }
    );
    const sinCuerpo = new Response(null, { status: 400 });

    const resultados = await Promise.all(
      [
        [html, 502, "SERVER_ERROR"],
        [ajeno, 503, "SERVER_ERROR"],
        [sinCuerpo, 400, "HTTP_ERROR"],
      ].map(async ([respuesta, status, code]) => {
        const { api } = cliente({ "GET /api/x": respuesta });
        const error = await api.get("/api/x").catch((e) => e);
        return { error, status, code };
      })
    );

    for (const { error, status, code } of resultados) {
      expect(error).toBeInstanceOf(ApiError);
      expect(error.status).toBe(status);
      expect(error.code).toBe(code);
      expect(error.message).toBe(
        "No se pudo completar la solicitud. Inténtalo de nuevo."
      );
      expect(error.message).not.toMatch(/proxy|Bad Gateway|<html/i);
    }
  });

  it("asigna un código estable por estado cuando la API no lo da", async () => {
    const por = {
      401: "UNAUTHORIZED",
      403: "FORBIDDEN",
      404: "NOT_FOUND",
      422: "VALIDATION_ERROR",
      429: "RATE_LIMITED",
    };
    for (const [estado, code] of Object.entries(por)) {
      const { api } = cliente({
        "GET /api/x": new Response(null, { status: Number(estado) }),
      });
      const error = await api.get("/api/x").catch((e) => e);
      expect(error.code, estado).toBe(code);
    }
  });

  it("un 200 que no es JSON de la API es INVALID_RESPONSE (p. ej. la página de «servidor despertando»)", async () => {
    const respuestas = [
      new Response("<html>Servicio iniciando…</html>", {
        status: 200,
        headers: { "Content-Type": "text/html" },
      }),
      respuestaJson({ ok: true }),
      respuestaJson({ success: false, message: "x", code: "Y" }),
      respuestaJson([]),
      respuestaJson(null),
      new Response(null, { status: 204 }),
    ];
    for (const respuesta of respuestas) {
      const { api } = cliente({ "GET /api/x": respuesta });
      const error = await api.get("/api/x").catch((e) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect(error.code).toBe("INVALID_RESPONSE");
    }
  });

  it("un fallo de red es NETWORK_ERROR con un mensaje amable, sin repetir el error original", async () => {
    const { api } = cliente({
      "GET /api/x": () => {
        throw new TypeError("Failed to fetch https://interno.ejemplo.test/secreto");
      },
    });

    const error = await api.get("/api/x").catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe("NETWORK_ERROR");
    expect(error.message).toMatch(/No se pudo conectar/);
    expect(error.message).not.toMatch(/Failed to fetch|interno|secreto/);
  });

  it("si la API no está configurada falla con CONFIG_ERROR sin hacer ninguna llamada", async () => {
    for (const baseUrl of [undefined, "", "http://api.ejemplo.test", "no-es-url"]) {
      const falso = crearFetchFalso({});
      const api = createApiClient({ baseUrl, fetchImpl: falso.fetch });

      const error = await api.get("/api/x").catch((e) => e);

      expect(error.code, String(baseUrl)).toBe("CONFIG_ERROR");
      expect(falso.fetch).not.toHaveBeenCalled();
    }
  });
});

describe("createApiClient: tiempo límite y cancelación", () => {
  it("si el servidor no responde a tiempo, TIMEOUT", async () => {
    const api = createApiClient({
      baseUrl: API,
      fetchImpl: fetchColgado,
      timeoutMs: 25,
    });
    const error = await api.get("/api/x").catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe("TIMEOUT");
  });

  it("cancelar desde fuera NO es un fallo de red: se propaga el AbortError", async () => {
    const api = createApiClient({
      baseUrl: API,
      fetchImpl: fetchColgado,
      timeoutMs: 5_000,
    });
    const control = new AbortController();

    const promesa = api.get("/api/x", { signal: control.signal });
    control.abort();

    await expect(promesa).rejects.toMatchObject({ name: "AbortError" });
  });

  it("una señal ya cancelada no llega a esperar", async () => {
    const api = createApiClient({
      baseUrl: API,
      fetchImpl: fetchColgado,
      timeoutMs: 5_000,
    });
    const control = new AbortController();
    control.abort();

    await expect(
      api.get("/api/x", { signal: control.signal })
    ).rejects.toMatchObject({
      name: "AbortError",
    });
  });
});

describe("createApiClient: un 401 con sesión abierta", () => {
  it("avisa con el error y el token que falló, y la llamada sigue rechazándose", async () => {
    const token = tokenAleatorio();
    const onUnauthorized = vi.fn();
    const { api } = cliente(
      { "GET /api/x": respuestaError(401, "TOKEN_EXPIRED", "Tu sesión expiró.") },
      { getToken: () => token, onUnauthorized }
    );

    const error = await api.get("/api/x").catch((e) => e);

    expect(error.code).toBe("TOKEN_EXPIRED");
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(onUnauthorized.mock.calls[0][0].token).toBe(token);
    expect(onUnauthorized.mock.calls[0][0].error).toBe(error);
  });

  it("no avisa si no había sesión, si la llamada era auth:false, ni con otros estados", async () => {
    const onUnauthorized = vi.fn();

    const sinSesion = cliente(
      { "GET /api/x": respuestaError(401, "AUTH_REQUIRED") },
      { getToken: () => null, onUnauthorized }
    );
    await sinSesion.api.get("/api/x").catch(() => {});

    const login = cliente(
      { "POST /api/auth/login": respuestaError(401, "INVALID_CREDENTIALS") },
      { getToken: () => tokenAleatorio(), onUnauthorized }
    );
    await login.api.post("/api/auth/login", {}, { auth: false }).catch(() => {});

    for (const estado of [403, 404, 422, 429, 500, 503]) {
      const otro = cliente(
        { "GET /api/x": respuestaError(estado, "OTRO") },
        { getToken: () => tokenAleatorio(), onUnauthorized }
      );
      await otro.api.get("/api/x").catch(() => {});
    }

    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});

describe("createApiClient: discreción", () => {
  it("no escribe nada en la consola y los errores no contienen el token", async () => {
    const consola = ["log", "info", "warn", "error", "debug"].map((nivel) =>
      vi.spyOn(console, nivel).mockImplementation(() => {})
    );
    const token = tokenAleatorio();

    const escenarios = [
      respuestaError(401, "TOKEN_EXPIRED", "Tu sesión expiró."),
      respuestaError(500, "INTERNAL_ERROR", "Error interno del servidor."),
      respuestaJson({ success: false, message: "x", code: "Y" }, { status: 400 }),
      OK(),
    ];
    for (const respuesta of escenarios) {
      const { api } = cliente(
        { "GET /api/x": respuesta },
        { getToken: () => token }
      );
      const resultado = await api.get("/api/x").then(
        (cuerpo) => cuerpo,
        (error) => error
      );
      expect(
        `${resultado.message} ${JSON.stringify(resultado)} ${resultado.stack ?? ""}`
      ).not.toContain(token);
    }
    const caida = cliente(
      {
        "GET /api/x": () => {
          throw new TypeError("sin red");
        },
      },
      { getToken: () => token }
    );
    const errorDeRed = await caida.api.get("/api/x").catch((e) => e);
    expect(`${errorDeRed.message} ${errorDeRed.stack}`).not.toContain(token);

    for (const espia of consola) expect(espia).not.toHaveBeenCalled();
  });
});
