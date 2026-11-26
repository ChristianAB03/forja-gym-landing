import assert from "node:assert/strict";
import { after, before, describe, it, mock } from "node:test";
import { createAuthService } from "../src/services/auth.service.js";
import {
  COSTE_RAPIDO,
  crearAdminDePrueba,
  crearAuth,
  crearRegistroEspia,
  firmarToken,
  generarClaveAsimetrica,
  passwordAleatoria,
  tokenSinFirma,
} from "./auth.helpers.js";
import { startApp } from "./helpers.js";

/*
 * Pruebas de INTEGRACIÓN HTTP: la aplicación Express REAL (createApp), con la
 * criptografía real (bcryptjs y jose) y un repositorio de administradores en
 * memoria. No se necesita MongoDB. Lo único simulado es el almacenamiento.
 */

const JSON_HEADERS = { "Content-Type": "application/json" };
const ORIGEN_PERMITIDO = "http://localhost:5173";

// Los límites reales (10 intentos de login, 300 solicitudes) harían fallar a las
// pruebas que repiten muchas solicitudes: se suben salvo en las que los prueban.
const LIMITES_ALTOS = { LOGIN_RATE_LIMIT_MAX: "100000", RATE_LIMIT_MAX: "100000" };

function post(app, ruta, cuerpo, headers = {}) {
  const body = typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo);
  return app.request(ruta, {
    method: "POST",
    headers: {
      ...JSON_HEADERS,
      "Content-Length": Buffer.byteLength(body),
      ...headers,
    },
    body,
  });
}
const login = (app, credenciales, headers) =>
  post(app, "/api/auth/login", credenciales, headers);
const yo = (app, authorization, headers = {}) =>
  app.request("/api/auth/me", {
    headers:
      authorization === undefined
        ? headers
        : { Authorization: authorization, ...headers },
  });
const conToken = (token) => `Bearer ${token}`;

async function montar({ admins = [], env = {}, expiresInSeconds, dbState } = {}) {
  const auth = crearAuth({ admins, expiresInSeconds });
  const app = await startApp({
    env: { ...LIMITES_ALTOS, ...env },
    dbState,
    authService: auth.authService,
  });
  return { app, ...auth };
}

const FORMATO_ERROR = ["code", "message", "success"];
function assertErrorEstandar(res, status, code) {
  assert.equal(res.status, status);
  assert.match(res.headers["content-type"], /application\/json/);
  const cuerpo = res.json();
  assert.equal(cuerpo.success, false);
  assert.equal(cuerpo.code, code);
  assert.ok(typeof cuerpo.message === "string" && cuerpo.message.length > 0);
  for (const clave of Object.keys(cuerpo)) {
    assert.ok(
      [...FORMATO_ERROR, "details"].includes(clave),
      `clave inesperada: ${clave}`
    );
  }
  return cuerpo;
}

/* ====================================================================== */

