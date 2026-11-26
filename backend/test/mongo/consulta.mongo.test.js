import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { createApp } from "../../src/app.js";
import { connectDatabase, disconnectDatabase } from "../../src/config/database.js";
import { loadConfig } from "../../src/config/env.js";
import mongoose from "../../src/config/mongoose.js";
import { obtenerTarifa } from "../../src/config/tarifas.js";
import { MENSAJE_SIN_RESULTADO } from "../../src/controllers/consultaPublica.controller.js";
import { Client, Membership } from "../../src/models/index.js";
import { createClientRepository } from "../../src/repositories/client.repository.js";
import { createMembershipRepository } from "../../src/repositories/membership.repository.js";
import { createPublicServices } from "../../src/services/publica.js";
import { calcularVencimiento } from "../../src/utils/dateUtils.js";
import { TEST_ENV, serve, startApp } from "../helpers.js";
import { HAY_MONGO, MOTIVO_DE_OMISION, abrirBaseDePrueba } from "./entorno.js";

/*
 * LA CONSULTA PÚBLICA POR CÉDULA DE PUNTA A PUNTA CONTRA UN MONGODB REAL.
 *
 * Aplicación Express real (createApp), validador, servicio, presentador y
 * repositorios REALES sobre la base de datos real con sus índices. Los datos son
 * inventados; nada simulado salvo el reloj. Lo que se comprueba de la base se
 * LEE DIRECTAMENTE de las colecciones, sin pasar por el código que se prueba.
 */
const HOY = "2027-03-10";
const RUTA = "/api/public/consulta-mensualidad";
const JSON_HEADERS = { "Content-Type": "application/json" };
const CEDULA = "9135792468"; // cifras que no coinciden con fechas ni importes
const TELEFONO = "3001234567";
const DIGITOS = "4567";
const CEDULA_NO_REGISTRADA = "9999999999";

