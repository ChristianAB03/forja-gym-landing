import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createRequireAuth } from "../src/middlewares/requireAuth.js";
import { requireRole } from "../src/middlewares/requireRole.js";
import { AppError } from "../src/utils/AppError.js";

/** Un token con la FORMA correcta (tres segmentos base64url); su validez la decide el servicio. */
const TOKEN = "aaaa.bbbb.cccc";
const IDENTIDAD = {
  id: "65f1a2b3c4d5e6f708192a3b",
  nombre: "Ana",
  email: "a@b.co",
  rol: "admin",
};

function ejecutar(middleware, req) {
  const res = {
    cabeceras: {},
    set(nombre, valor) {
      this.cabeceras[nombre] = valor;
      return this;
    },
  };
  return new Promise((resolve) => {
    const next = (...args) => resolve({ args, res, req });
    Promise.resolve(middleware(req, res, next)).catch((err) =>
      resolve({ args: [err], res, req })
    );
  });
}

const servicio = (authenticate) => ({
  llamadas: [],
  authenticate(token) {
    this.llamadas.push(token);
    return authenticate(token);
  },
});

describe("requireAuth", () => {
  it("con un token válido deja la identidad pública en req.admin y continúa sin error", async () => {
    const svc = servicio(async () => IDENTIDAD);
    const { args, req, res } = await ejecutar(createRequireAuth(svc), {
      headers: { authorization: `Bearer ${TOKEN}` },
    });

    assert.deepEqual(args, []);
    assert.deepEqual(req.admin, IDENTIDAD);
    assert.deepEqual(
      svc.llamadas,
      [TOKEN],
      "al servicio solo llega el token, sin «Bearer »"
    );
    assert.deepEqual(res.cabeceras, {});
  });

  it("sin cabecera Authorization: 401 AUTH_REQUIRED y no consulta nada", async () => {
    const svc = servicio(async () => IDENTIDAD);
    const { args, req, res } = await ejecutar(createRequireAuth(svc), {
      headers: {},
    });

    const [err] = args;
    assert.ok(err instanceof AppError);
    assert.equal(err.statusCode, 401);
    assert.equal(err.code, "AUTH_REQUIRED");
    assert.equal(svc.llamadas.length, 0);
    assert.equal(req.admin, undefined);
    assert.match(res.cabeceras["WWW-Authenticate"], /^Bearer /);
  });

  it("cabeceras mal formadas: 401 INVALID_TOKEN y no consulta nada", async () => {
    const malas = [
      "",
      "Bearer",
      "Bearer ",
      "Basic abc",
      `Token ${TOKEN}`,
      TOKEN,
      `Bearer  ${TOKEN}`,
      `Bearer ${TOKEN} extra`,
      `Bearer ${TOKEN}\n`,
      "Bearer a.b",
      "Bearer a.b.c.d",
      "Bearer a..c",
      "Bearer a.b.c=",
      "Bearer a.b.c d",
      `Bearer ${"a".repeat(5000)}`,
      // Con la FORMA de un token (tres segmentos) pero de ~6 kB: sin el tope de longitud
      // el patrón lo aceptaría y se gastaría una verificación criptográfica en basura.
      `Bearer ${"a".repeat(2000)}.${"b".repeat(2000)}.${"c".repeat(2000)}`,
      ["Bearer a.b.c"], // un arreglo no es una cabecera válida
    ];
    for (const authorization of malas) {
      const svc = servicio(async () => IDENTIDAD);
      const { args, req } = await ejecutar(createRequireAuth(svc), {
        headers: { authorization },
      });

      const [err] = args;
      assert.ok(err instanceof AppError, JSON.stringify(authorization));
      assert.equal(err.code, "INVALID_TOKEN", JSON.stringify(authorization));
      assert.equal(svc.llamadas.length, 0, JSON.stringify(authorization));
      assert.equal(req.admin, undefined);
    }
  });

  it("el esquema Bearer no distingue mayúsculas (RFC 7235)", async () => {
    for (const esquema of ["Bearer", "bearer", "BEARER", "bEaReR"]) {
      const svc = servicio(async () => IDENTIDAD);
      const { args } = await ejecutar(createRequireAuth(svc), {
        headers: { authorization: `${esquema} ${TOKEN}` },
      });
      assert.deepEqual(args, [], esquema);
    }
  });

  it("solo lee la cabecera: el token en la URL, el cuerpo, las cookies o la query no cuenta", async () => {
    const svc = servicio(async () => IDENTIDAD);
    const { args, req } = await ejecutar(createRequireAuth(svc), {
      headers: { cookie: `token=${TOKEN}`, "x-access-token": TOKEN },
      query: { token: TOKEN, access_token: TOKEN },
      body: { token: TOKEN },
      url: `/api/auth/me?token=${TOKEN}`,
    });

    assert.equal(args[0].code, "AUTH_REQUIRED");
    assert.equal(svc.llamadas.length, 0);
    assert.equal(req.admin, undefined);
  });

  it("un 401 del servicio (caducado, inválido…) se reenvía tal cual y añade WWW-Authenticate", async () => {
    const caducado = new AppError(401, "Tu sesión expiró.", {
      code: "TOKEN_EXPIRED",
    });
    const svc = servicio(async () => {
      throw caducado;
    });
    const { args, req, res } = await ejecutar(createRequireAuth(svc), {
      headers: { authorization: `Bearer ${TOKEN}` },
    });

    assert.equal(args[0], caducado);
    assert.equal(req.admin, undefined);
    assert.match(res.cabeceras["WWW-Authenticate"], /^Bearer /);
  });

  it("un fallo que NO es un 401 (p. ej. la base de datos) se reenvía sin tocar y sin WWW-Authenticate", async () => {
    const caida = new Error("caída de la base de datos");
    const noAutorizado = new AppError(503, "Servicio no disponible", {
      code: "DATABASE_UNAVAILABLE",
    });

    for (const fallo of [caida, noAutorizado]) {
      const svc = servicio(async () => {
        throw fallo;
      });
      const { args, req, res } = await ejecutar(createRequireAuth(svc), {
        headers: { authorization: `Bearer ${TOKEN}` },
      });

      assert.equal(args[0], fallo);
      assert.equal(req.admin, undefined);
      assert.equal(res.cabeceras["WWW-Authenticate"], undefined);
    }
  });

  it("un req.admin previo NO se hereda: una solicitud fallida no queda autenticada", async () => {
    const svc = servicio(async () => {
      throw new AppError(401, "x", { code: "INVALID_TOKEN" });
    });
    const req = { headers: { authorization: `Bearer ${TOKEN}` } };
    const { args } = await ejecutar(createRequireAuth(svc), req);

    assert.equal(args[0].statusCode, 401);
    assert.equal(req.admin, undefined);
  });

  it("procesa en tiempo lineal cabeceras patológicas de hasta 4096 caracteres", async () => {
    const svc = servicio(async () => IDENTIDAD);
    const mw = createRequireAuth(svc);
    const patologicas = [
      `Bearer ${"a".repeat(4000)}`,
      `Bearer ${"a.".repeat(2000)}`,
      `Bearer ${"a".repeat(2000)}.${"b".repeat(2000)}.`,
      `Bearer ${"-".repeat(4000)}!`,
    ];
    const inicio = performance.now();
    for (const authorization of patologicas) {
      const { args } = await ejecutar(mw, { headers: { authorization } });
      assert.equal(args[0].code, "INVALID_TOKEN");
    }
    assert.ok(performance.now() - inicio < 200, "tardó demasiado: posible ReDoS");
    assert.equal(svc.llamadas.length, 0);
  });
});