describe("POST /api/auth/login", () => {
  let ctx, admin, password, inactivo, inactivoPassword;

  before(async () => {
    ({ admin, password } = await crearAdminDePrueba({
      nombre: "Ana Prueba",
      email: "ana@forja-prueba.test",
    }));
    ({ admin: inactivo, password: inactivoPassword } = await crearAdminDePrueba({
      email: "inactivo@forja-prueba.test",
      activo: false,
    }));
    ctx = await montar({ admins: [admin, inactivo] });
  });
  after(() => ctx.app.close());

  describe("credenciales correctas", () => {
    it("responde 200 con el token y SOLO los datos públicos del administrador", async () => {
      const res = await login(ctx.app, { email: admin.email, password });

      assert.equal(res.status, 200);
      assert.match(res.headers["content-type"], /application\/json/);
      const cuerpo = res.json();
      assert.deepEqual(Object.keys(cuerpo).sort(), ["data", "message", "success"]);
      assert.equal(cuerpo.success, true);
      assert.deepEqual(Object.keys(cuerpo.data).sort(), [
        "admin",
        "expiresAt",
        "expiresIn",
        "token",
        "tokenType",
      ]);
      assert.equal(cuerpo.data.tokenType, "Bearer");
      assert.equal(cuerpo.data.expiresIn, 3600);
      assert.match(cuerpo.data.token, /^[\w-]+\.[\w-]+\.[\w-]+$/);
      assert.deepEqual(cuerpo.data.admin, {
        id: admin.id,
        nombre: "Ana Prueba",
        email: "ana@forja-prueba.test",
        rol: "admin",
      });

      const expira = Date.parse(cuerpo.data.expiresAt);
      assert.ok(expira > Date.now() + 3_590_000 && expira < Date.now() + 3_610_000);
    });

    it("la respuesta no contiene hash, contraseña ni campos internos de MongoDB", async () => {
      const res = await login(ctx.app, { email: admin.email, password });

      for (const prohibido of [
        "passwordHash",
        admin.passwordHash,
        "$2b$",
        "$2a$",
        password,
        "_id",
        "__v",
        "activo",
        "createdAt",
      ]) {
        assert.ok(
          !res.text.includes(prohibido),
          `la respuesta contiene «${prohibido}»`
        );
      }
    });

    it("no se puede guardar en caché, no usa cookies y lleva las cabeceras de Helmet", async () => {
      const res = await login(ctx.app, { email: admin.email, password });

      assert.equal(res.headers["cache-control"], "no-store");
      assert.equal(res.headers["set-cookie"], undefined);
      assert.equal(res.headers["x-content-type-options"], "nosniff");
      assert.equal(res.headers["x-powered-by"], undefined);
    });

    it("el token recibido abre /api/auth/me y devuelve al mismo administrador", async () => {
      const { data } = (
        await login(ctx.app, { email: admin.email, password })
      ).json();
      const res = await yo(ctx.app, conToken(data.token));

      assert.equal(res.status, 200);
      assert.deepEqual(res.json().data.admin, data.admin);
    });

    it("el correo se normaliza: mayúsculas y espacios no importan", async () => {
      for (const email of [
        "ANA@FORJA-PRUEBA.TEST",
        "  ana@forja-prueba.test ",
        "Ana@Forja-Prueba.Test",
      ]) {
        const res = await login(ctx.app, { email, password });
        assert.equal(res.status, 200, JSON.stringify(email));
      }
    });
  });

  describe("credenciales incorrectas: sin pistas sobre qué falló", () => {
    it("correo inexistente, contraseña incorrecta y cuenta desactivada devuelven EXACTAMENTE lo mismo", async () => {
      const inexistente = await login(ctx.app, {
        email: "nadie@forja-prueba.test",
        password: passwordAleatoria(),
      });
      const incorrecta = await login(ctx.app, {
        email: admin.email,
        password: passwordAleatoria(),
      });
      const desactivada = await login(ctx.app, {
        email: inactivo.email,
        password: inactivoPassword,
      });

      for (const res of [inexistente, incorrecta, desactivada]) {
        assert.equal(res.status, 401);
        assert.equal(res.headers["cache-control"], "no-store");
      }
      assert.equal(inexistente.text, incorrecta.text);
      assert.equal(incorrecta.text, desactivada.text);
      assert.equal(
        inexistente.headers["content-length"],
        desactivada.headers["content-length"]
      );
      assert.deepEqual(incorrecta.json(), {
        success: false,
        message: "Correo o contraseña incorrectos.",
        code: "INVALID_CREDENTIALS",
      });
    });

    it("una contraseña casi correcta (otro caso, espacios, un carácter de más) no entra", async () => {
      for (const mala of [
        password.toUpperCase(),
        ` ${password}`,
        `${password} `,
        `${password}x`,
        password.slice(0, -1),
      ]) {
        if (mala === password) continue;
        const res = await login(ctx.app, { email: admin.email, password: mala });
        assert.equal(res.status, 401, JSON.stringify(mala));
      }
    });

    it("una contraseña de más de 72 bytes se rechaza ANTES de llegar a bcrypt (no se trunca)", async () => {
      const antes = ctx.repo.llamadas.length;
      const res = await login(ctx.app, {
        email: admin.email,
        password: `${password}${"x".repeat(80)}`,
      });

      assertErrorEstandar(res, 422, "VALIDATION_ERROR");
      assert.equal(
        ctx.repo.llamadas.length,
        antes,
        "no debe consultarse la base de datos"
      );
    });

    it("no devuelve ningún token ni en el cuerpo ni en cabeceras", async () => {
      const res = await login(ctx.app, {
        email: admin.email,
        password: passwordAleatoria(),
      });
      assert.ok(!/token|bearer|eyJ/i.test(res.text));
      assert.equal(res.headers.authorization, undefined);
      assert.equal(res.headers["set-cookie"], undefined);
    });
  });

  describe("entradas mal formadas (todas antes de tocar la base de datos)", () => {
    async function sinConsultarLaBase(accion) {
      const antes = ctx.repo.llamadas.length;
      const res = await accion();
      assert.equal(
        ctx.repo.llamadas.length,
        antes,
        "se consultó la base de datos con una entrada inválida"
      );
      return res;
    }

    it("sin cuerpo, vacío o sin credenciales: 422 indicando qué falta", async () => {
      const sinCuerpo = await sinConsultarLaBase(() =>
        ctx.app.request("/api/auth/login", { method: "POST" })
      );
      assertErrorEstandar(sinCuerpo, 422, "VALIDATION_ERROR");

      const vacio = await sinConsultarLaBase(() => login(ctx.app, {}));
      const cuerpo = assertErrorEstandar(vacio, 422, "VALIDATION_ERROR");
      assert.deepEqual(cuerpo.details.map((d) => d.campo).sort(), [
        "email",
        "password",
      ]);

      const soloCorreo = await sinConsultarLaBase(() =>
        login(ctx.app, { email: admin.email })
      );
      assert.deepEqual(
        assertErrorEstandar(soloCorreo, 422, "VALIDATION_ERROR").details.map(
          (d) => d.campo
        ),
        ["password"]
      );
    });

    it("JSON malformado: 400 sin detalles del parser", async () => {
      const res = await sinConsultarLaBase(() =>
        post(ctx.app, "/api/auth/login", '{"email": ')
      );
      assertErrorEstandar(res, 400, "INVALID_JSON");
      assert.ok(!/unexpected|position|token|JSON\.parse/i.test(res.text));
    });

    it("el cuerpo debe ser un objeto: arreglos, textos, números y null no sirven", async () => {
      for (const cuerpo of [
        "[]",
        '["a@b.co","x"]',
        '"texto"',
        "42",
        "null",
        "true",
      ]) {
        const res = await sinConsultarLaBase(() =>
          post(ctx.app, "/api/auth/login", cuerpo)
        );
        assert.ok([400, 422].includes(res.status), `${cuerpo} -> ${res.status}`);
        assert.equal(res.json().success, false);
      }
    });

    it("rechaza operadores de MongoDB en lugar de texto (inyección NoSQL), sin consultar nada", async () => {
      const ataques = [
        { email: { $ne: null }, password: { $ne: null } },
        { email: { $gt: "" }, password: { $gt: "" } },
        { email: admin.email, password: { $ne: "" } },
        { email: { $regex: ".*" }, password: passwordAleatoria() },
        { email: { $where: "sleep(5000)" }, password: "x" },
        { email: [admin.email], password: [password] },
        { email: admin.email, password: { $exists: true } },
        { email: { $in: [admin.email] }, password: password },
      ];
      for (const ataque of ataques) {
        const res = await sinConsultarLaBase(() => login(ctx.app, ataque));
        assertErrorEstandar(res, 422, "VALIDATION_ERROR");
      }
    });

    it("rechaza campos que no son correo y contraseña: rol, passwordHash, nombre… (no es un registro)", async () => {
      for (const extra of [
        { rol: "admin" },
        { passwordHash: admin.passwordHash },
        { nombre: "Intruso Total" },
        { activo: true },
        { isAdmin: true },
      ]) {
        const res = await sinConsultarLaBase(() =>
          login(ctx.app, { email: admin.email, password, ...extra })
        );
        const cuerpo = assertErrorEstandar(res, 422, "VALIDATION_ERROR");
        assert.deepEqual(
          cuerpo.details.map((d) => d.campo),
          Object.keys(extra)
        );
        assert.ok(!res.text.includes(password), "el error repite la contraseña");
      }
    });

    it("rechaza __proto__ en el cuerpo y no contamina Object.prototype", async () => {
      const res = await sinConsultarLaBase(() =>
        post(
          ctx.app,
          "/api/auth/login",
          `{"email":"${admin.email}","password":"x","__proto__":{"rol":"admin"}}`
        )
      );
      assertErrorEstandar(res, 422, "VALIDATION_ERROR");
      assert.equal({}.rol, undefined);
    });

    it("correo con formato inválido: 422 (nada de ' OR 1=1, comodines ni espacios)", async () => {
      for (const email of [
        "",
        "sin-arroba",
        "a@b",
        "x' OR '1'='1",
        "ana@forja-prueba.test ' --",
        ".*",
        "admin",
      ]) {
        const res = await sinConsultarLaBase(() =>
          login(ctx.app, { email, password: "x" })
        );
        assertErrorEstandar(res, 422, "VALIDATION_ERROR");
      }
    });

    it("contraseña vacía o con caracteres de control: 422", async () => {
      for (const pw of ["", "con\ttab", "con\nsalto", "nulo\u0000"]) {
        const res = await sinConsultarLaBase(() =>
          login(ctx.app, { email: admin.email, password: pw })
        );
        assertErrorEstandar(res, 422, "VALIDATION_ERROR");
      }
    });

    it("las credenciales SOLO se leen del cuerpo JSON: ni de la URL, ni de Basic, ni de otras cabeceras", async () => {
      const consulta = `email=${encodeURIComponent(admin.email)}&password=${encodeURIComponent(password)}`;
      const enUrl = await sinConsultarLaBase(() =>
        post(ctx.app, `/api/auth/login?${consulta}`, {})
      );
      assertErrorEstandar(enUrl, 422, "VALIDATION_ERROR");

      const basic = Buffer.from(`${admin.email}:${password}`).toString("base64");
      const enBasic = await sinConsultarLaBase(() =>
        post(ctx.app, "/api/auth/login", {}, { Authorization: `Basic ${basic}` })
      );
      assertErrorEstandar(enBasic, 422, "VALIDATION_ERROR");

      const enCabeceras = await sinConsultarLaBase(() =>
        post(
          ctx.app,
          "/api/auth/login",
          {},
          { "X-Email": admin.email, "X-Password": password }
        )
      );
      assertErrorEstandar(enCabeceras, 422, "VALIDATION_ERROR");
    });

    it("un formulario (urlencoded) o texto plano no se interpretan: 422", async () => {
      const cuerpo = `email=${encodeURIComponent(admin.email)}&password=${encodeURIComponent(password)}`;
      for (const tipo of ["application/x-www-form-urlencoded", "text/plain"]) {
        const res = await sinConsultarLaBase(() =>
          ctx.app.request("/api/auth/login", {
            method: "POST",
            headers: {
              "Content-Type": tipo,
              "Content-Length": Buffer.byteLength(cuerpo),
            },
            body: cuerpo,
          })
        );
        assertErrorEstandar(res, 422, "VALIDATION_ERROR");
      }
    });

    it("un cuerpo de más de 10 kb se rechaza con 413", async () => {
      const res = await sinConsultarLaBase(() =>
        login(ctx.app, { email: admin.email, password: "a".repeat(11 * 1024) })
      );
      assertErrorEstandar(res, 413, "PAYLOAD_TOO_LARGE");
    });
  });

  describe("métodos y estado del servicio", () => {
    it("solo acepta POST: el resto responde 405 con la cabecera Allow", async () => {
      for (const method of ["GET", "HEAD", "PUT", "PATCH", "DELETE"]) {
        const res = await ctx.app.request("/api/auth/login", { method });
        assert.equal(res.status, 405, method);
        assert.equal(res.headers.allow, "POST", method);
      }
    });

    it("con MongoDB caído responde 503 sin intentar autenticar", async () => {
      ctx.app.db.state = "disconnected";
      const antes = ctx.repo.llamadas.length;
      try {
        const res = await login(ctx.app, { email: admin.email, password });
        assertErrorEstandar(res, 503, "DATABASE_UNAVAILABLE");
        assert.equal(ctx.repo.llamadas.length, antes);
      } finally {
        ctx.app.db.state = "connected";
      }
    });
  });
});