describe(
  "Consulta pública por cédula contra MongoDB REAL (HTTP completo)",
  { skip: HAY_MONGO ? false : MOTIVO_DE_OMISION },
  () => {
    let base;
    let servidor; // sin límite práctico de consultas
    let servidorConLimite; // con el límite real: 30 cada 15 minutos
    const reloj = { ahora: new Date(`${HOY}T15:00:00Z`) };
    const clientes = createClientRepository();
    const mensualidades = createMembershipRepository();

    before(async () => {
      base = await abrirBaseDePrueba();
      const ahora = () => reloj.ahora;
      servidor = await startApp({
        env: { PUBLIC_LOOKUP_RATE_LIMIT_MAX: "100000", RATE_LIMIT_MAX: "100000" },
        publica: createPublicServices({ ahora }),
      });
      servidorConLimite = await startApp({
        env: { RATE_LIMIT_MAX: "100000" },
        publica: createPublicServices({ ahora }),
      });
    });
    beforeEach(async () => {
      await base.limpiar();
      reloj.ahora = new Date(`${HOY}T15:00:00Z`);
    });
    after(async () => {
      await servidor?.close();
      await servidorConLimite?.close();
      await base?.cerrar();
    });

    const enviar = (cuerpo, en = servidor, headers = {}) => {
      const body = JSON.stringify(cuerpo);
      return en.request(RUTA, {
        method: "POST",
        headers: {
          ...JSON_HEADERS,
          "Content-Length": Buffer.byteLength(body),
          ...headers,
        },
        body,
      });
    };
    const consultar = (cedula, en, headers, digitos = DIGITOS) =>
      enviar({ cedula, ultimosDigitosTelefono: digitos }, en, headers);
    const consultarCon = (cedula, digitos) =>
      consultar(cedula, servidor, {}, digitos);

    let consecutivo = 0;
    const cliente = (datos = {}) =>
      clientes.crear({
        nombre: "Ana Pérez",
        documento: `7${String(++consecutivo).padStart(9, "0")}`,
        telefono: TELEFONO,
        ...datos,
      });

    const mensualidad = (
      clienteId,
      { modalidad = "mensual", inicio = HOY, secuencia = 1 } = {}
    ) => {
      const tarifa = obtenerTarifa(modalidad);
      return mensualidades.crear({
        clienteId,
        modalidad,
        duracionMeses: tarifa.duracionMeses,
        secuencia,
        fechaInicio: inicio,
        fechaVencimiento: calcularVencimiento(inicio, tarifa.duracionMeses),
        valor: tarifa.valor,
        valorRenovacion: tarifa.valor,
      });
    };

    /** Todo lo guardado, leído DIRECTAMENTE de las colecciones. */
    const volcado = async () =>
      JSON.stringify([
        await Client.collection.find({}).sort({ _id: 1 }).toArray(),
        await Membership.collection.find({}).sort({ _id: 1 }).toArray(),
      ]);

    /** El documento de un cliente tal como está guardado (el panel lo pide aparte). */
    const documentoGuardado = async (id) =>
      (await Client.collection.findOne({ _id: new mongoose.Types.ObjectId(id) }))
        .documento;

    it("muestra los datos guardados en MongoDB: nombre abreviado, estado, vencimiento, días, modalidad y valor; la cédula NO sale", async () => {
      const c = await cliente({
        nombre: "Juan Carlos Pérez Gómez",
        documento: CEDULA,
        telefono: "3001234567",
        email: "juan.perez@forja-prueba.test",
      });
      await mensualidad(c.id, { modalidad: "mensual", inicio: HOY });

      const res = await consultar(CEDULA);

      assert.equal(res.status, 200, res.text);
      assert.deepEqual(res.json(), {
        success: true,
        message: "Consulta realizada.",
        data: {
          cliente: { nombre: "Juan P." },
          mensualidad: {
            estado: "vigente",
            fechaVencimiento: "2027-04-09",
            diasRestantes: 30,
            modalidad: "mensual",
            modalidadNombre: "Mensual",
            valorRenovacion: 70000,
          },
        },
      });
      const todo = res.text + JSON.stringify(res.headers);
      for (let i = 0; i + 4 <= CEDULA.length; i++) {
        assert.ok(
          !todo.includes(CEDULA.slice(i, i + 4)),
          "sale un trozo de la cédula"
        );
      }
      for (const privado of [
        "3001234567",
        "juan.perez@forja-prueba.test",
        "Carlos",
        "Pérez",
        "Gómez",
        c.id,
        c.codigoCliente,
      ]) {
        assert.ok(!res.text.includes(privado), `la respuesta incluye «${privado}»`);
      }
    });

    it("el valor de renovación es la tarifa vigente: mensual $70.000, semestral $350.000, anual $700.000", async () => {
      const esperado = { mensual: 70000, semestral: 350000, anual: 700000 };
      for (const [modalidad, valor] of Object.entries(esperado)) {
        const c = await cliente();
        await mensualidad(c.id, { modalidad });

        const { data } = (await consultar(await documentoGuardado(c.id))).json();
        assert.equal(data.mensualidad.modalidad, modalidad);
        assert.equal(data.mensualidad.valorRenovacion, valor, modalidad);
      }
    });

    it("encuentra la cédula escrita con puntos o guiones; los ceros iniciales cuentan; un documento con letras también", async () => {
      const conCeros = await cliente({
        nombre: "Ana Ceros",
        documento: "0012345678",
      });
      await mensualidad(conCeros.id);
      const sinCeros = await cliente({
        nombre: "Beto Sinceros",
        documento: "12345678",
      });
      await mensualidad(sinCeros.id);
      const pasaporte = await cliente({
        nombre: "Caro Letras",
        documento: "AB123456",
      });
      await mensualidad(pasaporte.id);

      const nombre = async (cedula) =>
        (await consultar(cedula)).json().data?.cliente.nombre;
      assert.equal(await nombre("00.123.456-78"), "Ana C.");
      assert.equal(await nombre("12.345.678"), "Beto S.");
      assert.equal(await nombre("ab123456"), "Caro L.");
      assert.equal((await consultar("00123456780")).status, 404);
    });

    it("vigente, por vencer y vencida según la fecha de Colombia", async () => {
      const c = await cliente({ documento: CEDULA });
      await mensualidad(c.id, { inicio: HOY }); // vence 2027-04-09

      for (const [hoy, estado, dias] of [
        ["2027-04-03", "vigente", 6],
        ["2027-04-04", "por_vencer", 5],
        ["2027-04-09", "por_vencer", 0],
        ["2027-04-10", "vencida", -1],
      ]) {
        reloj.ahora = new Date(`${hoy}T15:00:00Z`);
        const { data } = (await consultar(CEDULA)).json();
        assert.deepEqual(
          [data.mensualidad.estado, data.mensualidad.diasRestantes],
          [estado, dias],
          hoy
        );
      }
    });

    it("no registrado, dígitos incorrectos, sin teléfono, inactivo y sin mensualidades dan LA MISMA respuesta", async () => {
      const activo = await cliente({
        nombre: "Ana Pérez",
        documento: "7000000101",
      });
      await mensualidad(activo.id);
      const inactivo = await cliente({
        nombre: "Beto Ríos",
        documento: "7000000102",
      });
      await mensualidad(inactivo.id);
      await clientes.actualizar(inactivo.id, { activo: false });
      await cliente({ nombre: "Caro Díaz", documento: "7000000103" });
      const sinTelefono = await cliente({
        nombre: "Dora Vega",
        documento: "7000000104",
        telefono: undefined,
      });
      await mensualidad(sinTelefono.id);

      assert.equal((await consultar("7000000101")).status, 200);

      const respuestas = [
        await consultar(CEDULA_NO_REGISTRADA),
        await consultarCon("7000000101", "0000"), // dígitos incorrectos
        await consultar("7000000102"),
        await consultar("7000000103"),
        await consultar("7000000104"), // sin teléfono
        await consultarCon("7000000104", "0000"),
      ];
      for (const res of respuestas) {
        assert.equal(res.status, 404, res.text);
        assert.equal(res.json().code, "LOOKUP_NOT_FOUND");
        assert.equal(res.json().message, MENSAJE_SIN_RESULTADO);
        assert.equal(res.text, respuestas[0].text);
        assert.equal(
          res.headers["content-length"],
          respuestas[0].headers["content-length"]
        );
      }
    });

    it("los 4 últimos dígitos del teléfono GUARDADO: con indicativo, con signos o cargado a mano", async () => {
      const conIndicativo = await cliente({
        documento: "7000000151",
        telefono: "+57 (310) 555-0042",
      });
      await mensualidad(conIndicativo.id);
      assert.equal(await documentoGuardado(conIndicativo.id), "7000000151");
      assert.equal(
        (await Client.collection.findOne({ documento: "7000000151" })).telefono,
        "573105550042",
        "el modelo guarda solo dígitos"
      );

      // Insertado a mano (sin pasar por el modelo): con signos, demasiado corto y vacío.
      const aMano = async (documento, telefono) => {
        const { insertedId } = await Client.collection.insertOne({
          nombre: "Cargado Mano",
          documento,
          codigoCliente: `FGMANO${documento.slice(-6)}`,
          activo: true,
          ...(telefono === undefined ? {} : { telefono }),
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        await mensualidad(String(insertedId));
      };
      await aMano("7000000152", "310 555 0043");
      await aMano("7000000153", "0044");
      await aMano("7000000154", "");

      assert.equal((await consultarCon("7000000151", "0042")).status, 200);
      assert.equal((await consultarCon("7000000151", "5550")).status, 404);
      assert.equal((await consultarCon("7000000152", "0043")).status, 200);
      assert.equal((await consultarCon("7000000153", "0044")).status, 404);
      for (const digitos of ["0000", "0044"]) {
        assert.equal((await consultarCon("7000000154", digitos)).status, 404);
      }
    });

    it("una cédula DUPLICADA (índice único quitado a mano) no devuelve a nadie: la misma respuesta", async () => {
      const c = await cliente({ documento: CEDULA });
      await mensualidad(c.id);
      assert.equal((await consultar(CEDULA)).status, 200);

      await Client.collection.dropIndex("documento_unico");
      try {
        await Client.collection.insertOne({
          nombre: "Duplicado Prueba",
          documento: CEDULA,
          codigoCliente: "FGDUPLICADO1",
          activo: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        const res = await consultar(CEDULA);
        const noRegistrada = await consultar(CEDULA_NO_REGISTRADA);
        assert.equal(res.status, 404, res.text);
        assert.equal(res.text, noRegistrada.text);
      } finally {
        await Client.collection.deleteMany({ documento: CEDULA });
        await Client.createIndexes();
      }
      const indices = (await Client.collection.indexes()).map((i) => i.name);
      assert.ok(indices.includes("documento_unico"), "el índice quedó restaurado");
    });

    it("muestra la ÚLTIMA mensualidad: la que termina más tarde, también si es una renovación anticipada", async () => {
      const c = await cliente({ documento: CEDULA });
      // Se registra primero la que termina más tarde (orden 1) y después una anterior (orden 2).
      await mensualidad(c.id, {
        modalidad: "anual",
        inicio: "2027-03-01",
        secuencia: 1,
      });
      await mensualidad(c.id, {
        modalidad: "mensual",
        inicio: "2027-01-01",
        secuencia: 2,
      });

      const { data } = (await consultar(CEDULA)).json();
      assert.equal(data.mensualidad.modalidad, "anual");
      assert.equal(data.mensualidad.fechaVencimiento, "2028-02-29");

      const otro = await cliente({ documento: "7000000201" });
      await mensualidad(otro.id, { inicio: "2027-03-01", secuencia: 1 }); // vence 03-31
      await mensualidad(otro.id, {
        modalidad: "semestral",
        inicio: "2027-04-01", // anticipada
        secuencia: 2,
      });
      const anticipada = (await consultar("7000000201")).json().data.mensualidad;
      assert.equal(anticipada.modalidad, "semestral");
      assert.equal(anticipada.estado, "vigente");
      assert.equal(anticipada.fechaVencimiento, "2027-09-30");
    });

    it("una mensualidad ANTERIOR a las modalidades usa su valor guardado y no inventa modalidad", async () => {
      const c = await cliente({ documento: CEDULA });
      await Membership.collection.insertOne({
        clienteId: new mongoose.Types.ObjectId(c.id),
        fechaInicio: "2027-02-01",
        fechaVencimiento: "2027-04-20",
        valor: 80000,
        valorRenovacion: 85000,
        createdAt: new Date("2027-02-01T00:00:00Z"),
        updatedAt: new Date("2027-02-01T00:00:00Z"),
      });

      const { data } = (await consultar(CEDULA)).json();
      assert.deepEqual(data.mensualidad, {
        estado: "vigente",
        fechaVencimiento: "2027-04-20",
        diasRestantes: 41,
        modalidad: null,
        modalidadNombre: null,
        valorRenovacion: 85000,
      });
    });

    it("TARIFA VIGENTE: una semestral guardada a $420.000 se muestra a $350.000 y el registro histórico queda intacto", async () => {
      const c = await cliente({ documento: CEDULA });
      await Membership.collection.insertOne({
        clienteId: new mongoose.Types.ObjectId(c.id),
        modalidad: "semestral",
        duracionMeses: 6,
        secuencia: 1,
        fechaInicio: "2027-03-01",
        fechaVencimiento: calcularVencimiento("2027-03-01", 6),
        valor: 420000,
        valorRenovacion: 420000,
        createdAt: new Date("2027-03-01T00:00:00Z"),
        updatedAt: new Date("2027-03-01T00:00:00Z"),
      });
      const antes = await volcado();

      const { data } = (await consultar(CEDULA)).json();

      assert.equal(data.mensualidad.valorRenovacion, 350000);
      assert.equal(
        await volcado(),
        antes,
        "la consulta cambió algo en la base de datos"
      );
      const guardada = await Membership.collection.findOne({});
      assert.deepEqual(
        [guardada.valor, guardada.valorRenovacion],
        [420000, 420000]
      );
    });

    it("es de SOLO LECTURA: tras éxitos, fallos y entradas hostiles, TODO lo guardado sigue idéntico", async () => {
      const activo = await cliente({ documento: "7000000301" });
      await mensualidad(activo.id);
      const inactivo = await cliente({ documento: "7000000302" });
      await mensualidad(inactivo.id);
      await clientes.actualizar(inactivo.id, { activo: false });
      await cliente({ documento: "7000000303" });
      const antes = await volcado();
      const cuenta = async () => [
        await Client.collection.countDocuments(),
        await Membership.collection.countDocuments(),
      ];
      const [nClientes, nMensualidades] = await cuenta();

      for (const cedula of [
        "7000000301",
        "7000000302",
        "7000000303",
        CEDULA_NO_REGISTRADA,
        "mal!",
        { $ne: null },
        { $regex: ".*" },
        ["7000000301"],
        "' || true || '",
      ]) {
        await consultar(cedula);
      }
      await consultarCon("7000000301", "0000");
      await enviar({ cedula: "7000000301", activo: false });

      assert.equal(await volcado(), antes);
      assert.deepEqual(await cuenta(), [nClientes, nMensualidades]);
    });

    it("las entradas hostiles (operadores NoSQL, expresiones, ids, campos antiguos) NO devuelven a ningún cliente", async () => {
      const c = await cliente({ documento: CEDULA });
      await mensualidad(c.id);

      const cuerpos = [
        { cedula: { $ne: null } },
        { cedula: { $gt: "" } },
        { cedula: { $regex: "^9" } },
        { cedula: { $in: [CEDULA] } },
        { cedula: [CEDULA] },
        { cedula: 9135792468 },
        { cedula: c.id },
        { cedula: ".*" },
        { cedula: '{"$ne":null}' },
        { documento: CEDULA },
        { codigoCliente: c.codigoCliente },
        { cedula: CEDULA, $where: "true" },
      ].map((cuerpo) => ({ ultimosDigitosTelefono: DIGITOS, ...cuerpo }));
      // Y los dígitos como operador o expresión, con el documento correcto.
      cuerpos.push(
        { cedula: CEDULA, ultimosDigitosTelefono: { $ne: null } },
        { cedula: CEDULA, ultimosDigitosTelefono: { $regex: ".*" } },
        { cedula: CEDULA, ultimosDigitosTelefono: ".*" },
        { cedula: CEDULA, ultimosDigitosTelefono: Number(DIGITOS) },
        { cedula: CEDULA }
      );
      for (const cuerpo of cuerpos) {
        const res = await enviar(cuerpo);
        assert.equal(res.status, 422, `${JSON.stringify(cuerpo)}: ${res.text}`);
        assert.ok(!res.text.includes(CEDULA));
        assert.ok(!res.text.includes("data"));
      }
      // El código de cliente, enviado como si fuera una cédula, no identifica a nadie.
      assert.equal((await consultar(c.codigoCliente)).status, 404);
    });

    it("se apoya en los índices: la cédula por «documento_unico», la última mensualidad por «cliente_ultima»", async () => {
      const c = await cliente({ documento: CEDULA });
      await mensualidad(c.id, { inicio: "2027-01-01", secuencia: 1 });
      await mensualidad(c.id, { inicio: "2027-02-01", secuencia: 2 });

      const porCedula = await Client.find({ documento: CEDULA })
        .select("nombre activo telefono")
        .limit(2)
        .explain("queryPlanner");
      const planCedula = JSON.stringify(porCedula.queryPlanner.winningPlan);
      assert.match(planCedula, /IXSCAN/);
      assert.match(planCedula, /documento_unico/);
      assert.doesNotMatch(planCedula, /COLLSCAN/);

      const ultima = await Membership.find({ clienteId: c.id })
        .sort({ fechaVencimiento: -1, fechaInicio: -1 })
        .limit(1)
        .explain("queryPlanner");
      const planUltima = JSON.stringify(ultima.queryPlanner.winningPlan);
      assert.match(planUltima, /cliente_ultima/);
      assert.doesNotMatch(planUltima, /COLLSCAN/);
      assert.doesNotMatch(planUltima, /"stage":"SORT"/);
    });

    it("límite real: 30 consultas por IP cada 15 minutos; la 31.ª recibe 429 con un mensaje claro", async () => {
      const c = await cliente({ documento: CEDULA });
      await mensualidad(c.id);

      for (let i = 1; i <= 30; i++) {
        const res = await consultar(CEDULA, servidorConLimite);
        assert.equal(res.status, 200, `consulta ${i}: ${res.text}`);
      }
      const bloqueada = await consultar(CEDULA, servidorConLimite);

      assert.equal(bloqueada.status, 429, bloqueada.text);
      assert.equal(bloqueada.json().code, "RATE_LIMITED");
      assert.match(bloqueada.json().message, /30 consultas cada 15 minutos/);
      assert.ok(Number(bloqueada.headers["retry-after"]) > 0);
      assert.ok(!bloqueada.text.includes(CEDULA));
    });

    it("consultas SIMULTÁNEAS de la misma cédula dan todas el mismo resultado", async () => {
      const c = await cliente({ documento: CEDULA });
      await mensualidad(c.id, { modalidad: "semestral" });
      const antes = await volcado();

      const respuestas = await Promise.all(
        Array.from({ length: 25 }, () => consultar(CEDULA))
      );

      for (const res of respuestas) assert.equal(res.status, 200, res.text);
      assert.equal(new Set(respuestas.map((r) => r.text)).size, 1);
      assert.equal(await volcado(), antes);
    });

    it("con MongoDB desconectado de verdad responde 503 sin detalles; al reconectar vuelve a funcionar", async () => {
      const c = await cliente({ documento: CEDULA });
      await mensualidad(c.id);
      // Aquí NO se simula el estado: la aplicación mira la conexión real de Mongoose.
      const real = await serve(
        createApp({
          config: loadConfig(TEST_ENV),
          publica: createPublicServices({ ahora: () => reloj.ahora }),
        })
      );
      try {
        assert.equal((await consultar(CEDULA, real)).status, 200);

        await disconnectDatabase();
        const sin = await consultar(CEDULA, real);
        assert.equal(sin.status, 503, sin.text);
        assert.equal(sin.json().code, "DATABASE_UNAVAILABLE");
        assert.ok(!sin.text.includes(CEDULA));
        assert.ok(!/mongo|127\.0\.0\.1/i.test(sin.text), sin.text);

        await connectDatabase(base.uri);
        assert.equal((await consultar(CEDULA, real)).status, 200);
      } finally {
        await connectDatabase(base.uri);
        await real.close();
      }
    });
  }
);
