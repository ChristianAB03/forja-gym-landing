import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { calcularVencimiento, sumarDias } from "../src/utils/dateUtils.js";
import { esCodigoClienteValido } from "../src/utils/codigoCliente.js";
import { firmarToken } from "./auth.helpers.js";
import {
  HOY,
  crearCliente,
  montarPanel,
  registrarMensualidad,
  renovarMensualidad,
} from "./panel.helpers.js";

/*
 * El panel de administración por HTTP: la aplicación Express REAL (createApp),
 * con autenticación real (JWT con jose, bcryptjs) y repositorios EN MEMORIA que
 * cumplen el contrato de los reales (test/contract/). No se necesita MongoDB.
 * La persistencia real y la concurrencia real se prueban en test/mongo/.
 */

const FORMATO_ERROR = ["code", "message", "success"];
function errorEstandar(res, status, code) {
  assert.equal(res.status, status, res.text);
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
const campos = (cuerpo) => (cuerpo.details ?? []).map((d) => d.campo).sort();
const datos = (res) => {
  assert.equal(res.json().success, true, res.text);
  return res.json().data;
};

/* ====================================================================== */

describe("Panel: todo exige un administrador autenticado", () => {
  let ctx;
  before(async () => {
    ctx = await montarPanel();
  });
  after(() => ctx.cerrar());

  const RUTAS = [
    ["GET", "/api/admin/dashboard"],
    ["GET", "/api/admin/tarifas"],
    ["GET", "/api/admin/clientes"],
    ["POST", "/api/admin/clientes"],
    ["GET", "/api/admin/clientes/aaaaaaaaaaaaaaaaaaaaaaaa"],
    ["PATCH", "/api/admin/clientes/aaaaaaaaaaaaaaaaaaaaaaaa"],
    ["PATCH", "/api/admin/clientes/aaaaaaaaaaaaaaaaaaaaaaaa/estado"],
    ["GET", "/api/admin/clientes/aaaaaaaaaaaaaaaaaaaaaaaa/mensualidades"],
    ["GET", "/api/admin/mensualidades"],
    ["POST", "/api/admin/mensualidades"],
    ["POST", "/api/admin/mensualidades/previsualizar"],
    ["POST", "/api/admin/mensualidades/renovar"],
    ["GET", "/api/admin/mensualidades/aaaaaaaaaaaaaaaaaaaaaaaa"],
    ["GET", "/api/admin/lo-que-sea"], // incluso lo que no existe: no se revela qué hay
    ["DELETE", "/api/admin/clientes/aaaaaaaaaaaaaaaaaaaaaaaa"],
  ];

  it("sin sesión, TODAS las rutas responden 401 y no se toca ningún repositorio", async () => {
    const antes = ctx.repos.llamadas.length;
    for (const [metodo, ruta] of RUTAS) {
      const res = await ctx.anonimo(
        metodo,
        ruta,
        metodo === "GET" ? undefined : {}
      );
      const cuerpo = errorEstandar(res, 401, "AUTH_REQUIRED");
      assert.equal(
        res.headers["www-authenticate"],
        'Bearer realm="forja-gym-admin"'
      );
      assert.ok(
        !res.text.includes("aaaaaaaaaaaaaaaaaaaaaaaa"),
        `${metodo} ${ruta}`
      );
      assert.ok(cuerpo.message);
    }
    assert.equal(
      ctx.repos.llamadas.length,
      antes,
      "se consultó la base de datos sin sesión"
    );
  });

  it("un token manipulado, sin firma, ajeno o caducado se rechaza con 401", async () => {
    const malos = {
      "token inventado": "Bearer a.b.c",
      "sin firma (alg none)": `Bearer ${"eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0"}.${"e30"}.`,
      "esquema equivocado": `Basic ${ctx.token}`,
      basura: "Bearer ???",
      "firmado con otra clave": `Bearer ${await firmarToken({
        sub: ctx.admin.id,
        clave: new TextEncoder().encode("x".repeat(48)),
      })}`,
    };
    for (const [caso, cabecera] of Object.entries(malos)) {
      const res = await ctx.anonimo("GET", "/api/admin/clientes", undefined, {
        Authorization: cabecera,
      });
      assert.equal(res.status, 401, caso);
      assert.equal(res.json().success, false, caso);
    }

    const caducado = (
      await ctx.auth.tokenService.sign(ctx.admin.id, {
        now: new Date("2020-01-01T00:00:00Z"),
      })
    ).token;
    errorEstandar(
      await ctx.anonimo("GET", "/api/admin/clientes", undefined, {
        Authorization: `Bearer ${caducado}`,
      }),
      401,
      "TOKEN_EXPIRED"
    );
  });

  it("el token en la URL no vale: solo la cabecera Authorization", async () => {
    for (const parametro of ["token", "access_token", "jwt"]) {
      const res = await ctx.anonimo(
        "GET",
        `/api/admin/clientes?${parametro}=${ctx.token}`
      );
      assert.equal(res.status, 401, parametro);
    }
  });

  it("un administrador desactivado pierde el acceso en el acto, aunque su token siga vigente", async () => {
    const otro = await montarPanel();
    try {
      assert.equal((await otro.api.get("/api/admin/clientes")).status, 200);
      otro.auth.repo.almacen.get(otro.admin.id).activo = false;
      errorEstandar(
        await otro.api.get("/api/admin/clientes"),
        401,
        "INVALID_TOKEN"
      );
    } finally {
      await otro.cerrar();
    }
  });

  it("con sesión, lo que no existe es un 404 y cada ruta rechaza los métodos que no admite con 405 + Allow", async () => {
    errorEstandar(await ctx.api.get("/api/admin/lo-que-sea"), 404, "NOT_FOUND");

    const casos = [
      [
        "DELETE",
        "/api/admin/clientes/aaaaaaaaaaaaaaaaaaaaaaaa",
        "GET, HEAD, PATCH",
      ],
      ["PUT", "/api/admin/clientes/aaaaaaaaaaaaaaaaaaaaaaaa", "GET, HEAD, PATCH"],
      ["POST", "/api/admin/clientes/aaaaaaaaaaaaaaaaaaaaaaaa", "GET, HEAD, PATCH"],
      ["GET", "/api/admin/clientes/aaaaaaaaaaaaaaaaaaaaaaaa/estado", "PATCH"],
      ["DELETE", "/api/admin/mensualidades/aaaaaaaaaaaaaaaaaaaaaaaa", "GET, HEAD"],
      ["PATCH", "/api/admin/mensualidades/aaaaaaaaaaaaaaaaaaaaaaaa", "GET, HEAD"],
      ["PUT", "/api/admin/mensualidades/aaaaaaaaaaaaaaaaaaaaaaaa", "GET, HEAD"],
      ["GET", "/api/admin/mensualidades/renovar", "POST"],
      ["GET", "/api/admin/mensualidades/previsualizar", "POST"],
      ["POST", "/api/admin/dashboard", "GET, HEAD"],
      ["DELETE", "/api/admin/clientes", "GET, HEAD, POST"],
    ];
    for (const [metodo, ruta, allow] of casos) {
      const res = await ctx.api[metodo.toLowerCase()](
        ruta,
        metodo === "GET" || metodo === "DELETE" ? undefined : {}
      );
      errorEstandar(res, 405, "METHOD_NOT_ALLOWED");
      assert.equal(res.headers.allow, allow, `${metodo} ${ruta}`);
    }
  });

  it("nunca hay borrado: ninguna ruta del panel acepta DELETE", async () => {
    for (const [, ruta] of RUTAS) {
      const res = await ctx.api.delete(ruta);
      assert.ok([404, 405].includes(res.status), `${ruta} -> ${res.status}`);
    }
    assert.equal(ctx.repos.almacen.clientes.size, 0);
  });

  it("las respuestas no se guardan en cachés (datos personales)", async () => {
    const res = await ctx.api.get("/api/admin/clientes");
    assert.match(res.headers["cache-control"], /no-store/);
  });

  it("con la base de datos caída, el panel responde 503", async () => {
    const caida = await montarPanel({ dbState: "disconnected" });
    try {
      errorEstandar(
        await caida.api.get("/api/admin/dashboard"),
        503,
        "DATABASE_UNAVAILABLE"
      );
    } finally {
      await caida.cerrar();
    }
  });

  it("el preflight de CORS permite PATCH y la cabecera Authorization solo desde el origen del frontend", async () => {
    const ok = await ctx.anonimo(
      "OPTIONS",
      "/api/admin/clientes/aaaaaaaaaaaaaaaaaaaaaaaa/estado",
      undefined,
      {
        Origin: "http://localhost:5173",
        "Access-Control-Request-Method": "PATCH",
        "Access-Control-Request-Headers": "authorization,content-type",
      }
    );
    assert.equal(ok.status, 204);
    assert.match(ok.headers["access-control-allow-methods"], /PATCH/);
    assert.match(ok.headers["access-control-allow-headers"], /Authorization/i);
    assert.equal(
      ok.headers["access-control-allow-origin"],
      "http://localhost:5173"
    );

    const ajeno = await ctx.anonimo("OPTIONS", "/api/admin/clientes", undefined, {
      Origin: "https://sitio-malicioso.example",
      "Access-Control-Request-Method": "GET",
    });
    assert.equal(ajeno.status, 403);
    assert.equal(ajeno.headers["access-control-allow-origin"], undefined);
  });
});

/* ====================================================================== */

describe("GET /api/admin/tarifas", () => {
  let ctx;
  before(async () => {
    ctx = await montarPanel();
  });
  after(() => ctx.cerrar());

  it("devuelve exactamente las tres modalidades, con el semestral a $350.000", async () => {
    const { tarifas } = datos(await ctx.api.get("/api/admin/tarifas"));
    assert.deepEqual(tarifas, [
      { modalidad: "mensual", nombre: "Mensual", duracionMeses: 1, valor: 70000 },
      {
        modalidad: "semestral",
        nombre: "Semestral",
        duracionMeses: 6,
        valor: 350000,
      },
      { modalidad: "anual", nombre: "Anual", duracionMeses: 12, valor: 700000 },
    ]);
  });
});

/* ====================================================================== */

describe("Clientes: alta", () => {
  let ctx;
  before(async () => {
    ctx = await montarPanel();
  });
  after(() => ctx.cerrar());
  beforeEach(() => ctx.repos.almacen.clientes.clear());

  it("crea un cliente con el código generado por el sistema y lo devuelve", async () => {
    const res = await ctx.api.post("/api/admin/clientes", {
      nombre: "  María   Pérez ",
      documento: "1.012.345.678",
      telefono: "300 123 4567",
      email: "Maria@Correo.com",
    });

    assert.equal(res.status, 201);
    const { cliente } = datos(res);
    assert.deepEqual(Object.keys(cliente).sort(), [
      "activo",
      "codigoCliente",
      "createdAt",
      "documento",
      "email",
      "id",
      "nombre",
      "telefono",
      "ultimaMensualidad",
      "updatedAt",
    ]);
    assert.equal(cliente.nombre, "María Pérez");
    assert.equal(cliente.documento, "1012345678");
    assert.equal(cliente.telefono, "3001234567");
    assert.equal(cliente.email, "maria@correo.com");
    assert.equal(cliente.activo, true);
    assert.equal(cliente.ultimaMensualidad, null);
    assert.ok(esCodigoClienteValido(cliente.codigoCliente), cliente.codigoCliente);
    assert.match(cliente.id, /^[0-9a-f]{24}$/);
  });

  it("cada cliente recibe un código distinto", async () => {
    const codigos = new Set();
    for (let i = 0; i < 25; i++) {
      const { cliente } = datos(
        await ctx.api.post("/api/admin/clientes", {
          nombre: "Ana Prueba",
          documento: `D${String(i).padStart(6, "0")}`,
        })
      );
      codigos.add(cliente.codigoCliente);
    }
    assert.equal(codigos.size, 25);
  });

  it("el código NO se puede enviar: lo genera el sistema", async () => {
    const res = await ctx.api.post("/api/admin/clientes", {
      nombre: "Ana Prueba",
      documento: "1012345678",
      codigoCliente: "FGAAAAAAAAAA",
    });
    const cuerpo = errorEstandar(res, 422, "VALIDATION_ERROR");
    assert.deepEqual(campos(cuerpo), ["codigoCliente"]);
    assert.match(cuerpo.details[0].mensaje, /lo genera el sistema/);
    assert.equal(ctx.repos.almacen.clientes.size, 0);
  });

  it("un cliente nuevo siempre empieza activo: `activo` no se acepta al crear", async () => {
    const res = await ctx.api.post("/api/admin/clientes", {
      nombre: "Ana Prueba",
      documento: "1012345678",
      activo: false,
    });
    assert.deepEqual(campos(errorEstandar(res, 422, "VALIDATION_ERROR")), [
      "activo",
    ]);
  });

  it("nombre y documento son obligatorios, y se informan todos los problemas a la vez", async () => {
    const cuerpo = errorEstandar(
      await ctx.api.post("/api/admin/clientes", {}),
      422,
      "VALIDATION_ERROR"
    );
    assert.deepEqual(campos(cuerpo), ["documento", "nombre"]);
  });

  it("rechaza tipos y formatos inválidos, sin guardar nada", async () => {
    const casos = [
      [{ nombre: "Ana 99", documento: "1012345678" }, ["nombre"]],
      [{ nombre: "A", documento: "1012345678" }, ["nombre"]],
      [
        { nombre: "<script>alert(1)</script>", documento: "1012345678" },
        ["nombre"],
      ],
      [{ nombre: "Ana Prueba", documento: 1012345678 }, ["documento"]], // número: perdería ceros
      [{ nombre: "Ana Prueba", documento: "12" }, ["documento"]],
      [
        { nombre: "Ana Prueba", documento: "1012345678", telefono: "123" },
        ["telefono"],
      ],
      [
        { nombre: "Ana Prueba", documento: "1012345678", email: "no-es-correo" },
        ["email"],
      ],
      [{ nombre: "Ana Prueba", documento: "1012345678", rol: "admin" }, ["rol"]],
      [
        { nombre: "Ana Prueba", documento: "1012345678", _id: "a".repeat(24) },
        ["_id"],
      ],
      [
        { nombre: "Ana Prueba", documento: "1012345678", nombreBusqueda: "x" },
        ["nombreBusqueda"],
      ],
      [{ nombre: { $ne: null }, documento: "1012345678" }, ["nombre"]],
      [{ nombre: "Ana Prueba", documento: { $gt: "" } }, ["documento"]],
    ];
    for (const [cuerpo, esperados] of casos) {
      const res = await ctx.api.post("/api/admin/clientes", cuerpo);
      assert.deepEqual(
        campos(errorEstandar(res, 422, "VALIDATION_ERROR")),
        esperados,
        JSON.stringify(cuerpo)
      );
    }
    assert.equal(ctx.repos.almacen.clientes.size, 0);
  });

  it("el cuerpo debe ser un objeto JSON válido", async () => {
    // Un arreglo es JSON válido pero no es un objeto: lo rechaza el validador.
    errorEstandar(
      await ctx.api.post("/api/admin/clientes", "[]"),
      422,
      "VALIDATION_ERROR"
    );
    // El analizador de Express (modo estricto) solo admite objetos y arreglos.
    for (const cuerpo of ["null", '"texto"', "7", "{no es json"]) {
      errorEstandar(
        await ctx.api.post("/api/admin/clientes", cuerpo),
        400,
        "INVALID_JSON"
      );
    }
    assert.equal(ctx.repos.almacen.clientes.size, 0);
  });

  it("un cuerpo enorme se rechaza con 413 antes de procesarse", async () => {
    const grande = {
      nombre: "Ana Prueba",
      documento: "1012345678",
      relleno: "x".repeat(20_000),
    };
    errorEstandar(
      await ctx.api.post("/api/admin/clientes", grande),
      413,
      "PAYLOAD_TOO_LARGE"
    );
  });

  it("el documento es único: otro cliente con el mismo documento (escrito distinto) da 409 sin repetir el documento", async () => {
    await crearCliente(ctx, { documento: "1.012.345.678" });
    const res = await ctx.api.post("/api/admin/clientes", {
      nombre: "Otra Persona",
      documento: "1012345678",
    });
    const cuerpo = errorEstandar(res, 409, "DUPLICATE_KEY");
    assert.match(cuerpo.message, /Ya existe un cliente con ese documento/);
    assert.ok(
      !res.text.includes("1012345678"),
      "el documento no debe aparecer en el error"
    );
    assert.equal(ctx.repos.almacen.clientes.size, 1);
  });
});

/* ====================================================================== */

describe("Clientes: consulta, edición y baja", () => {
  let ctx;
  before(async () => {
    ctx = await montarPanel();
  });
  after(() => ctx.cerrar());
  beforeEach(() => {
    ctx.repos.almacen.clientes.clear();
    ctx.repos.almacen.mensualidades.clear();
    ctx.fijarHoy(HOY);
  });

  it("consulta un cliente por id, con su última mensualidad", async () => {
    const c = await crearCliente(ctx);
    await registrarMensualidad(ctx, c.id, "semestral");

    const { cliente } = datos(await ctx.api.get(`/api/admin/clientes/${c.id}`));
    assert.equal(cliente.id, c.id);
    assert.equal(cliente.documento, "1012345678");
    assert.equal(cliente.ultimaMensualidad.modalidad, "semestral");
    assert.equal(cliente.ultimaMensualidad.estado, "vigente");
    assert.equal(cliente.ultimaMensualidad.esUltima, true);
  });

  it("un id mal formado es 400 y no llega a la base de datos; uno inexistente es 404", async () => {
    const antes = ctx.repos.llamadas.length;
    for (const malo of [
      "abc",
      "g".repeat(24),
      "1".repeat(25),
      "%7B%22%24ne%22%3Anull%7D",
      "%2E%2E%2Fetc%2Fpasswd",
    ]) {
      errorEstandar(
        await ctx.api.get(`/api/admin/clientes/${malo}`),
        400,
        "INVALID_ID"
      );
      errorEstandar(
        await ctx.api.patch(`/api/admin/clientes/${malo}`, {
          nombre: "Ana Prueba",
        }),
        400,
        "INVALID_ID"
      );
      errorEstandar(
        await ctx.api.patch(`/api/admin/clientes/${malo}/estado`, {
          activo: false,
        }),
        400,
        "INVALID_ID"
      );
      errorEstandar(
        await ctx.api.get(`/api/admin/clientes/${malo}/mensualidades`),
        400,
        "INVALID_ID"
      );
    }
    assert.equal(ctx.repos.llamadas.length, antes);

    errorEstandar(
      await ctx.api.get("/api/admin/clientes/aaaaaaaaaaaaaaaaaaaaaaaa"),
      404,
      "CLIENT_NOT_FOUND"
    );
    errorEstandar(
      await ctx.api.patch("/api/admin/clientes/aaaaaaaaaaaaaaaaaaaaaaaa", {
        nombre: "Ana Prueba",
      }),
      404,
      "CLIENT_NOT_FOUND"
    );
    errorEstandar(
      await ctx.api.patch("/api/admin/clientes/aaaaaaaaaaaaaaaaaaaaaaaa/estado", {
        activo: false,
      }),
      404,
      "CLIENT_NOT_FOUND"
    );
  });

  it("edita nombre, documento, teléfono y correo; el código y el historial no cambian", async () => {
    const c = await crearCliente(ctx, { telefono: "3001234567" });
    await registrarMensualidad(ctx, c.id);

    const res = await ctx.api.patch(`/api/admin/clientes/${c.id}`, {
      nombre: "Ángela Muñoz",
      documento: "52.001.234",
      telefono: null,
      email: "ANGELA@correo.com",
    });
    const { cliente } = datos(res);
    assert.equal(cliente.nombre, "Ángela Muñoz");
    assert.equal(cliente.documento, "52001234");
    assert.equal(cliente.telefono, null);
    assert.equal(cliente.email, "angela@correo.com");
    assert.equal(cliente.codigoCliente, c.codigoCliente);
    assert.equal(cliente.ultimaMensualidad.modalidad, "mensual");
  });

  it("no se puede editar el código, ni el estado por esta vía, ni mandar una edición vacía", async () => {
    const c = await crearCliente(ctx);
    const rutas = `/api/admin/clientes/${c.id}`;

    const codigo = errorEstandar(
      await ctx.api.patch(rutas, { codigoCliente: "FGBBBBBBBBBB" }),
      422,
      "VALIDATION_ERROR"
    );
    assert.deepEqual(campos(codigo), ["codigoCliente"]);

    const estado = errorEstandar(
      await ctx.api.patch(rutas, { activo: false }),
      422,
      "VALIDATION_ERROR"
    );
    assert.deepEqual(campos(estado), ["activo"]);
    assert.match(estado.details[0].mensaje, /activar o desactivar/);

    const vacio = errorEstandar(
      await ctx.api.patch(rutas, {}),
      422,
      "VALIDATION_ERROR"
    );
    assert.deepEqual(campos(vacio), ["cuerpo"]);

    const intacto = (await ctx.api.get(rutas)).json().data.cliente;
    assert.equal(intacto.codigoCliente, c.codigoCliente);
    assert.equal(intacto.activo, true);
  });

  it("cambiar el documento a uno que ya tiene otro cliente es un 409 y no cambia nada", async () => {
    const a = await crearCliente(ctx, {
      nombre: "Ana Uno",
      documento: "1012345678",
    });
    const b = await crearCliente(ctx, {
      nombre: "Beto Dos",
      documento: "52001234",
    });

    const res = await ctx.api.patch(`/api/admin/clientes/${b.id}`, {
      documento: a.documento,
    });
    errorEstandar(res, 409, "DUPLICATE_KEY");
    assert.ok(!res.text.includes("1012345678"));
    assert.equal(
      (await ctx.api.get(`/api/admin/clientes/${b.id}`)).json().data.cliente
        .documento,
      "52001234"
    );
  });

  it("desactiva y reactiva sin borrar nada: el historial se conserva", async () => {
    const c = await crearCliente(ctx);
    await registrarMensualidad(ctx, c.id, "anual");
    const url = `/api/admin/clientes/${c.id}/estado`;

    const baja = await ctx.api.patch(url, { activo: false });
    assert.equal(datos(baja).cliente.activo, false);
    assert.equal(baja.json().message, "Cliente desactivado.");
    assert.equal(datos(baja).cliente.ultimaMensualidad.modalidad, "anual");

    // Repetirlo no falla ni cambia nada (idempotente).
    assert.equal(
      datos(await ctx.api.patch(url, { activo: false })).cliente.activo,
      false
    );

    const historial = datos(
      await ctx.api.get(`/api/admin/clientes/${c.id}/mensualidades`)
    );
    assert.equal(historial.items.length, 1);
    assert.equal(historial.cliente.activo, false);

    const alta = await ctx.api.patch(url, { activo: true });
    assert.equal(datos(alta).cliente.activo, true);
    assert.equal(alta.json().message, "Cliente activado.");
  });

  it("el estado solo admite `activo` booleano y nada más", async () => {
    const c = await crearCliente(ctx);
    const url = `/api/admin/clientes/${c.id}/estado`;
    for (const cuerpo of [
      {},
      { activo: "false" },
      { activo: 0 },
      { activo: null },
      { activo: false, nombre: "Otro" },
      [],
    ]) {
      errorEstandar(await ctx.api.patch(url, cuerpo), 422, "VALIDATION_ERROR");
    }
    assert.equal(
      (await ctx.api.get(`/api/admin/clientes/${c.id}`)).json().data.cliente.activo,
      true
    );
  });

  it("el historial va de la mensualidad más reciente a la más antigua y marca la última y la que está en curso", async () => {
    const c = await crearCliente(ctx);
    await registrarMensualidad(ctx, c.id, "mensual"); // 10 mar → 9 abr
    await renovarMensualidad(ctx, c.id, "semestral"); // 10 abr → 9 oct (renovación anticipada)

    const { items } = datos(
      await ctx.api.get(`/api/admin/clientes/${c.id}/mensualidades`)
    );
    assert.deepEqual(
      items.map((m) => [
        m.fechaInicio,
        m.fechaVencimiento,
        m.modalidad,
        m.esUltima,
        m.enCurso,
      ]),
      [
        ["2027-04-10", "2027-10-09", "semestral", true, false],
        ["2027-03-10", "2027-04-09", "mensual", false, true],
      ]
    );
  });
});

/* ====================================================================== */

describe("Clientes: listado, búsqueda, filtros y paginación", () => {
  let ctx;
  before(async () => {
    ctx = await montarPanel();
    for (const [nombre, documento] of [
      ["José Pérez", "1012345678"],
      ["Ana Muñoz", "52001234"],
      ["Álvaro Gómez", "AB123456"],
      ["Zoe Ramírez", "1012999000"],
    ]) {
      await crearCliente(ctx, { nombre, documento });
    }
  });
  after(() => ctx.cerrar());

  const listar = async (query = "") =>
    datos(await ctx.api.get(`/api/admin/clientes${query}`));
  const nombres = (d) => d.items.map((c) => c.nombre);

  it("devuelve la página con su paginación (el total sale de la base de datos, no de lo cargado)", async () => {
    const d = await listar("?limite=3&pagina=1");
    assert.equal(d.items.length, 3);
    assert.deepEqual(d.paginacion, {
      pagina: 1,
      limite: 3,
      total: 4,
      totalPaginas: 2,
    });

    const p2 = await listar("?limite=3&pagina=2");
    assert.equal(p2.items.length, 1);
    assert.deepEqual(p2.paginacion, {
      pagina: 2,
      limite: 3,
      total: 4,
      totalPaginas: 2,
    });
    assert.deepEqual(await listar("?pagina=9").then((x) => x.items), []);
  });

  it("por defecto: 20 por página, orden alfabético sin tildes", async () => {
    const d = await listar();
    assert.equal(d.paginacion.limite, 20);
    assert.deepEqual(nombres(d), [
      "Álvaro Gómez",
      "Ana Muñoz",
      "José Pérez",
      "Zoe Ramírez",
    ]);
  });

  it("busca por nombre (sin tildes ni mayúsculas), por documento y por código", async () => {
    assert.deepEqual(nombres(await listar("?q=jose")), ["José Pérez"]);
    assert.deepEqual(nombres(await listar("?q=MUNOZ%20ana")), ["Ana Muñoz"]);
    assert.deepEqual(nombres(await listar("?q=1012")), [
      "José Pérez",
      "Zoe Ramírez",
    ]);
    assert.deepEqual(nombres(await listar("?q=ab-123")), ["Álvaro Gómez"]);

    const codigo = (await listar("?q=zoe")).items[0].codigoCliente;
    assert.deepEqual(nombres(await listar(`?q=${codigo.toLowerCase()}`)), [
      "Zoe Ramírez",
    ]);
    assert.equal((await listar("?q=nadie")).paginacion.total, 0);
  });

  it("filtra por activo/inactivo y ordena", async () => {
    const id = (await listar("?q=zoe")).items[0].id;
    await ctx.api.patch(`/api/admin/clientes/${id}/estado`, { activo: false });

    assert.deepEqual(nombres(await listar("?activo=false")), ["Zoe Ramírez"]);
    assert.equal((await listar("?activo=true")).paginacion.total, 3);
    assert.deepEqual(nombres(await listar("?orden=nombre_desc"))[0], "Zoe Ramírez");

    await ctx.api.patch(`/api/admin/clientes/${id}/estado`, { activo: true });
  });

  it("rechaza parámetros que no están en la lista blanca, repetidos o fuera de rango", async () => {
    const malas = [
      "?pagina=0",
      "?pagina=-1",
      "?pagina=1.5",
      "?pagina=abc",
      "?pagina=999999999999",
      "?limite=0",
      "?limite=51",
      "?limite=1000",
      "?orden=documento_asc",
      "?orden=__proto__",
      "?activo=si",
      "?activo=TRUE",
      "?q=" + "a".repeat(61),
      "?q=a&q=b", // repetido
      "?documento=1012345678", // parámetro desconocido
      "?sort=nombre",
      "?activo[$ne]=true", // intento de operador de MongoDB
      "?q[$regex]=.*",
      "?__proto__[activo]=false",
      "?constructor=x",
    ];
    for (const query of malas) {
      const res = await ctx.api.get(`/api/admin/clientes${query}`);
      errorEstandar(res, 422, "VALIDATION_ERROR");
    }
  });

  it("la búsqueda con caracteres de expresión regular o de operadores no rompe ni filtra de más", async () => {
    for (const q of [
      ".*",
      "(a|b)+",
      "[a-z",
      "%5C",
      "%7B%24ne%3Anull%7D",
      "'%3B%20drop",
    ]) {
      const res = await ctx.api.get(`/api/admin/clientes?q=${q}`);
      assert.equal(res.status, 200, q);
    }
    assert.equal((await listar("?q=%7B%24ne%3Anull%7D")).paginacion.total, 0);
  });
});

/* ====================================================================== */

describe("Mensualidades: registrar con las tres modalidades", () => {
  let ctx, cliente;
  before(async () => {
    ctx = await montarPanel();
  });
  after(() => ctx.cerrar());
  beforeEach(async () => {
    ctx.repos.almacen.clientes.clear();
    ctx.repos.almacen.mensualidades.clear();
    ctx.fijarHoy(HOY);
    cliente = await crearCliente(ctx);
  });

  it("MENSUAL: 1 mes calendario y $70.000, con el estado calculado", async () => {
    const d = await registrarMensualidad(ctx, cliente.id, "mensual");
    assert.equal(d.tipo, "registro");
    assert.equal(d.situacionPrevia, "sin_mensualidades");
    assert.deepEqual(d.cliente, {
      id: cliente.id,
      nombre: "Ana Pérez",
      codigoCliente: cliente.codigoCliente,
      activo: true,
    });
    const m = d.mensualidad;
    assert.deepEqual(
      [
        m.modalidad,
        m.modalidadNombre,
        m.duracionMeses,
        m.fechaInicio,
        m.fechaVencimiento,
        m.valor,
        m.valorRenovacion,
      ],
      ["mensual", "Mensual", 1, "2027-03-10", "2027-04-09", 70000, 70000]
    );
    assert.deepEqual(
      [m.estado, m.diasRestantes, m.esUltima, m.enCurso],
      ["vigente", 30, true, true]
    );
    assert.ok(!("secuencia" in m), "el número de orden es interno");
  });

  it("SEMESTRAL: 6 meses calendario y $350.000 (no $420.000)", async () => {
    const m = (await registrarMensualidad(ctx, cliente.id, "semestral"))
      .mensualidad;
    assert.deepEqual(
      [
        m.duracionMeses,
        m.fechaInicio,
        m.fechaVencimiento,
        m.valor,
        m.valorRenovacion,
      ],
      [6, "2027-03-10", "2027-09-09", 350000, 350000]
    );
    assert.notEqual(m.valor, 420000);
  });

  it("ANUAL: 12 meses calendario y $700.000", async () => {
    const m = (await registrarMensualidad(ctx, cliente.id, "anual")).mensualidad;
    assert.deepEqual(
      [
        m.duracionMeses,
        m.fechaInicio,
        m.fechaVencimiento,
        m.valor,
        m.valorRenovacion,
      ],
      [12, "2027-03-10", "2028-03-09", 700000, 700000]
    );
  });

  it("fin de mes: el 31 de enero + 1 mes vence el 28 de febrero (no el 3 de marzo); en bisiesto, el 29", async () => {
    ctx.fijarHoy("2027-01-31");
    const a = (await registrarMensualidad(ctx, cliente.id, "mensual")).mensualidad;
    assert.deepEqual(
      [a.fechaInicio, a.fechaVencimiento],
      ["2027-01-31", "2027-02-28"]
    );

    ctx.repos.almacen.mensualidades.clear();
    ctx.fijarHoy("2028-01-31");
    const b = (await registrarMensualidad(ctx, cliente.id, "mensual")).mensualidad;
    assert.deepEqual(
      [b.fechaInicio, b.fechaVencimiento],
      ["2028-01-31", "2028-02-29"]
    );
  });

  it("usa el día de Bogotá, no el de UTC: a las 21:00 del 31 de enero en Bogotá (ya 1 de febrero en UTC) hoy sigue siendo 31", async () => {
    ctx.fijarHoy("2027-02-01", "02:00:00"); // 21:00 del 31 de enero en Bogotá
    const m = (await registrarMensualidad(ctx, cliente.id, "mensual")).mensualidad;
    assert.equal(m.fechaInicio, "2027-01-31");
  });

  it("la tarifa SIEMPRE la pone el backend: el formulario no puede enviar valor, vencimiento ni duración", async () => {
    const manipulados = [
      { valor: 1 },
      { valor: 0 },
      { valor: 350000 },
      { valorRenovacion: 1 },
      { fechaVencimiento: "2027-03-11" },
      { duracionMeses: 99 },
      { secuencia: 1 },
      { estado: "vigente" },
      { diasRestantes: 400 },
    ];
    for (const extra of manipulados) {
      const res = await ctx.api.post("/api/admin/mensualidades", {
        clienteId: cliente.id,
        modalidad: "mensual",
        ...extra,
      });
      const cuerpo = errorEstandar(res, 422, "VALIDATION_ERROR");
      assert.deepEqual(campos(cuerpo), Object.keys(extra), JSON.stringify(extra));
    }
    assert.equal(ctx.repos.almacen.mensualidades.size, 0, "no se guardó nada");
  });

  it("solo existen tres modalidades: una cuarta, una gratuita o mal escrita se rechaza", async () => {
    for (const modalidad of [
      "trimestral",
      "gratis",
      "cortesia",
      "prueba",
      "Anual",
      "ANUAL",
      " anual",
      "",
      "mensual,anual",
      null,
      1,
      ["anual"],
      { $ne: null },
    ]) {
      const res = await ctx.api.post("/api/admin/mensualidades", {
        clienteId: cliente.id,
        modalidad,
      });
      assert.deepEqual(
        campos(errorEstandar(res, 422, "VALIDATION_ERROR")),
        ["modalidad"],
        JSON.stringify(modalidad)
      );
    }
    const sin = await ctx.api.post("/api/admin/mensualidades", {
      clienteId: cliente.id,
    });
    assert.deepEqual(campos(errorEstandar(sin, 422, "VALIDATION_ERROR")), [
      "modalidad",
    ]);
    assert.equal(ctx.repos.almacen.mensualidades.size, 0);
  });

  it("el cliente debe ser un id válido y existir", async () => {
    for (const clienteId of ["abc", 12, null, { $ne: null }, ["a".repeat(24)]]) {
      const res = await ctx.api.post("/api/admin/mensualidades", {
        clienteId,
        modalidad: "mensual",
      });
      assert.deepEqual(
        campos(errorEstandar(res, 422, "VALIDATION_ERROR")),
        ["clienteId"],
        JSON.stringify(clienteId)
      );
    }
    errorEstandar(
      await ctx.api.post("/api/admin/mensualidades", {
        clienteId: "a".repeat(24),
        modalidad: "mensual",
      }),
      404,
      "CLIENT_NOT_FOUND"
    );
  });

  it("un cliente inactivo no recibe mensualidades hasta reactivarlo (registrar, renovar y vista previa)", async () => {
    await registrarMensualidad(ctx, cliente.id);
    await ctx.api.patch(`/api/admin/clientes/${cliente.id}/estado`, {
      activo: false,
    });
    const antes = ctx.repos.almacen.mensualidades.size;

    for (const [ruta, extra] of [
      ["/api/admin/mensualidades", {}],
      ["/api/admin/mensualidades/renovar", {}],
      ["/api/admin/mensualidades/previsualizar", {}],
      ["/api/admin/mensualidades/previsualizar", { tipo: "renovacion" }],
    ]) {
      const res = await ctx.api.post(ruta, {
        clienteId: cliente.id,
        modalidad: "mensual",
        ...extra,
      });
      errorEstandar(res, 409, "CLIENT_INACTIVE");
    }
    assert.equal(ctx.repos.almacen.mensualidades.size, antes);

    await ctx.api.patch(`/api/admin/clientes/${cliente.id}/estado`, {
      activo: true,
    });
    const res = await ctx.api.post("/api/admin/mensualidades/renovar", {
      clienteId: cliente.id,
      modalidad: "mensual",
    });
    assert.equal(res.status, 201);
  });

  it("registrar con una fecha de inicio indicada: la respeta, y un hueco antes de ella es válido", async () => {
    await registrarMensualidad(ctx, cliente.id); // 10 mar → 9 abr
    const m = (
      await registrarMensualidad(ctx, cliente.id, "mensual", {
        fechaInicio: "2027-05-15",
      })
    ).mensualidad;
    assert.deepEqual(
      [m.fechaInicio, m.fechaVencimiento],
      ["2027-05-15", "2027-06-14"]
    );
    assert.equal(m.enCurso, false);
  });

  it("no se registra una mensualidad que ya nace vencida, ni una que empieza dentro de más de un año", async () => {
    let cuerpo = errorEstandar(
      await ctx.api.post("/api/admin/mensualidades", {
        clienteId: cliente.id,
        modalidad: "mensual",
        fechaInicio: "2027-01-01",
      }),
      422,
      "VALIDATION_ERROR"
    );
    assert.deepEqual(campos(cuerpo), ["fechaInicio"]);
    assert.match(cuerpo.details[0].mensaje, /ya habría vencido/);

    cuerpo = errorEstandar(
      await ctx.api.post("/api/admin/mensualidades", {
        clienteId: cliente.id,
        modalidad: "anual",
        fechaInicio: "2028-06-01",
      }),
      422,
      "VALIDATION_ERROR"
    );
    assert.match(cuerpo.details[0].mensaje, /más de 366 días/);

    // Con el año tecleado mal (2007 en lugar de 2027) tampoco entra.
    errorEstandar(
      await ctx.api.post("/api/admin/mensualidades", {
        clienteId: cliente.id,
        modalidad: "anual",
        fechaInicio: "2007-03-10",
      }),
      422,
      "VALIDATION_ERROR"
    );
    assert.equal(ctx.repos.almacen.mensualidades.size, 0);
  });

  it("los límites son exactos: vence hoy = se acepta; venció ayer = se rechaza; 366 días de anticipación = se acepta; 367 = se rechaza", async () => {
    const intentar = (fechaInicio, modalidad = "mensual") =>
      ctx.api.post("/api/admin/mensualidades", {
        clienteId: cliente.id,
        modalidad,
        fechaInicio,
      });

    // Hoy es 2027-03-10. Un mensual que empezó el 2027-02-10 vence el 2027-03-09: ayer.
    errorEstandar(await intentar("2027-02-10"), 422, "VALIDATION_ERROR");
    // El que empezó el 2027-02-11 vence el 2027-03-10: HOY, y todavía vale (el día del vencimiento cuenta).
    const venceHoy = await intentar("2027-02-11");
    assert.equal(venceHoy.status, 201, venceHoy.text);
    assert.equal(datos(venceHoy).mensualidad.fechaVencimiento, "2027-03-10");
    assert.equal(datos(venceHoy).mensualidad.diasRestantes, 0);

    // Anticipación: el máximo son 366 días desde hoy (como 2027-2028 incluye el 29 de
    // febrero, eso es el 2028-03-10); un día más ya no.
    const otro = await crearCliente(ctx, {
      nombre: "Beto Gómez",
      documento: "52001234",
    });
    const alLimite = await ctx.api.post("/api/admin/mensualidades", {
      clienteId: otro.id,
      modalidad: "mensual",
      fechaInicio: sumarDias(HOY, 366),
    });
    assert.equal(alLimite.status, 201, alLimite.text);
    assert.equal(sumarDias(HOY, 366), "2028-03-10");
    const pasado = await ctx.api.post("/api/admin/mensualidades", {
      clienteId: (
        await crearCliente(ctx, { nombre: "Caro Díaz", documento: "52001235" })
      ).id,
      modalidad: "mensual",
      fechaInicio: sumarDias(HOY, 367),
    });
    errorEstandar(pasado, 422, "VALIDATION_ERROR");
  });

  it("un anual que empezó hace meses (alta de un socio que ya existía) sí se puede registrar mientras siga vigente", async () => {
    const m = (
      await registrarMensualidad(ctx, cliente.id, "anual", {
        fechaInicio: "2026-10-01",
      })
    ).mensualidad;
    assert.deepEqual(
      [m.fechaInicio, m.fechaVencimiento, m.estado],
      ["2026-10-01", "2027-09-30", "vigente"]
    );
  });

  it("fechas de inicio inválidas se rechazan", async () => {
    for (const fechaInicio of [
      "2027-02-30",
      "10/03/2027",
      "2027-3-1",
      20270310,
      null,
      "",
      "2027-03-10T00:00:00Z",
    ]) {
      const res = await ctx.api.post("/api/admin/mensualidades", {
        clienteId: cliente.id,
        modalidad: "mensual",
        fechaInicio,
      });
      assert.deepEqual(
        campos(errorEstandar(res, 422, "VALIDATION_ERROR")),
        ["fechaInicio"],
        JSON.stringify(fechaInicio)
      );
    }
  });
});

/* ====================================================================== */

describe("Mensualidades: renovar (período, historial y reglas)", () => {
  let ctx, c;
  before(async () => {
    ctx = await montarPanel();
  });
  after(() => ctx.cerrar());
  beforeEach(async () => {
    ctx.repos.almacen.clientes.clear();
    ctx.repos.almacen.mensualidades.clear();
    ctx.fijarHoy(HOY);
    c = await crearCliente(ctx);
  });
  const historialDe = async () =>
    datos(await ctx.api.get(`/api/admin/clientes/${c.id}/mensualidades`)).items;

  it("con la mensualidad VIGENTE, la nueva empieza el día siguiente a su vencimiento y la anterior no se toca", async () => {
    await registrarMensualidad(ctx, c.id, "mensual"); // 10 mar → 9 abr
    const antes = await historialDe();

    const r = await renovarMensualidad(ctx, c.id, "semestral");
    assert.equal(r.tipo, "renovacion");
    assert.equal(r.situacionPrevia, "vigente");
    assert.deepEqual(
      [
        r.mensualidad.fechaInicio,
        r.mensualidad.fechaVencimiento,
        r.mensualidad.valor,
      ],
      ["2027-04-10", "2027-10-09", 350000]
    );

    const despues = await historialDe();
    assert.equal(despues.length, 2);
    const original = despues.find((m) => m.fechaInicio === "2027-03-10");
    assert.deepEqual(
      [original.fechaVencimiento, original.valor, original.modalidad, original.id],
      [antes[0].fechaVencimiento, antes[0].valor, antes[0].modalidad, antes[0].id],
      "la mensualidad anterior quedó intacta"
    );
    assert.equal(original.esUltima, false);
  });

  it("con la mensualidad POR VENCER, la nueva empieza el día siguiente a su vencimiento", async () => {
    await registrarMensualidad(ctx, c.id, "mensual"); // vence 9 abr
    ctx.fijarHoy("2027-04-06"); // quedan 3 días
    const r = await renovarMensualidad(ctx, c.id, "mensual");
    assert.equal(r.situacionPrevia, "por_vencer");
    assert.deepEqual(
      [r.mensualidad.fechaInicio, r.mensualidad.fechaVencimiento],
      ["2027-04-10", "2027-05-09"]
    );
  });

  it("el mismo día del vencimiento todavía vale: renovar ese día empieza al día siguiente", async () => {
    await registrarMensualidad(ctx, c.id, "mensual");
    ctx.fijarHoy("2027-04-09");
    const r = await renovarMensualidad(ctx, c.id, "mensual");
    assert.equal(r.situacionPrevia, "por_vencer");
    assert.equal(r.mensualidad.fechaInicio, "2027-04-10");
  });

  it("con la mensualidad VENCIDA, la nueva empieza HOY (la fecha de renovación)", async () => {
    await registrarMensualidad(ctx, c.id, "mensual"); // venció el 9 abr
    ctx.fijarHoy("2027-05-01");
    const r = await renovarMensualidad(ctx, c.id, "mensual");
    assert.equal(r.situacionPrevia, "vencida");
    assert.deepEqual(
      [r.mensualidad.fechaInicio, r.mensualidad.fechaVencimiento],
      ["2027-05-01", "2027-05-31"]
    );
    assert.equal(r.mensualidad.estado, "vigente");

    const h = await historialDe();
    assert.equal(h.length, 2);
    assert.equal(
      h.find((m) => m.fechaInicio === "2027-03-10").fechaVencimiento,
      "2027-04-09"
    );
  });

  it("renovaciones anticipadas encadenadas: cada una empieza tras la última registrada, sin superponerse", async () => {
    await registrarMensualidad(ctx, c.id, "mensual"); // 10 mar → 9 abr
    await renovarMensualidad(ctx, c.id, "mensual"); // 10 abr → 9 may
    await renovarMensualidad(ctx, c.id, "semestral"); // 10 may → 9 nov
    const r = await renovarMensualidad(ctx, c.id, "anual"); // 10 nov → 9 nov 2028

    assert.deepEqual(
      [r.mensualidad.fechaInicio, r.mensualidad.fechaVencimiento],
      ["2027-11-10", "2028-11-09"]
    );
    const h = (await historialDe()).reverse();
    assert.equal(h.length, 4);
    for (let i = 1; i < h.length; i++) {
      assert.equal(
        h[i].fechaInicio,
        sumarDias(h[i - 1].fechaVencimiento, 1),
        `período ${i}`
      );
    }
    assert.deepEqual(
      h.map((m) => m.esUltima),
      [false, false, false, true]
    );
  });

  it("registra un valor de renovación histórico: el de la tarifa de ESE momento, y no se puede editar después", async () => {
    await registrarMensualidad(ctx, c.id, "semestral");
    const m = (await historialDe())[0];
    assert.equal(m.valor, 350000);
    assert.equal(m.valorRenovacion, 350000);

    for (const metodo of ["patch", "put"]) {
      const res = await ctx.api[metodo](`/api/admin/mensualidades/${m.id}`, {
        valor: 1,
      });
      errorEstandar(res, 405, "METHOD_NOT_ALLOWED");
    }
    assert.equal((await historialDe())[0].valor, 350000);
  });

  it("renovar exige que el cliente ya tenga mensualidades", async () => {
    errorEstandar(
      await ctx.api.post("/api/admin/mensualidades/renovar", {
        clienteId: c.id,
        modalidad: "mensual",
      }),
      409,
      "NO_PREVIOUS_MEMBERSHIP"
    );
    assert.equal(ctx.repos.almacen.mensualidades.size, 0);
  });

  it("si el administrador confirma la fecha que vio y ya no coincide (otra renovación se adelantó), 409 y no se cobra dos veces", async () => {
    await registrarMensualidad(ctx, c.id, "mensual"); // 10 mar → 9 abr

    // El administrador A revisa: «empezaría el 10 de abril».
    const vista = datos(
      await ctx.api.post("/api/admin/mensualidades/previsualizar", {
        clienteId: c.id,
        modalidad: "mensual",
        tipo: "renovacion",
      })
    ).vistaPrevia;
    assert.equal(vista.periodo.fechaInicio, "2027-04-10");

    // Mientras tanto, el administrador B ya renovó.
    await renovarMensualidad(ctx, c.id, "mensual", { fechaInicio: "2027-04-10" });

    // A confirma con la fecha que había visto: ya no es la correcta.
    const cuerpo = errorEstandar(
      await ctx.api.post("/api/admin/mensualidades/renovar", {
        clienteId: c.id,
        modalidad: "mensual",
        fechaInicio: vista.periodo.fechaInicio,
      }),
      409,
      "RENEWAL_OUTDATED"
    );
    assert.match(cuerpo.details[0].mensaje, /2027-05-10/);
    assert.equal(
      (await historialDe()).length,
      2,
      "no se creó una tercera mensualidad"
    );
  });

  it("al renovar, la fecha de inicio solo puede ser la que marca la regla: otra se rechaza", async () => {
    await registrarMensualidad(ctx, c.id);
    errorEstandar(
      await ctx.api.post("/api/admin/mensualidades/renovar", {
        clienteId: c.id,
        modalidad: "mensual",
        fechaInicio: "2027-03-20",
      }),
      409,
      "RENEWAL_OUTDATED"
    );
    assert.equal((await historialDe()).length, 1);
  });

  it("registrar con una fecha que se superpone con otra mensualidad es un 409 y no guarda nada", async () => {
    await registrarMensualidad(ctx, c.id); // 10 mar → 9 abr
    for (const fechaInicio of ["2027-03-10", "2027-03-20", "2027-04-09"]) {
      const res = await ctx.api.post("/api/admin/mensualidades", {
        clienteId: c.id,
        modalidad: "mensual",
        fechaInicio,
      });
      const cuerpo = errorEstandar(res, 409, "MEMBERSHIP_OVERLAP");
      assert.match(cuerpo.details[0].mensaje, /2027-03-10 al 2027-04-09/);
    }
    // Un anual que empezara antes y terminara dentro del período existente también se superpone.
    errorEstandar(
      await ctx.api.post("/api/admin/mensualidades", {
        clienteId: c.id,
        modalidad: "anual",
        fechaInicio: "2026-06-01",
      }),
      409,
      "MEMBERSHIP_OVERLAP"
    );
    assert.equal((await historialDe()).length, 1);
  });

  it("empezar justo el día siguiente al vencimiento NO es superposición", async () => {
    await registrarMensualidad(ctx, c.id);
    const m = (
      await registrarMensualidad(ctx, c.id, "mensual", {
        fechaInicio: "2027-04-10",
      })
    ).mensualidad;
    assert.equal(m.fechaInicio, "2027-04-10");
  });
});

/* ====================================================================== */

describe("Mensualidades: vista previa", () => {
  let ctx, c;
  before(async () => {
    ctx = await montarPanel();
    c = await crearCliente(ctx);
  });
  after(() => ctx.cerrar());

  it("muestra el período, el valor y la situación previa SIN guardar nada, y coincide con lo que luego se guarda", async () => {
    const antes = ctx.repos.llamadas.filter(
      ([metodo]) => metodo === "mensualidades.crear"
    ).length;

    const { vistaPrevia } = datos(
      await ctx.api.post("/api/admin/mensualidades/previsualizar", {
        clienteId: c.id,
        modalidad: "semestral",
      })
    );
    assert.deepEqual(vistaPrevia.tarifa, {
      modalidad: "semestral",
      nombre: "Semestral",
      duracionMeses: 6,
      valor: 350000,
    });
    assert.deepEqual(vistaPrevia.periodo, {
      fechaInicio: "2027-03-10",
      fechaVencimiento: "2027-09-09",
      duracionMeses: 6,
    });
    assert.equal(vistaPrevia.valor, 350000);
    assert.equal(vistaPrevia.tipo, "registro");
    assert.equal(vistaPrevia.situacionPrevia, "sin_mensualidades");
    assert.equal(vistaPrevia.inicioCalculado, true);
    assert.equal(vistaPrevia.inicioEnElFuturo, false);
    assert.equal(vistaPrevia.estadoResultante, "vigente");
    assert.equal(vistaPrevia.mensualidadPrevia, null);

    assert.equal(
      ctx.repos.llamadas.filter(([metodo]) => metodo === "mensualidades.crear")
        .length,
      antes,
      "la vista previa no guarda nada"
    );

    const guardada = (await registrarMensualidad(ctx, c.id, "semestral"))
      .mensualidad;
    assert.deepEqual(
      [guardada.fechaInicio, guardada.fechaVencimiento, guardada.valor],
      [
        vistaPrevia.periodo.fechaInicio,
        vistaPrevia.periodo.fechaVencimiento,
        vistaPrevia.valor,
      ]
    );
  });

  it("en una renovación muestra la mensualidad anterior y de qué situación se parte", async () => {
    const { vistaPrevia } = datos(
      await ctx.api.post("/api/admin/mensualidades/previsualizar", {
        clienteId: c.id,
        modalidad: "mensual",
        tipo: "renovacion",
      })
    );
    assert.equal(vistaPrevia.tipo, "renovacion");
    assert.equal(vistaPrevia.situacionPrevia, "vigente");
    assert.equal(vistaPrevia.mensualidadPrevia.fechaVencimiento, "2027-09-09");
    assert.equal(vistaPrevia.periodo.fechaInicio, "2027-09-10");
    assert.equal(vistaPrevia.inicioEnElFuturo, true);
  });

  it("aplica las mismas reglas que guardar: superposición, cliente inactivo, campos prohibidos", async () => {
    errorEstandar(
      await ctx.api.post("/api/admin/mensualidades/previsualizar", {
        clienteId: c.id,
        modalidad: "mensual",
        fechaInicio: "2027-04-01",
      }),
      409,
      "MEMBERSHIP_OVERLAP"
    );
    errorEstandar(
      await ctx.api.post("/api/admin/mensualidades/previsualizar", {
        clienteId: c.id,
        modalidad: "mensual",
        valor: 1,
      }),
      422,
      "VALIDATION_ERROR"
    );
    errorEstandar(
      await ctx.api.post("/api/admin/mensualidades/previsualizar", {
        clienteId: c.id,
        modalidad: "mensual",
        tipo: "regalo",
      }),
      422,
      "VALIDATION_ERROR"
    );
  });
});

/* ====================================================================== */

describe("Mensualidades: listado, filtros y detalle", () => {
  let ctx, ids;
  before(async () => {
    ctx = await montarPanel();
    ids = {};

    // E: vencida (registrada el 20 ene → venció el 19 feb)
    ctx.fijarHoy("2027-01-20");
    ids.e = (
      await crearCliente(ctx, { nombre: "Eva Vencida", documento: "50000005" })
    ).id;
    await registrarMensualidad(ctx, ids.e, "mensual");
    // B: por vencer (registrada el 14 feb → vence el 13 mar: quedan 3 días el 10 mar)
    ctx.fijarHoy("2027-02-14");
    ids.b = (
      await crearCliente(ctx, { nombre: "Beto Pronto", documento: "50000002" })
    ).id;
    await registrarMensualidad(ctx, ids.b, "mensual");
    // C: inactivo, con mensualidad
    ids.c = (
      await crearCliente(ctx, { nombre: "Carlos Inactivo", documento: "50000003" })
    ).id;
    await registrarMensualidad(ctx, ids.c, "mensual");
    await ctx.api.patch(`/api/admin/clientes/${ids.c}/estado`, { activo: false });
    // A: vigente anual (registrada hoy)
    ctx.fijarHoy(HOY);
    ids.a = (
      await crearCliente(ctx, { nombre: "Ana Vigente", documento: "50000001" })
    ).id;
    await registrarMensualidad(ctx, ids.a, "anual");
    // D: sin mensualidad
    ids.d = (
      await crearCliente(ctx, { nombre: "Dani Sin", documento: "50000004" })
    ).id;
  });
  after(() => ctx.cerrar());

  const listar = async (query = "") =>
    datos(await ctx.api.get(`/api/admin/mensualidades${query}`));
  const nombres = (d) => d.items.map((m) => m.cliente.nombre);

  it("lista la ÚLTIMA mensualidad de cada cliente ACTIVO, por vencimiento", async () => {
    const d = await listar();
    assert.deepEqual(nombres(d), ["Eva Vencida", "Beto Pronto", "Ana Vigente"]);
    assert.deepEqual(
      d.items.map((m) => m.estado),
      ["vencida", "por_vencer", "vigente"]
    );
    assert.deepEqual(d.paginacion, {
      pagina: 1,
      limite: 20,
      total: 3,
      totalPaginas: 1,
    });
  });

  it("cada fila lleva cliente, código, modalidad, valor, inicio, vencimiento, estado y días", async () => {
    const fila = (await listar("?q=ana")).items[0];
    assert.deepEqual(
      Object.keys(fila).sort(),
      [
        "clienteId",
        "cliente",
        "createdAt",
        "diasRestantes",
        "duracionMeses",
        "enCurso",
        "esUltima",
        "estado",
        "fechaInicio",
        "fechaVencimiento",
        "id",
        "modalidad",
        "modalidadNombre",
        "updatedAt",
        "valor",
        "valorRenovacion",
      ].sort()
    );
    assert.deepEqual(Object.keys(fila.cliente).sort(), [
      "activo",
      "codigoCliente",
      "id",
      "nombre",
    ]);
    assert.deepEqual(
      [
        fila.modalidad,
        fila.valor,
        fila.fechaInicio,
        fila.fechaVencimiento,
        fila.estado,
        fila.diasRestantes,
      ],
      ["anual", 700000, "2027-03-10", "2028-03-09", "vigente", 365]
    );
  });

  it("no expone documentos, teléfonos ni correos de los clientes", async () => {
    const res = await ctx.api.get("/api/admin/mensualidades");
    for (const documento of ["50000001", "50000002", "50000003", "50000005"]) {
      assert.ok(!res.text.includes(documento), `aparece el documento ${documento}`);
    }
    assert.ok(!/documento|email|telefono/.test(res.text));
  });

  it("filtra por estado: vigente, por vencer y vencida", async () => {
    assert.deepEqual(nombres(await listar("?estado=vigente")), ["Ana Vigente"]);
    assert.deepEqual(nombres(await listar("?estado=por_vencer")), ["Beto Pronto"]);
    assert.deepEqual(nombres(await listar("?estado=vencida")), ["Eva Vencida"]);
  });

  it("el estado de cada fila es siempre el del filtro (los rangos coinciden con las reglas de la etapa 3)", async () => {
    for (const estado of ["vigente", "por_vencer", "vencida"]) {
      const d = await listar(`?estado=${estado}`);
      assert.ok(d.items.length > 0, estado);
      assert.ok(
        d.items.every((m) => m.estado === estado),
        estado
      );
    }
  });

  it("filtra por modalidad y por búsqueda de cliente o código", async () => {
    assert.deepEqual(nombres(await listar("?modalidad=anual")), ["Ana Vigente"]);
    assert.deepEqual(nombres(await listar("?modalidad=semestral")), []);
    assert.deepEqual(nombres(await listar("?q=beto")), ["Beto Pronto"]);
    const codigo = (await ctx.api.get(`/api/admin/clientes/${ids.e}`)).json().data
      .cliente.codigoCliente;
    assert.deepEqual(nombres(await listar(`?q=${codigo}`)), ["Eva Vencida"]);
    // Los inactivos y los clientes sin mensualidad no aparecen aunque se busquen.
    assert.deepEqual(nombres(await listar("?q=carlos")), []);
    assert.deepEqual(nombres(await listar("?q=dani")), []);
  });

  it("combina filtros, ordena y pagina en el servidor", async () => {
    assert.deepEqual(
      nombres(await listar("?estado=vigente&modalidad=anual&q=ana")),
      ["Ana Vigente"]
    );
    assert.deepEqual(nombres(await listar("?estado=vencida&modalidad=anual")), []);
    assert.deepEqual(nombres(await listar("?orden=vencimiento_desc")), [
      "Ana Vigente",
      "Beto Pronto",
      "Eva Vencida",
    ]);
    assert.deepEqual(nombres(await listar("?orden=nombre_asc")), [
      "Ana Vigente",
      "Beto Pronto",
      "Eva Vencida",
    ]);

    const p1 = await listar("?limite=2&pagina=1");
    const p2 = await listar("?limite=2&pagina=2");
    assert.deepEqual([p1.items.length, p2.items.length], [2, 1]);
    assert.deepEqual(p1.paginacion, {
      pagina: 1,
      limite: 2,
      total: 3,
      totalPaginas: 2,
    });
  });

  it("rechaza filtros desconocidos o con valores fuera de la lista", async () => {
    for (const query of [
      "?estado=activa",
      "?estado=VIGENTE",
      "?modalidad=gratis",
      "?modalidad=Anual",
      "?orden=valor_asc",
      "?cliente=x",
      "?valor=0",
      "?estado[$ne]=vigente",
      "?estado=vigente&estado=vencida",
      "?pagina=0",
      "?limite=51",
    ]) {
      errorEstandar(
        await ctx.api.get(`/api/admin/mensualidades${query}`),
        422,
        "VALIDATION_ERROR"
      );
    }
  });

  it("consulta una mensualidad por id, con su cliente", async () => {
    const fila = (await listar("?q=beto")).items[0];
    const { mensualidad } = datos(
      await ctx.api.get(`/api/admin/mensualidades/${fila.id}`)
    );
    assert.equal(mensualidad.id, fila.id);
    assert.equal(mensualidad.cliente.nombre, "Beto Pronto");
    assert.equal(mensualidad.esUltima, true);
    assert.ok(!JSON.stringify(mensualidad).includes("50000002"));

    errorEstandar(
      await ctx.api.get("/api/admin/mensualidades/aaaaaaaaaaaaaaaaaaaaaaaa"),
      404,
      "MEMBERSHIP_NOT_FOUND"
    );
    errorEstandar(
      await ctx.api.get("/api/admin/mensualidades/no-es-un-id"),
      400,
      "INVALID_ID"
    );
  });

  it("el listado de clientes muestra el estado de la última mensualidad y su vencimiento", async () => {
    const { items } = datos(await ctx.api.get("/api/admin/clientes?limite=50"));
    const porNombre = Object.fromEntries(items.map((c) => [c.nombre, c]));

    assert.equal(porNombre["Eva Vencida"].ultimaMensualidad.estado, "vencida");
    assert.equal(porNombre["Beto Pronto"].ultimaMensualidad.estado, "por_vencer");
    assert.equal(
      porNombre["Beto Pronto"].ultimaMensualidad.fechaVencimiento,
      "2027-03-13"
    );
    assert.equal(porNombre["Ana Vigente"].ultimaMensualidad.modalidad, "anual");
    assert.equal(porNombre["Dani Sin"].ultimaMensualidad, null);
    assert.equal(porNombre["Carlos Inactivo"].activo, false);
    // Un cliente inactivo conserva su historial y su estado (se registró con Beto).
    assert.equal(
      porNombre["Carlos Inactivo"].ultimaMensualidad.estado,
      "por_vencer"
    );
  });

  it("el estado se recalcula con el paso del tiempo (no está guardado)", async () => {
    const ver = async () =>
      (await ctx.api.get(`/api/admin/clientes/${ids.b}`)).json().data.cliente
        .ultimaMensualidad;

    ctx.fijarHoy("2027-03-07"); // quedan 6 días
    assert.deepEqual(
      [(await ver()).estado, (await ver()).diasRestantes],
      ["vigente", 6]
    );
    ctx.fijarHoy("2027-03-08"); // quedan 5
    assert.deepEqual(
      [(await ver()).estado, (await ver()).diasRestantes],
      ["por_vencer", 5]
    );
    ctx.fijarHoy("2027-03-13"); // vence hoy: todavía vale
    assert.deepEqual(
      [(await ver()).estado, (await ver()).diasRestantes],
      ["por_vencer", 0]
    );
    ctx.fijarHoy("2027-03-14"); // venció ayer
    assert.deepEqual(
      [(await ver()).estado, (await ver()).diasRestantes],
      ["vencida", -1]
    );
    ctx.fijarHoy(HOY);
  });
});

/* ====================================================================== */

describe("Resumen del panel (dashboard)", () => {
  let ctx;
  before(async () => {
    ctx = await montarPanel();
  });
  after(() => ctx.cerrar());

  it("sin datos: todo en cero y sin vencimientos (no hay cifras inventadas)", async () => {
    assert.deepEqual(datos(await ctx.api.get("/api/admin/dashboard")), {
      hoy: HOY,
      clientes: { total: 0, activos: 0, inactivos: 0 },
      mensualidades: { vigentes: 0, porVencer: 0, vencidas: 0, sinMensualidad: 0 },
      proximosVencimientos: [],
    });
  });

  it("con datos: cuenta clientes y mensualidades reales, y los números cuadran", async () => {
    ctx.fijarHoy("2027-01-20");
    const e = await crearCliente(ctx, {
      nombre: "Eva Vencida",
      documento: "50000005",
    });
    await registrarMensualidad(ctx, e.id, "mensual"); // venció el 19 feb
    ctx.fijarHoy("2027-02-14");
    const b = await crearCliente(ctx, {
      nombre: "Beto Pronto",
      documento: "50000002",
    });
    await registrarMensualidad(ctx, b.id, "mensual"); // vence el 13 mar
    const c = await crearCliente(ctx, {
      nombre: "Carlos Inactivo",
      documento: "50000003",
    });
    await registrarMensualidad(ctx, c.id, "mensual");
    await ctx.api.patch(`/api/admin/clientes/${c.id}/estado`, { activo: false });
    ctx.fijarHoy(HOY);
    const a = await crearCliente(ctx, {
      nombre: "Ana Vigente",
      documento: "50000001",
    });
    await registrarMensualidad(ctx, a.id, "anual");
    await crearCliente(ctx, { nombre: "Dani Sin", documento: "50000004" });

    const d = datos(await ctx.api.get("/api/admin/dashboard"));
    assert.deepEqual(d.clientes, { total: 5, activos: 4, inactivos: 1 });
    assert.deepEqual(d.mensualidades, {
      vigentes: 1,
      porVencer: 1,
      vencidas: 1,
      sinMensualidad: 1,
    });
    assert.equal(
      d.mensualidades.vigentes +
        d.mensualidades.porVencer +
        d.mensualidades.vencidas +
        d.mensualidades.sinMensualidad,
      d.clientes.activos,
      "vigentes + por vencer + vencidas + sin mensualidad = activos"
    );
    assert.deepEqual(
      d.proximosVencimientos.map((m) => [
        m.cliente.nombre,
        m.fechaVencimiento,
        m.estado,
      ]),
      [
        ["Beto Pronto", "2027-03-13", "por_vencer"],
        ["Ana Vigente", "2028-03-09", "vigente"],
      ]
    );
    assert.ok(!JSON.stringify(d).match(/documento|50000001|email|telefono/));
  });

  it("los contadores salen de los mismos listados: coinciden con el total de cada filtro", async () => {
    const d = datos(await ctx.api.get("/api/admin/dashboard"));
    const total = async (estado) =>
      datos(await ctx.api.get(`/api/admin/mensualidades?estado=${estado}`))
        .paginacion.total;
    assert.equal(d.mensualidades.vigentes, await total("vigente"));
    assert.equal(d.mensualidades.porVencer, await total("por_vencer"));
    assert.equal(d.mensualidades.vencidas, await total("vencida"));
  });

  it("un día de por medio cambia los contadores sin tocar la base de datos (el estado se calcula)", async () => {
    ctx.fijarHoy("2027-03-14"); // Beto venció ayer
    const d = datos(await ctx.api.get("/api/admin/dashboard"));
    assert.deepEqual(d.mensualidades, {
      vigentes: 1,
      porVencer: 0,
      vencidas: 2,
      sinMensualidad: 1,
    });
    ctx.fijarHoy(HOY);
  });
});

/* ====================================================================== */

describe("Fechas y moneda calculadas con calendarios reales (comprobación contra las funciones puras)", () => {
  let ctx;
  before(async () => {
    ctx = await montarPanel();
  });
  after(() => ctx.cerrar());

  it("para muchas fechas de inicio, el vencimiento que devuelve la API es el de calcularVencimiento", async () => {
    let comprobadas = 0;
    for (const inicio of [
      "2027-01-29",
      "2027-01-30",
      "2027-01-31",
      "2027-02-28",
      "2028-02-29",
      "2027-08-31",
      "2027-12-31",
      "2027-03-01",
      "2027-06-15",
    ]) {
      for (const [modalidad, meses] of [
        ["mensual", 1],
        ["semestral", 6],
        ["anual", 12],
      ]) {
        ctx.repos.almacen.clientes.clear();
        ctx.repos.almacen.mensualidades.clear();
        ctx.fijarHoy(inicio);
        const c = await crearCliente(ctx);
        const m = (await registrarMensualidad(ctx, c.id, modalidad)).mensualidad;
        assert.equal(
          m.fechaVencimiento,
          calcularVencimiento(inicio, meses),
          `${modalidad} desde ${inicio}`
        );
        comprobadas++;
      }
    }
    assert.equal(comprobadas, 27);
  });
});