/* ====================================================================== */

describe("GET /api/auth/me y el middleware de autenticación", () => {
  let ctx, admin, password;

  before(async () => {
    ({ admin, password } = await crearAdminDePrueba({
      nombre: "Ana Prueba",
      email: "ana@forja-prueba.test",
    }));
    ctx = await montar({ admins: [admin] });
  });
  after(() => ctx.app.close());

  const tokenValido = async () => (await ctx.tokenService.sign(admin.id)).token;

  describe("sesión válida", () => {
    it("responde 200 con la identidad pública y nada más", async () => {
      const res = await yo(ctx.app, conToken(await tokenValido()));

      assert.equal(res.status, 200);
      assert.deepEqual(res.json(), {
        success: true,
        message: "Sesión válida.",
        data: {
          admin: {
            id: admin.id,
            nombre: "Ana Prueba",
            email: "ana@forja-prueba.test",
            rol: "admin",
          },
        },
      });
      assert.equal(res.headers["cache-control"], "no-store");
      for (const prohibido of [
        admin.passwordHash,
        "passwordHash",
        password,
        "_id",
        "activo",
      ]) {
        assert.ok(!res.text.includes(prohibido));
      }
    });

    it("no devuelve de vuelta el token", async () => {
      const token = await tokenValido();
      const res = await yo(ctx.app, conToken(token));
      assert.ok(!res.text.includes(token));
    });

    it("el esquema «Bearer» no distingue mayúsculas (RFC 7235)", async () => {
      const token = await tokenValido();
      for (const esquema of ["Bearer", "bearer", "BEARER"]) {
        assert.equal(
          (await yo(ctx.app, `${esquema} ${token}`)).status,
          200,
          esquema
        );
      }
    });

    it("HEAD funciona igual que GET (sin cuerpo)", async () => {
      const res = await ctx.app.request("/api/auth/me", {
        method: "HEAD",
        headers: { Authorization: conToken(await tokenValido()) },
      });
      assert.equal(res.status, 200);
      assert.equal(res.text, "");
    });
  });

  describe("sin sesión", () => {
    it("sin cabecera Authorization: 401 AUTH_REQUIRED con WWW-Authenticate", async () => {
      const res = await yo(ctx.app, undefined);

      const cuerpo = assertErrorEstandar(res, 401, "AUTH_REQUIRED");
      assert.equal(cuerpo.message, "Inicia sesión para continuar.");
      assert.match(res.headers["www-authenticate"], /^Bearer/);
      assert.equal(res.headers["cache-control"], "no-store");
    });

    it("cabeceras mal formadas: 401 INVALID_TOKEN", async () => {
      const token = await tokenValido();
      const malas = [
        "",
        "Bearer",
        "Bearer ",
        "Bearer abc",
        "Bearer a.b",
        "Bearer a.b.c.d",
        "Basic dXNlcjpwYXNz",
        "Token " + token,
        token, // sin esquema
        `Bearer ${token} ${token}`,
        `Bearer  ${token}`,
        `Bearer\t${token}`,
        `Bearer ${token}.extra`,
        `Bearer ${"a".repeat(5000)}`,
        "Bearer null",
        "Bearer undefined",
        "Bearer [object Object]",
      ];
      for (const cabecera of malas) {
        const res = await yo(ctx.app, cabecera);
        assertErrorEstandar(res, 401, "INVALID_TOKEN");
        assert.match(res.headers["www-authenticate"], /^Bearer/);
      }
    });

    it("el token NO se acepta fuera de la cabecera Authorization: ni en la URL, ni en el cuerpo, ni en cookies", async () => {
      const token = await tokenValido();

      for (const parametro of [
        "token",
        "access_token",
        "jwt",
        "auth",
        "authorization",
        "Authorization",
        "bearer",
      ]) {
        const res = await ctx.app.request(
          `/api/auth/me?${parametro}=${encodeURIComponent(token)}`
        );
        assertErrorEstandar(res, 401, "AUTH_REQUIRED");
      }
      const conBearerEnUrl = await ctx.app.request(
        `/api/auth/me?Authorization=${encodeURIComponent(conToken(token))}`
      );
      assertErrorEstandar(conBearerEnUrl, 401, "AUTH_REQUIRED");

      const cookie = await ctx.app.request("/api/auth/me", {
        headers: { Cookie: `token=${token}; access_token=${token}; jwt=${token}` },
      });
      assertErrorEstandar(cookie, 401, "AUTH_REQUIRED");

      // Un GET con cuerpo necesita Content-Length declarado (el cliente de Node no
      // lo añade solo, y sin él el parser HTTP responde 400 antes de llegar a la app).
      const cuerpo = JSON.stringify({ token, access_token: token });
      const enCuerpo = await ctx.app.request("/api/auth/me", {
        headers: { ...JSON_HEADERS, "Content-Length": Buffer.byteLength(cuerpo) },
        body: cuerpo,
      });
      assertErrorEstandar(enCuerpo, 401, "AUTH_REQUIRED");
    });

    it("una cabecera inválida NO se «rescata» con un token válido en la URL", async () => {
      const token = await tokenValido();
      const res = await ctx.app.request(
        `/api/auth/me?token=${encodeURIComponent(token)}`,
        {
          headers: { Authorization: "Bearer basura" },
        }
      );
      assertErrorEstandar(res, 401, "INVALID_TOKEN");
    });
  });

  describe("tokens inválidos", () => {
    it("un token caducado: 401 TOKEN_EXPIRED", async () => {
      const { token } = await ctx.tokenService.sign(admin.id, {
        now: new Date(Date.now() - 2 * 3600 * 1000),
      });
      const cuerpo = assertErrorEstandar(
        await yo(ctx.app, conToken(token)),
        401,
        "TOKEN_EXPIRED"
      );
      assert.match(cuerpo.message, /sesión expiró/i);
    });

    it("un token manipulado (otra carga con la firma original): 401 INVALID_TOKEN", async () => {
      const token = await tokenValido();
      const [cabecera, carga, firma] = token.split(".");
      const alterada = Buffer.from(
        JSON.stringify({
          ...JSON.parse(Buffer.from(carga, "base64url")),
          exp: 4_000_000_000,
        })
      ).toString("base64url");

      assertErrorEstandar(
        await yo(ctx.app, conToken(`${cabecera}.${alterada}.${firma}`)),
        401,
        "INVALID_TOKEN"
      );
    });

    it("un token con la firma alterada: 401 INVALID_TOKEN", async () => {
      const [cabecera, carga, firma] = (await tokenValido()).split(".");
      const corrupta =
        firma.slice(0, 10) + (firma[10] === "A" ? "B" : "A") + firma.slice(11);
      assertErrorEstandar(
        await yo(ctx.app, conToken(`${cabecera}.${carga}.${corrupta}`)),
        401,
        "INVALID_TOKEN"
      );
    });

    it("un token firmado con OTRO secreto: 401 INVALID_TOKEN", async () => {
      const ajeno = crearAuth({
        secret: passwordAleatoria() + passwordAleatoria() + passwordAleatoria(),
      });
      const { token } = await ajeno.tokenService.sign(admin.id);
      assertErrorEstandar(await yo(ctx.app, conToken(token)), 401, "INVALID_TOKEN");
    });

    it("algoritmos no permitidos: none, HS512 y ES256 se rechazan con 401", async () => {
      const { privateKey } = await generarClaveAsimetrica();
      const tokens = [
        tokenSinFirma(admin.id),
        await firmarToken({ sub: admin.id, alg: "HS512" }),
        await firmarToken({ sub: admin.id, alg: "ES256", clave: privateKey }),
      ];
      for (const token of tokens) {
        assertErrorEstandar(
          await yo(ctx.app, conToken(token)),
          401,
          "INVALID_TOKEN"
        );
      }
    });

    it("tokens bien firmados pero sin caducidad o con campos obligatorios ausentes: 401", async () => {
      for (const falta of ["exp", "sub", "iat", "jti"]) {
        const token = await firmarToken({ sub: admin.id, quitar: [falta] });
        assertErrorEstandar(
          await yo(ctx.app, conToken(token)),
          401,
          "INVALID_TOKEN"
        );
      }
    });

    it("el mensaje de error no revela por qué falló la verificación", async () => {
      const [cabecera, carga] = (await tokenValido()).split(".");
      const res = await yo(
        ctx.app,
        conToken(`${cabecera}.${carga}.${"A".repeat(43)}`)
      );
      assert.ok(
        !/signature|firma|jose|JWS|JWT|algorithm|secret/i.test(res.json().message)
      );
    });
  });

  describe("la cuenta manda sobre el token", () => {
    it("tras DESACTIVAR la cuenta, un token todavía vigente deja de funcionar", async () => {
      const { admin: otro, password: pw } = await crearAdminDePrueba({
        email: "temporal@forja-prueba.test",
      });
      const local = await montar({ admins: [otro] });
      try {
        const { data } = (
          await login(local.app, { email: otro.email, password: pw })
        ).json();
        assert.equal((await yo(local.app, conToken(data.token))).status, 200);

        local.repo.almacen.get(otro.id).activo = false;

        assertErrorEstandar(
          await yo(local.app, conToken(data.token)),
          401,
          "INVALID_TOKEN"
        );
        // Y tampoco puede iniciar sesión de nuevo.
        assert.equal(
          (await login(local.app, { email: otro.email, password: pw })).status,
          401
        );
      } finally {
        await local.app.close();
      }
    });

    it("tras ELIMINAR la cuenta, el token deja de funcionar", async () => {
      const { admin: otro, password: pw } = await crearAdminDePrueba({
        email: "borrado@forja-prueba.test",
      });
      const local = await montar({ admins: [otro] });
      try {
        const { data } = (
          await login(local.app, { email: otro.email, password: pw })
        ).json();
        local.repo.almacen.delete(otro.id);
        assertErrorEstandar(
          await yo(local.app, conToken(data.token)),
          401,
          "INVALID_TOKEN"
        );
      } finally {
        await local.app.close();
      }
    });

    it("un token firmado para un administrador inexistente se rechaza", async () => {
      const { token } = await ctx.tokenService.sign("65f1a2b3c4d5e6f708192a3b");
      assertErrorEstandar(await yo(ctx.app, conToken(token)), 401, "INVALID_TOKEN");
    });
  });

  describe("autorización por rol (el rol lo decide el backend)", () => {
    it("una cuenta con un rol que no es admin recibe 403 aunque su token sea perfecto", async () => {
      const { admin: recepcion } = await crearAdminDePrueba({
        email: "recepcion@forja-prueba.test",
        rol: "recepcion",
      });
      const local = await montar({ admins: [recepcion] });
      try {
        const { token } = await local.tokenService.sign(recepcion.id);
        const res = await yo(local.app, conToken(token));

        const cuerpo = assertErrorEstandar(res, 403, "FORBIDDEN");
        assert.equal(
          cuerpo.message,
          "No tienes permiso para realizar esta acción."
        );
      } finally {
        await local.app.close();
      }
    });

    it("un rol escrito DENTRO del token no concede nada: manda el de la base de datos", async () => {
      const { admin: recepcion } = await crearAdminDePrueba({
        email: "recepcion@forja-prueba.test",
        rol: "recepcion",
      });
      const local = await montar({ admins: [recepcion, admin] });
      try {
        const pretendeSerAdmin = await firmarToken({
          sub: recepcion.id,
          extra: {
            rol: "admin",
            role: "admin",
            roles: ["admin"],
            admin: true,
            isAdmin: true,
          },
        });
        assertErrorEstandar(
          await yo(local.app, conToken(pretendeSerAdmin)),
          403,
          "FORBIDDEN"
        );

        // Y al revés: un admin real no cambia por afirmar otro rol en el token.
        const dice = await firmarToken({
          sub: admin.id,
          extra: { rol: "superadmin" },
        });
        const res = await yo(local.app, conToken(dice));
        assert.equal(res.status, 200);
        assert.equal(res.json().data.admin.rol, "admin");
      } finally {
        await local.app.close();
      }
    });

    it("un rol enviado en la solicitud (cabeceras, URL, cuerpo) no cambia nada", async () => {
      const { admin: recepcion } = await crearAdminDePrueba({
        email: "recepcion@forja-prueba.test",
        rol: "recepcion",
      });
      const local = await montar({ admins: [recepcion] });
      try {
        const { token } = await local.tokenService.sign(recepcion.id);
        const res = await local.app.request(
          "/api/auth/me?rol=admin&role=admin&admin=true",
          {
            headers: {
              Authorization: conToken(token),
              "X-Role": "admin",
              "X-Admin": "true",
              Cookie: "rol=admin",
            },
          }
        );
        assertErrorEstandar(res, 403, "FORBIDDEN");
      } finally {
        await local.app.close();
      }
    });
  });

  describe("método y estado del servicio", () => {
    it("solo acepta GET/HEAD: POST, PUT, PATCH y DELETE responden 405", async () => {
      const token = await tokenValido();
      for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
        const res = await ctx.app.request("/api/auth/me", {
          method,
          headers: { Authorization: conToken(token) },
        });
        assert.equal(res.status, 405, method);
        assert.equal(res.headers.allow, "GET, HEAD", method);
      }
    });

    it("con MongoDB caído responde 503, no un 401 engañoso", async () => {
      const token = await tokenValido();
      ctx.app.db.state = "disconnected";
      try {
        assertErrorEstandar(
          await yo(ctx.app, conToken(token)),
          503,
          "DATABASE_UNAVAILABLE"
        );
      } finally {
        ctx.app.db.state = "connected";
      }
    });
  });
});