describe("requireRole", () => {
  const con = (rol) => ({ admin: { ...IDENTIDAD, rol } });

  it("deja pasar a quien tiene el rol permitido", async () => {
    const { args } = await ejecutar(requireRole("admin"), con("admin"));
    assert.deepEqual(args, []);
  });

  it("responde 403 FORBIDDEN a quien tiene otro rol", async () => {
    const { args } = await ejecutar(requireRole("admin"), con("recepcion"));

    const [err] = args;
    assert.ok(err instanceof AppError);
    assert.equal(err.statusCode, 403);
    assert.equal(err.code, "FORBIDDEN");
  });

  it("compara el rol exactamente: ni mayúsculas, ni espacios, ni arreglos, ni objetos, ni vacíos", async () => {
    const raros = [
      "Admin",
      "ADMIN",
      " admin",
      "admin ",
      "admin\n",
      ["admin"],
      { toString: () => "admin" },
      "",
      undefined,
      null,
      1,
      true,
    ];
    for (const rol of raros) {
      const { args } = await ejecutar(requireRole("admin"), con(rol));
      assert.equal(args[0]?.statusCode, 403, JSON.stringify(rol) ?? String(rol));
    }
  });

  it("acepta varios roles", async () => {
    const middleware = requireRole("admin", "recepcion");
    assert.deepEqual((await ejecutar(middleware, con("admin"))).args, []);
    assert.deepEqual((await ejecutar(middleware, con("recepcion"))).args, []);
    assert.equal(
      (await ejecutar(middleware, con("entrenador"))).args[0].statusCode,
      403
    );
  });

  it("FALLA CERRADO: sin identidad (montado sin requireAuth) responde 401, nunca deja pasar", async () => {
    const { args, res } = await ejecutar(requireRole("admin"), {});

    const [err] = args;
    assert.ok(err instanceof AppError);
    assert.equal(err.statusCode, 401);
    assert.equal(err.code, "AUTH_REQUIRED");
    assert.match(res.cabeceras["WWW-Authenticate"], /^Bearer /);
  });

  it("un rol enviado por el cliente (cuerpo, query, cabeceras, cookies) no cuenta: solo importa req.admin", async () => {
    const req = {
      ...con("recepcion"),
      body: { rol: "admin", role: "admin" },
      query: { rol: "admin", admin: "true" },
      headers: { "x-role": "admin", "x-admin": "true" },
      cookies: { rol: "admin" },
    };
    const { args } = await ejecutar(requireRole("admin"), req);
    assert.equal(args[0].statusCode, 403);

    // Y sin identidad, un rol del cliente tampoco abre nada.
    const sinIdentidad = await ejecutar(requireRole("admin"), {
      body: { rol: "admin" },
      headers: { "x-role": "admin" },
    });
    assert.equal(sinIdentidad.args[0].statusCode, 401);
  });

  it("exige indicar al menos un rol válido al construirlo", () => {
    for (const roles of [
      [],
      [""],
      [undefined],
      [null],
      [1],
      [["admin"]],
      ["admin", ""],
      [{}],
    ]) {
      assert.throws(() => requireRole(...roles), TypeError, JSON.stringify(roles));
    }
  });
});
