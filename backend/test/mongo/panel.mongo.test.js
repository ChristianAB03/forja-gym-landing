import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import mongoose from "../../src/config/mongoose.js";
import { Admin, Client, Membership } from "../../src/models/index.js";
import { createClientRepository } from "../../src/repositories/client.repository.js";
import { createMembershipRepository } from "../../src/repositories/membership.repository.js";
import { hashPassword } from "../../src/services/password.service.js";
import { createPanelServices } from "../../src/services/panel.js";
import { COSTE_RAPIDO, passwordAleatoria } from "../auth.helpers.js";
import { crearBarrera, exigirHistorialIntegro } from "../concurrencia.helpers.js";
import { startApp } from "../helpers.js";
import { HAY_MONGO, MOTIVO_DE_OMISION, abrirBaseDePrueba } from "./entorno.js";

/*
 * EL PANEL DE PUNTA A PUNTA CONTRA UN MONGODB REAL.
 *
 * Aplicación Express real (createApp), autenticación real (bcryptjs + JWT con jose,
 * con el administrador guardado en MongoDB), validadores, controladores,
 * servicios, repositorios REALES y la base de datos REAL con sus índices. Nada
 * simulado salvo el reloj. Lo que se comprueba se LEE DIRECTAMENTE de las
 * colecciones, sin pasar por el código que se está probando.
 */
const HOY = "2027-03-10";
const LIMITES_ALTOS = { LOGIN_RATE_LIMIT_MAX: "100000", RATE_LIMIT_MAX: "100000" };
const JSON_HEADERS = { "Content-Type": "application/json" };