/* ====================================================================== */

describe("Límite de intentos de inicio de sesión", () => {
  const LOGIN = { LOGIN_RATE_LIMIT_MAX: "3", LOGIN_RATE_LIMIT_WINDOW_MS: "900000" };

  async function preparar(env = {}) {
    const { admin, password } = await crearAdminDePrueba({
      email: "ana@forja-prueba.test",
    });
    const ctx = await montar({ admins: [admin], env: { ...LOGIN, ...env } });
    const fallo = (headers) =>
      login(
        ctx.app,
        { email: admin.email, password: passwordAleatoria() },
        headers
      );
    const acierto = (headers) =>
      login(ctx.app, { email: admin.email, password }, headers);
    return { ...ctx, admin, password, fallo, acierto };
  }

  it("tras 3 intentos fallidos desde la misma IP, el 4º recibe 429 en el formato estándar", async () => {
    const t = await preparar();
    try {
      for (let i = 1; i <= 3; i++)
        assert.equal((await t.fallo()).status, 401, `intento ${i}`);

      const bloqueado = await t.fallo();
      const cuerpo = assertErrorEstandar(bloqueado, 429, "RATE_LIMITED");
      assert.match(cuerpo.message, /intentos de inicio de sesión/);
      assert.ok(Number(bloqueado.headers["retry-after"]) > 0);
      assert.ok(bloqueado.headers.ratelimit);
      assert.ok(bloqueado.headers["ratelimit-policy"]);
    } finally {
      await t.app.close();
    }
  });

  it("con los valores reales: 10 intentos fallidos por IP cada 15 minutos (el 11.º recibe 429)", async () => {
    const t = await preparar({ LOGIN_RATE_LIMIT_MAX: undefined });
    try {
      assert.deepEqual(t.app.config.loginRateLimit, {
        windowMs: 15 * 60 * 1000,
        limit: 10,
      });
      for (let i = 1; i <= 10; i++) {
        assert.equal((await t.fallo()).status, 401, `intento ${i}`);
      }
      assertErrorEstandar(await t.fallo(), 429, "RATE_LIMITED");
    } finally {
      await t.app.close();
    }
  });

  it("es un límite PROPIO del login: salta antes que el general y con su mensaje", async () => {
    const t = await preparar({ RATE_LIMIT_MAX: "100000" });
    try {
      for (let i = 0; i < 3; i++) await t.fallo();
      const bloqueado = await t.fallo();

      assert.equal(bloqueado.status, 429);
      assert.ok(
        !/Demasiadas solicitudes/.test(bloqueado.json().message),
        "salió el límite general"
      );
    } finally {
      await t.app.close();
    }
  });

  it("con el límite activo, incluso la contraseña CORRECTA recibe 429 (la fuerza bruta no puede seguir)", async () => {
    const t = await preparar();
    try {
      for (let i = 0; i < 3; i++) await t.fallo();
      assertErrorEstandar(await t.acierto(), 429, "RATE_LIMITED");
    } finally {
      await t.app.close();
    }
  });

  it("los inicios de sesión CORRECTOS no gastan cupo: se puede entrar muchas veces", async () => {
    const t = await preparar();
    try {
      for (let i = 0; i < 8; i++)
        assert.equal((await t.acierto()).status, 200, `acierto ${i + 1}`);
      // Y los fallos siguen teniendo su cupo completo.
      for (let i = 0; i < 3; i++) assert.equal((await t.fallo()).status, 401);
      assert.equal((await t.fallo()).status, 429);
    } finally {
      await t.app.close();
    }
  });

  it("un acierto en medio de los fallos no reinicia ni borra el recuento", async () => {
    const t = await preparar();
    try {
      assert.equal((await t.fallo()).status, 401);
      assert.equal((await t.fallo()).status, 401);
      assert.equal((await t.acierto()).status, 200);
      assert.equal((await t.fallo()).status, 401); // 3 fallos en total: aún dentro del cupo
      assert.equal((await t.fallo()).status, 429);
    } finally {
      await t.app.close();
    }
  });

  it("no es un bloqueo permanente: pasada la ventana se puede volver a intentar", async () => {
    const t = await preparar({ LOGIN_RATE_LIMIT_WINDOW_MS: "1000" });
    try {
      for (let i = 0; i < 3; i++) await t.fallo();
      assert.equal((await t.fallo()).status, 429);

      await new Promise((resolve) => setTimeout(resolve, 1300));

      assert.equal((await t.acierto()).status, 200);
    } finally {
      await t.app.close();
    }
  });

  it("también cuentan los intentos con cuerpo inválido: no se puede sondear sin gastar cupo", async () => {
    const t = await preparar();
    try {
      for (let i = 0; i < 3; i++)
        assert.equal((await login(t.app, {})).status, 422);
      assert.equal((await login(t.app, {})).status, 429);
    } finally {
      await t.app.close();
    }
  });

  it("no bloquea cuentas: otro cliente (otra IP detrás del proxy) sigue pudiendo entrar", async () => {
    const t = await preparar({ TRUST_PROXY: "1" });
    const desde = (ip) => ({ "X-Forwarded-For": ip });
    try {
      for (let i = 0; i < 3; i++) await t.fallo(desde("203.0.113.7"));
      assert.equal((await t.fallo(desde("203.0.113.7"))).status, 429);

      // El administrador legítimo, desde su propia IP, entra con normalidad.
      assert.equal((await t.acierto(desde("198.51.100.9"))).status, 200);
    } finally {
      await t.app.close();
    }
  });

  it("no se esquiva falsificando X-Forwarded-For (sin proxy de confianza se ignora)", async () => {
    const t = await preparar({ TRUST_PROXY: "0" });
    const error = mock.method(console, "error", () => {}); // express-rate-limit avisa de la cabecera
    try {
      for (const ip of ["10.0.0.1", "10.0.0.2", "10.0.0.3"]) {
        assert.equal((await t.fallo({ "X-Forwarded-For": ip })).status, 401);
      }
      assert.equal((await t.fallo({ "X-Forwarded-For": "10.0.0.4" })).status, 429);
    } finally {
      error.mock.restore();
      await t.app.close();
    }
  });

  it("detrás de 1 proxy de confianza, anteponer IPs falsas tampoco sirve", async () => {
    const t = await preparar({ TRUST_PROXY: "1" });
    try {
      for (let i = 0; i < 3; i++)
        await t.fallo({ "X-Forwarded-For": "203.0.113.7" });
      for (const falsa of ["10.0.0.1", "10.0.0.2"]) {
        const res = await t.fallo({ "X-Forwarded-For": `${falsa}, 203.0.113.7` });
        assert.equal(res.status, 429, falsa);
      }
    } finally {
      await t.app.close();
    }
  });

  it("el límite del login no afecta a otras rutas (/health, /me con sesión)", async () => {
    const t = await preparar();
    try {
      const { data } = (await t.acierto()).json();
      for (let i = 0; i < 4; i++) await t.fallo();

      assert.equal((await t.app.request("/api/health")).status, 200);
      assert.equal((await yo(t.app, conToken(data.token))).status, 200);
    } finally {
      await t.app.close();
    }
  });

  it("los 503 por MongoDB caído NO gastan cupo de intentos", async () => {
    const t = await preparar();
    try {
      t.app.db.state = "disconnected";
      for (let i = 0; i < 6; i++) assert.equal((await t.fallo()).status, 503);
      t.app.db.state = "connected";

      assert.equal((await t.acierto()).status, 200);
    } finally {
      await t.app.close();
    }
  });

  it("el límite GENERAL de /api sigue activo también para /api/auth", async () => {
    const t = await preparar({ RATE_LIMIT_MAX: "2", LOGIN_RATE_LIMIT_MAX: "100" });
    try {
      assert.equal((await yo(t.app, undefined)).status, 401);
      assert.equal((await yo(t.app, undefined)).status, 401);
      const general = await yo(t.app, undefined);
      assertErrorEstandar(general, 429, "RATE_LIMITED");
      assert.match(general.json().message, /Demasiadas solicitudes/);
    } finally {
      await t.app.close();
    }
  });
});

/* ====================================================================== */

describe("CORS en las rutas de autenticación", () => {
  let ctx, admin, password;
  before(async () => {
    ({ admin, password } = await crearAdminDePrueba({
      email: "ana@forja-prueba.test",
    }));
    ctx = await montar({ admins: [admin] });
  });
  after(() => ctx.app.close());

  it("el preflight del login desde el frontend permitido anuncia POST, Content-Type y Authorization", async () => {
    const res = await ctx.app.request("/api/auth/login", {
      method: "OPTIONS",
      headers: {
        Origin: ORIGEN_PERMITIDO,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type,authorization",
      },
    });

    assert.equal(res.status, 204);
    assert.equal(res.headers["access-control-allow-origin"], ORIGEN_PERMITIDO);
    assert.match(res.headers["access-control-allow-methods"], /POST/);
    assert.match(res.headers["access-control-allow-headers"], /Authorization/);
    assert.equal(res.headers["access-control-allow-credentials"], undefined);
  });

  it("un origen ajeno no puede iniciar sesión: 403 y ni siquiera se consulta la base de datos", async () => {
    const antes = ctx.repo.llamadas.length;
    const res = await login(
      ctx.app,
      { email: admin.email, password },
      { Origin: "https://sitio-ajeno.example" }
    );

    assertErrorEstandar(res, 403, "CORS_ORIGIN_DENIED");
    assert.equal(res.headers["access-control-allow-origin"], undefined);
    assert.equal(ctx.repo.llamadas.length, antes);
  });

  it("un origen ajeno tampoco puede consultar /me aunque tenga un token válido", async () => {
    const { token } = await ctx.tokenService.sign(admin.id);
    const res = await yo(ctx.app, conToken(token), {
      Origin: "https://sitio-ajeno.example",
    });
    assertErrorEstandar(res, 403, "CORS_ORIGIN_DENIED");
  });

  it("desde el frontend permitido, la respuesta lleva Access-Control-Allow-Origin y NO credenciales", async () => {
    const res = await login(
      ctx.app,
      { email: admin.email, password },
      { Origin: ORIGEN_PERMITIDO }
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers["access-control-allow-origin"], ORIGEN_PERMITIDO);
    assert.equal(res.headers["access-control-allow-credentials"], undefined);
  });
});