describe(
  "Panel de administración contra MongoDB REAL (HTTP completo)",
  { skip: HAY_MONGO ? false : MOTIVO_DE_OMISION },
  () => {
    let base;
    let plano; // la API tal cual
    let conBarrera; // la misma API, con una barrera tras leer el historial
    const barrera = crearBarrera({ esperaMaximaMs: 15_000 });
    const reloj = { ahora: new Date(`${HOY}T15:00:00Z`) };
    let token;
    let email;
    let password;

    before(async () => {
      base = await abrirBaseDePrueba();

      const ahora = () => reloj.ahora;
      const real = createMembershipRepository();
      plano = await startApp({
        env: LIMITES_ALTOS,
        panel: createPanelServices({ ahora }),
      });
      conBarrera = await startApp({
        env: LIMITES_ALTOS,
        panel: createPanelServices({
          ahora,
          repositorios: {
            clientes: createClientRepository(),
            mensualidades: {
              ...real,
              async historialDeCliente(clienteId) {
                const historial = await real.historialDeCliente(clienteId);
                await barrera.esperar();
                return historial;
              },
            },
          },
        }),
      });
    });

    beforeEach(async () => {
      await base.limpiar();
      reloj.ahora = new Date(`${HOY}T15:00:00Z`);

      // Un administrador REAL en MongoDB y una sesión REAL (login con bcrypt + JWT).
      email = "ana@forja-prueba.test";
      password = passwordAleatoria();
      await Admin.create({
        nombre: "Ana Prueba",
        email,
        passwordHash: await hashPassword(password, { cost: COSTE_RAPIDO }),
        rol: "admin",
        activo: true,
      });
      const login = await enviar(
        plano,
        "POST",
        "/api/auth/login",
        { email, password },
        false
      );
      assert.equal(login.status, 200, login.text);
      token = login.json().data.token;
    });

    after(async () => {
      await plano?.close();
      await conBarrera?.close();
      await base?.cerrar();
    });

    function enviar(servidor, metodo, ruta, cuerpo, conSesion = true) {
      const body = cuerpo === undefined ? undefined : JSON.stringify(cuerpo);
      return servidor.request(ruta, {
        method: metodo,
        headers: {
          ...(conSesion ? { Authorization: `Bearer ${token}` } : {}),
          ...(body === undefined
            ? {}
            : { ...JSON_HEADERS, "Content-Length": Buffer.byteLength(body) }),
        },
        body,
      });
    }
    const api = {
      get: (ruta) => enviar(plano, "GET", ruta),
      post: (ruta, cuerpo) => enviar(plano, "POST", ruta, cuerpo),
      patch: (ruta, cuerpo) => enviar(plano, "PATCH", ruta, cuerpo),
      delete: (ruta) => enviar(plano, "DELETE", ruta),
      put: (ruta, cuerpo) => enviar(plano, "PUT", ruta, cuerpo),
    };
    const fijarHoy = (fecha) => {
      reloj.ahora = new Date(`${fecha}T15:00:00Z`);
    };
    const datos = (res) => {
      assert.equal(res.json().success, true, res.text);
      return res.json().data;
    };

    async function crearCliente(extra = {}) {
      const res = await api.post("/api/admin/clientes", {
        nombre: "Ana Pérez",
        documento: "1012345678",
        ...extra,
      });
      assert.equal(res.status, 201, res.text);
      return datos(res).cliente;
    }
    async function operar(ruta, clienteId, modalidad, extra = {}) {
      const res = await api.post(ruta, { clienteId, modalidad, ...extra });
      assert.equal(res.status, 201, res.text);
      return datos(res);
    }
    const registrar = (id, modalidad = "mensual", extra) =>
      operar("/api/admin/mensualidades", id, modalidad, extra);
    const renovar = (id, modalidad = "mensual", extra) =>
      operar("/api/admin/mensualidades/renovar", id, modalidad, extra);

    const crudas = (clienteId) =>
      Membership.collection
        .find({ clienteId: new mongoose.Types.ObjectId(clienteId) })
        .sort({ fechaInicio: 1 })
        .toArray();
    const comoHistorial = (filas) =>
      filas.map((d) => ({
        fechaInicio: d.fechaInicio,
        fechaVencimiento: d.fechaVencimiento,
        secuencia: d.secuencia ?? null,
      }));

    /* ====================================================================== */

    it("sin sesión todo da 401; con la sesión real (login contra MongoDB) responde", async () => {
      const sin = await enviar(
        plano,
        "GET",
        "/api/admin/clientes",
        undefined,
        false
      );
      assert.equal(sin.status, 401);
      assert.equal(sin.json().code, "AUTH_REQUIRED");

      assert.equal((await api.get("/api/admin/clientes")).status, 200);

      // Desactivar al administrador en MongoDB corta el acceso en el acto.
      await Admin.updateOne({ email }, { $set: { activo: false } });
      assert.equal((await api.get("/api/admin/clientes")).status, 401);
    });

    it("las tarifas definitivas por la API: mensual $70.000, semestral $350.000, anual $700.000", async () => {
      const { tarifas } = datos(await api.get("/api/admin/tarifas"));
      assert.deepEqual(
        tarifas.map((t) => [t.modalidad, t.duracionMeses, t.valor]),
        [
          ["mensual", 1, 70000],
          ["semestral", 6, 350000],
          ["anual", 12, 700000],
        ]
      );
    });

    it("un cliente nuevo se guarda normalizado, con código generado, y el documento repetido lo frena el índice único real", async () => {
      const c = await crearCliente({
        nombre: "  José   Muñoz ",
        documento: "1.012.345.678",
      });

      const crudo = await Client.collection.findOne({
        _id: new mongoose.Types.ObjectId(c.id),
      });
      assert.equal(crudo.nombre, "José Muñoz");
      assert.equal(crudo.documento, "1012345678");
      assert.equal(crudo.nombreBusqueda, "jose munoz");
      assert.match(crudo.codigoCliente, /^FG[A-Z0-9]{10}$/);
      assert.equal(crudo.activo, true);

      const duplicado = await api.post("/api/admin/clientes", {
        nombre: "Otro",
        documento: "1012345678",
      });
      assert.equal(duplicado.status, 409);
      assert.equal(duplicado.json().code, "DUPLICATE_KEY");
      assert.ok(!duplicado.text.includes("1012345678"));
      assert.equal(await Client.countDocuments({}), 1);
    });

    it("las tres modalidades quedan en MongoDB con su valor, duración y vencimiento en meses calendario", async () => {
      const casos = [
        ["mensual", "1012345601", 1, 70000, "2027-04-09"],
        ["semestral", "1012345602", 6, 350000, "2027-09-09"],
        ["anual", "1012345603", 12, 700000, "2028-03-09"],
      ];
      for (const [modalidad, documento, meses, valor, vencimiento] of casos) {
        const c = await crearCliente({ documento });
        await registrar(c.id, modalidad);
        const [m] = await crudas(c.id);
        assert.deepEqual(
          [
            m.modalidad,
            m.duracionMeses,
            m.valor,
            m.valorRenovacion,
            m.fechaInicio,
            m.fechaVencimiento,
            m.secuencia,
          ],
          [modalidad, meses, valor, valor, "2027-03-10", vencimiento, 1],
          modalidad
        );
      }
      // Lectura independiente con el driver (sin pasar por el saneado de filtros de Mongoose).
      assert.equal(
        await Membership.collection.countDocuments({
          valor: { $nin: [70000, 350000, 700000] },
        }),
        0,
        "ninguna mensualidad tiene un importe que no sea una tarifa"
      );
      assert.equal(await Membership.collection.countDocuments({}), 3);
    });

    it("renovar crea un registro NUEVO y el histórico queda EXACTAMENTE igual (ni importes ni marcas de tiempo)", async () => {
      const c = await crearCliente();
      await registrar(c.id, "mensual");
      const original = (await crudas(c.id))[0];

      fijarHoy("2027-03-25"); // un tiempo después
      await renovar(c.id, "semestral");
      await renovar(c.id, "anual");

      const filas = await crudas(c.id);
      assert.equal(filas.length, 3);
      assert.deepEqual(
        filas[0],
        original,
        "la primera mensualidad no cambió en absoluto"
      );
      assert.deepEqual(
        filas.map((f) => [f.fechaInicio, f.fechaVencimiento, f.valor, f.secuencia]),
        [
          ["2027-03-10", "2027-04-09", 70000, 1],
          ["2027-04-10", "2027-10-09", 350000, 2],
          ["2027-10-10", "2028-10-09", 700000, 3],
        ]
      );
      exigirHistorialIntegro(comoHistorial(filas), "renovaciones por HTTP");
    });

    it("lo registrado no se puede modificar ni borrar por la API: PATCH, PUT y DELETE no existen y la base queda igual", async () => {
      const c = await crearCliente();
      const { mensualidad } = await registrar(c.id, "anual");
      const antes = await crudas(c.id);

      for (const metodo of ["patch", "put", "delete"]) {
        const res = await api[metodo](
          `/api/admin/mensualidades/${mensualidad.id}`,
          metodo === "delete" ? undefined : { valor: 1 }
        );
        assert.equal(res.status, 405, metodo);
      }
      assert.deepEqual(await crudas(c.id), antes);
      assert.equal((await api.delete(`/api/admin/clientes/${c.id}`)).status, 405);
      assert.equal(await Client.countDocuments({}), 1);
    });

    it("un período superpuesto se rechaza (409) y no llega a guardarse; empezar al día siguiente sí vale", async () => {
      const c = await crearCliente();
      await registrar(c.id, "mensual"); // 10 mar → 9 abr

      for (const fechaInicio of ["2027-03-10", "2027-03-25", "2027-04-09"]) {
        const res = await api.post("/api/admin/mensualidades", {
          clienteId: c.id,
          modalidad: "mensual",
          fechaInicio,
        });
        assert.equal(res.status, 409, fechaInicio);
        assert.equal(res.json().code, "MEMBERSHIP_OVERLAP", fechaInicio);
      }
      assert.equal((await crudas(c.id)).length, 1);

      await registrar(c.id, "mensual", { fechaInicio: "2027-04-10" });
      const filas = await crudas(c.id);
      assert.equal(filas.length, 2);
      exigirHistorialIntegro(comoHistorial(filas), "superposición");
    });

    it("un cliente inactivo no recibe mensualidades hasta reactivarlo", async () => {
      const c = await crearCliente();
      await registrar(c.id);
      await api.patch(`/api/admin/clientes/${c.id}/estado`, { activo: false });

      for (const ruta of [
        "/api/admin/mensualidades",
        "/api/admin/mensualidades/renovar",
      ]) {
        const res = await api.post(ruta, { clienteId: c.id, modalidad: "mensual" });
        assert.equal(res.status, 409);
        assert.equal(res.json().code, "CLIENT_INACTIVE");
      }
      assert.equal(
        (await crudas(c.id)).length,
        1,
        "el historial se conserva y no crece"
      );

      await api.patch(`/api/admin/clientes/${c.id}/estado`, { activo: true });
      assert.equal(
        (
          await api.post("/api/admin/mensualidades/renovar", {
            clienteId: c.id,
            modalidad: "mensual",
          })
        ).status,
        201
      );
    });

    describe("listados, búsqueda y resumen con la agregación REAL de MongoDB", () => {
      let ids;
      beforeEach(async () => {
        ids = {};
        fijarHoy("2027-01-20");
        ids.e = (
          await crearCliente({ nombre: "Eva Vencida", documento: "50000005" })
        ).id;
        await registrar(ids.e, "mensual"); // venció el 19 feb
        fijarHoy("2027-02-14");
        ids.b = (
          await crearCliente({ nombre: "Beto Pronto", documento: "50000002" })
        ).id;
        await registrar(ids.b, "mensual"); // vence el 13 mar
        ids.c = (
          await crearCliente({ nombre: "Carlos Inactivo", documento: "50000003" })
        ).id;
        await registrar(ids.c, "mensual");
        await api.patch(`/api/admin/clientes/${ids.c}/estado`, { activo: false });
        fijarHoy(HOY);
        ids.a = (
          await crearCliente({ nombre: "Ana Vigente", documento: "50000001" })
        ).id;
        await registrar(ids.a, "anual");
        ids.d = (
          await crearCliente({ nombre: "Dani Sin", documento: "50000004" })
        ).id;
      });

      const listar = async (q = "") =>
        datos(await api.get(`/api/admin/mensualidades${q}`));
      const nombres = (d) => d.items.map((m) => m.cliente.nombre);

      it("lista la última mensualidad de cada cliente ACTIVO, filtra por estado y modalidad, busca y pagina", async () => {
        assert.deepEqual(nombres(await listar()), [
          "Eva Vencida",
          "Beto Pronto",
          "Ana Vigente",
        ]);
        assert.deepEqual(nombres(await listar("?estado=vigente")), ["Ana Vigente"]);
        assert.deepEqual(nombres(await listar("?estado=por_vencer")), [
          "Beto Pronto",
        ]);
        assert.deepEqual(nombres(await listar("?estado=vencida")), ["Eva Vencida"]);
        assert.deepEqual(nombres(await listar("?modalidad=anual")), [
          "Ana Vigente",
        ]);
        assert.deepEqual(nombres(await listar("?q=BETO")), ["Beto Pronto"]);
        assert.deepEqual(nombres(await listar("?orden=vencimiento_desc")), [
          "Ana Vigente",
          "Beto Pronto",
          "Eva Vencida",
        ]);
        assert.deepEqual(
          nombres(await listar("?q=carlos")),
          [],
          "un inactivo no aparece"
        );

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

      it("el estado de cada fila coincide con el filtro pedido (los rangos de la consulta equivalen a las reglas de la etapa 3)", async () => {
        for (const estado of ["vigente", "por_vencer", "vencida"]) {
          const d = await listar(`?estado=${estado}`);
          assert.ok(d.items.length > 0, estado);
          assert.ok(
            d.items.every((m) => m.estado === estado),
            estado
          );
        }
      });

      it("las filas no exponen documento, teléfono ni correo", async () => {
        const res = await api.get("/api/admin/mensualidades");
        for (const documento of ["50000001", "50000002", "50000003", "50000005"]) {
          assert.ok(!res.text.includes(documento), documento);
        }
        assert.ok(!/documento|email|telefono/.test(res.text));
      });

      it("el resumen cuenta clientes y mensualidades reales y los números cuadran", async () => {
        const d = datos(await api.get("/api/admin/dashboard"));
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
          d.clientes.activos
        );
        assert.deepEqual(
          d.proximosVencimientos.map((m) => [m.cliente.nombre, m.fechaVencimiento]),
          [
            ["Beto Pronto", "2027-03-13"],
            ["Ana Vigente", "2028-03-09"],
          ]
        );
      });

      it("el listado de clientes busca sin tildes, por documento y por código, y trae el estado de la última mensualidad", async () => {
        const buscar = async (q) =>
          datos(await api.get(`/api/admin/clientes?q=${encodeURIComponent(q)}`));
        assert.deepEqual(
          (await buscar("beto")).items.map((c) => c.nombre),
          ["Beto Pronto"]
        );
        assert.deepEqual(
          (await buscar("50000001")).items.map((c) => c.nombre),
          ["Ana Vigente"]
        );
        const codigo = (await buscar("dani")).items[0].codigoCliente;
        assert.deepEqual(
          (await buscar(codigo.toLowerCase())).items.map((c) => c.nombre),
          ["Dani Sin"]
        );

        const todos = datos(await api.get("/api/admin/clientes?limite=50")).items;
        const por = Object.fromEntries(todos.map((c) => [c.nombre, c]));
        assert.equal(por["Eva Vencida"].ultimaMensualidad.estado, "vencida");
        assert.equal(por["Beto Pronto"].ultimaMensualidad.estado, "por_vencer");
        assert.equal(por["Ana Vigente"].ultimaMensualidad.estado, "vigente");
        assert.equal(por["Dani Sin"].ultimaMensualidad, null);
      });
    });

    describe("renovaciones simultáneas por HTTP", () => {
      it("dos peticiones a la vez para el mismo cliente: una responde 201 y la otra 409 MEMBERSHIP_CONFLICT; en MongoDB queda UNA renovación", async () => {
        const c = await crearCliente();
        await registrar(c.id, "mensual"); // 10 mar → 9 abr

        barrera.armar(2);
        let respuestas;
        try {
          respuestas = await Promise.all([
            enviar(conBarrera, "POST", "/api/admin/mensualidades/renovar", {
              clienteId: c.id,
              modalidad: "mensual",
              fechaInicio: "2027-04-10",
            }),
            enviar(conBarrera, "POST", "/api/admin/mensualidades/renovar", {
              clienteId: c.id,
              modalidad: "mensual",
              fechaInicio: "2027-04-10",
            }),
          ]);
        } finally {
          barrera.desarmar();
        }

        assert.deepEqual(respuestas.map((r) => r.status).sort(), [201, 409]);
        const perdedora = respuestas.find((r) => r.status === 409).json();
        assert.equal(perdedora.code, "MEMBERSHIP_CONFLICT");
        assert.match(perdedora.message, /Revisa su historial/);

        const filas = await crudas(c.id);
        assert.equal(filas.length, 2);
        assert.deepEqual(
          filas.map((f) => f.secuencia),
          [1, 2]
        );
        exigirHistorialIntegro(comoHistorial(filas), "dos peticiones HTTP");
      });

      it("seis peticiones a la vez con la misma barrera: una se guarda, cinco reciben el conflicto, jamás hay superposición", async () => {
        const c = await crearCliente();
        await registrar(c.id, "mensual");

        barrera.armar(6);
        let respuestas;
        try {
          respuestas = await Promise.all(
            Array.from({ length: 6 }, () =>
              enviar(conBarrera, "POST", "/api/admin/mensualidades/renovar", {
                clienteId: c.id,
                modalidad: "semestral",
              })
            )
          );
        } finally {
          barrera.desarmar();
        }

        assert.deepEqual(
          respuestas.map((r) => r.status).sort(),
          [201, 409, 409, 409, 409, 409]
        );
        assert.ok(
          respuestas
            .filter((r) => r.status === 409)
            .every((r) => r.json().code === "MEMBERSHIP_CONFLICT")
        );
        const filas = await crudas(c.id);
        assert.equal(filas.length, 2);
        exigirHistorialIntegro(comoHistorial(filas), "seis peticiones HTTP");
      });

      it("ocho peticiones naturales (sin barrera) sobre el mismo cliente: el historial siempre queda íntegro", async () => {
        const c = await crearCliente();
        await registrar(c.id, "mensual");

        const respuestas = await Promise.all(
          Array.from({ length: 8 }, (_, i) =>
            api.post("/api/admin/mensualidades/renovar", {
              clienteId: c.id,
              modalidad: ["mensual", "semestral", "anual"][i % 3],
            })
          )
        );

        for (const r of respuestas) {
          assert.ok(
            [201, 409].includes(r.status),
            `estado inesperado ${r.status}: ${r.text}`
          );
          if (r.status === 409) {
            assert.ok(
              ["MEMBERSHIP_CONFLICT", "MEMBERSHIP_OVERLAP"].includes(r.json().code),
              r.text
            );
          }
        }
        const exitos = respuestas.filter((r) => r.status === 201).length;
        const filas = await crudas(c.id);
        assert.equal(filas.length, 1 + exitos);
        exigirHistorialIntegro(comoHistorial(filas), "ocho peticiones naturales");
      });
    });
  }
);