/* ====================================================================== */

describe("No existe ninguna vía para registrar administradores", () => {
  let ctx, admin;
  before(async () => {
    ({ admin } = await crearAdminDePrueba({ email: "ana@forja-prueba.test" }));
    ctx = await montar({ admins: [admin] });
  });
  after(() => ctx.app.close());

  const RUTAS_DE_REGISTRO = [
    "/api/auth/register",
    "/api/auth/registro",
    "/api/auth/signup",
    "/api/auth/sign-up",
    "/api/auth/create-admin",
    "/api/auth/crear-admin",
    "/api/auth/admin",
    "/api/auth",
    "/api/auth/",
    "/api/auth/login/register",
    "/api/register",
    "/api/registro",
    "/api/signup",
    "/api/admin",
    "/api/admins",
    "/api/admin/register",
    "/api/administradores",
    "/api/administrador",
    "/api/usuarios",
    "/api/users",
    "/api/user",
  ];
  const DATOS_DE_ALTA = {
    nombre: "Intruso Total",
    email: "intruso@forja-prueba.test",
    password: passwordAleatoria() + "Zq",
    rol: "admin",
  };

  it("ninguna ruta de alta responde con éxito con ningún método de escritura, y no se crea nada", async () => {
    const antes = JSON.stringify([...ctx.repo.almacen.values()]);
    const llamadasAntes = ctx.repo.llamadas.length;

    for (const ruta of RUTAS_DE_REGISTRO) {
      for (const method of ["POST", "PUT", "PATCH"]) {
        const res = await ctx.app.request(ruta, {
          method,
          headers: { ...JSON_HEADERS },
          body: JSON.stringify(DATOS_DE_ALTA),
        });
        // Todo lo que cuelga de /api/admin es el panel de la etapa 5 y exige una
        // sesión: sin ella responde 401 (no 404), para no revelar qué rutas hay.
        const delPanel = ruta === "/api/admin" || ruta.startsWith("/api/admin/");
        assert.ok(
          (delPanel ? [401] : [404, 405]).includes(res.status),
          `${method} ${ruta} -> ${res.status}`
        );
        assert.equal(res.json().success, false);
      }
    }

    assert.equal(
      JSON.stringify([...ctx.repo.almacen.values()]),
      antes,
      "se creó o modificó un administrador"
    );
    assert.ok(
      ctx.repo.llamadas
        .slice(llamadasAntes)
        .every(([metodo]) => metodo !== "create"),
      "se intentó crear un administrador"
    );
  });

  it("enviar datos de alta al login no crea nada: se rechaza por traer campos de más", async () => {
    const res = await login(ctx.app, DATOS_DE_ALTA);
    assertErrorEstandar(res, 422, "VALIDATION_ERROR");
    assert.equal(ctx.repo.almacen.size, 1);
  });

  it("un administrador con sesión tampoco puede crear otros por HTTP", async () => {
    const { token } = await ctx.tokenService.sign(admin.id);
    for (const ruta of RUTAS_DE_REGISTRO) {
      const res = await ctx.app.request(ruta, {
        method: "POST",
        headers: { ...JSON_HEADERS, Authorization: conToken(token) },
        body: JSON.stringify(DATOS_DE_ALTA),
      });
      assert.ok([404, 405].includes(res.status), `${ruta} -> ${res.status}`);
    }
    assert.equal(ctx.repo.almacen.size, 1);
  });
});

/* ====================================================================== */

describe("Errores internos y registros (logs)", () => {
  it("un fallo inesperado de la base de datos al iniciar sesión es un 500 genérico, sin detalles", async () => {
    const { admin, password } = await crearAdminDePrueba({
      email: "ana@forja-prueba.test",
    });
    const { tokenService } = crearAuth();
    const authService = createAuthService({
      adminRepository: {
        findByEmailWithHash: async () => {
          throw new Error(
            "MongoNetworkError: conexión rechazada a cluster0.secreto.mongodb.net"
          );
        },
      },
      tokenService,
      log: crearRegistroEspia(),
      dummyHashCost: COSTE_RAPIDO,
    });
    const app = await startApp({ env: LIMITES_ALTOS, authService });
    const error = mock.method(console, "error", () => {});
    try {
      const res = await login(app, { email: admin.email, password });

      const cuerpo = assertErrorEstandar(res, 500, "INTERNAL_ERROR");
      assert.equal(cuerpo.message, "Error interno del servidor.");
      assert.ok(!/mongo|cluster0|secreto|conexión/i.test(res.text));
      assert.equal(cuerpo.stack, undefined);

      // Lo que se registra en el servidor tampoco lleva la contraseña ni el correo.
      const impreso = error.mock.calls.map((c) => c.arguments.join(" ")).join("\n");
      assert.ok(
        impreso.length > 0,
        "el error interno debe registrarse en el servidor"
      );
      assert.ok(!impreso.includes(password));
      assert.ok(!impreso.includes(admin.email));
    } finally {
      error.mock.restore();
      await app.close();
    }
  });

  it("en toda una sesión (login, /me, fallos, token inválido) nada sensible llega a la consola", async () => {
    const { admin, password } = await crearAdminDePrueba({
      email: "ana@forja-prueba.test",
    });
    const consola = ["log", "info", "warn", "error", "debug"].map((nivel) =>
      mock.method(console, nivel, () => {})
    );
    // NODE_ENV=development activa el registro de solicitudes, que en las pruebas va apagado.
    const ctx = await montar({ admins: [admin], env: { NODE_ENV: "development" } });
    try {
      const mala = passwordAleatoria();
      const { data } = (
        await login(ctx.app, { email: admin.email, password })
      ).json();
      await login(ctx.app, { email: admin.email, password: mala });
      await login(ctx.app, { email: "nadie@forja-prueba.test", password: mala });
      await yo(ctx.app, conToken(data.token));
      await ctx.app.request(
        `/api/auth/me?token=${encodeURIComponent(data.token)}&access_token=${data.token}`
      );
      await yo(ctx.app, conToken(`${data.token}x`));

      const impreso = consola
        .flatMap((e) => e.mock.calls.map((c) => c.arguments.join(" ")))
        .join("\n");
      assert.ok(
        impreso.includes("POST /api/auth/login"),
        "el registro de solicitudes debería estar activo"
      );
      for (const secreto of [
        data.token,
        password,
        mala,
        admin.passwordHash,
        admin.email,
        "eyJ",
      ]) {
        assert.ok(
          !impreso.includes(secreto),
          `la consola contiene un dato sensible (${secreto.slice(0, 6)}…)`
        );
      }
      // La URL se registra SIN su query string: ahí podría ir un token.
      assert.ok(!/\?token=|access_token/.test(impreso));
    } finally {
      for (const espia of consola) espia.mock.restore();
      await ctx.app.close();
    }
  });
});
