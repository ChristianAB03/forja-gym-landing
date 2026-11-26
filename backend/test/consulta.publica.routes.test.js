import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import mongoose from "../src/config/mongoose.js";
import { MENSAJE_SIN_RESULTADO } from "../src/controllers/consultaPublica.controller.js";
import { formatearCodigoCliente } from "../src/utils/codigoCliente.js";
import { calcularVencimiento } from "../src/utils/dateUtils.js";
import {
  JSON_HEADERS,
  crearCliente as crearClientePorElPanel,
  montarPanel,
  registrarMensualidad,
  renovarMensualidad,
} from "./panel.helpers.js";

/*
 * La CONSULTA PÚBLICA de mensualidad por documento + últimos 4 dígitos del
 * teléfono, por HTTP: la aplicación Express REAL (createApp) con repositorios EN
 * MEMORIA que cumplen el contrato de los reales. Los datos son inventados
 * (clientes de prueba); no hay MongoDB. La misma consulta contra un MongoDB real
 * se prueba en test/mongo/consulta.mongo.test.js.
 */

const RUTA = "/api/public/consulta-mensualidad";
const ORIGEN = "http://localhost:5173";
const CEDULA_NO_REGISTRADA = "9999999999";
// Cifras que no coinciden con ninguna fecha ni importe: así se puede comprobar que
// la cédula no sale NI A TROZOS en las respuestas.
const CEDULA = "9135792468";
const TELEFONO = "3001234567";
const DIGITOS = "4567";

/** Todos los clientes de estas pruebas tienen teléfono salvo que se indique otra cosa. */
const crearCliente = (ctx, datos = {}) =>
  crearClientePorElPanel(ctx, { telefono: TELEFONO, ...datos });

const consultar = (ctx, cedula, headers = {}, digitos = DIGITOS) =>
  ctx.anonimo("POST", RUTA, { cedula, ultimosDigitosTelefono: digitos }, headers);

const consultarCon = (ctx, cedula, digitos) => consultar(ctx, cedula, {}, digitos);

/** Una solicitud con el cuerpo TAL CUAL (para JSON roto, texto o tipos raros). */
const enviarCrudo = (ctx, cuerpo, headers = JSON_HEADERS) =>
  ctx.app.request(RUTA, {
    method: "POST",
    headers: { ...headers, "Content-Length": Buffer.byteLength(cuerpo) },
    body: cuerpo,
  });

/** Todos los trozos de 4 cifras seguidas de la cédula (lo mínimo que la delataría). */
const trozos = (cedula) =>
  Array.from({ length: cedula.length - 3 }, (_, i) => cedula.slice(i, i + 4));

function errorEstandar(res, status, code) {
  assert.equal(res.status, status, res.text);
  assert.match(res.headers["content-type"], /application\/json/);
  const cuerpo = res.json();
  assert.equal(cuerpo.success, false);
  assert.equal(cuerpo.code, code);
  assert.ok(typeof cuerpo.message === "string" && cuerpo.message.length > 0);
  for (const clave of Object.keys(cuerpo)) {
    assert.ok(
      ["code", "message", "success", "details"].includes(clave),
      `clave inesperada: ${clave}`
    );
  }
  return cuerpo;
}

/** Cabeceras que deben ser idénticas entre respuestas «iguales» (sin la hora ni el contador de límite). */
const cabecerasComparables = (res) =>
  Object.fromEntries(
    Object.entries(res.headers).filter(
      ([clave]) => clave !== "date" && !clave.startsWith("ratelimit")
    )
  );

/** Inserta una mensualidad como las de antes de las modalidades (sin modalidad ni orden). */
function insertarAnterior(ctx, clienteId, datos) {
  const id = String(new mongoose.Types.ObjectId());
  ctx.repos.almacen.mensualidades.set(id, {
    id,
    clienteId,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    ...datos,
  });
  return id;
}

/** Un segundo cliente con el MISMO documento, saltándose la unicidad (datos corruptos). */
function duplicarDocumento(ctx, documento) {
  const id = String(new mongoose.Types.ObjectId());
  ctx.repos.almacen.clientes.set(id, {
    id,
    nombre: "Duplicado Prueba",
    documento,
    codigoCliente: "FGDUPLICADO1",
    activo: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

const instantanea = (ctx) =>
  JSON.stringify([
    [...ctx.repos.almacen.clientes.entries()],
    [...ctx.repos.almacen.mensualidades.entries()],
  ]);

const consultasHechas = (ctx) =>
  ctx.repos.llamadas.filter(([nombre]) =>
    [
      "clientes.buscarParaConsultaPublica",
      "mensualidades.ultimaDeCliente",
    ].includes(nombre)
  );

describe("Consulta pública: una consulta correcta (documento + 4 dígitos)", () => {
  let ctx;
  afterEach(async () => {
    await ctx?.cerrar();
    ctx = undefined;
  });

  it("devuelve el nombre abreviado, el estado, el vencimiento, los días, la modalidad y el valor — y NADA más", async () => {
    ctx = await montarPanel();
    const cliente = await crearCliente(ctx, {
      nombre: "Juan Carlos Pérez Gómez",
      documento: CEDULA,
      telefono: "3001234567",
      email: "juan.perez@forja-prueba.test",
    });
    await registrarMensualidad(ctx, cliente.id, "mensual"); // 10 mar → 9 abr

    const res = await consultar(ctx, CEDULA);

    assert.equal(res.status, 200, res.text);
    assert.match(res.headers["content-type"], /application\/json/);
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

    // La cédula no sale: ni entera, ni a trozos, ni en una cabecera.
    const todo = res.text + JSON.stringify(res.headers);
    assert.ok(!todo.includes(CEDULA), "la respuesta repite la cédula");
    for (const trozo of trozos(CEDULA)) {
      assert.ok(!todo.includes(trozo), `la respuesta incluye «${trozo}»`);
    }
    // Nada más de lo privado, ni en un campo ni escondido en otro.
    for (const privado of [
      "3001234567", // teléfono
      DIGITOS, // ni siquiera los 4 dígitos que se enviaron
      "telefono",
      "juan.perez@forja-prueba.test", // correo
      "Carlos",
      "Pérez",
      "Gómez", // el nombre completo
      cliente.id,
      cliente.codigoCliente,
      formatearCodigoCliente(cliente.codigoCliente),
      "documento",
      "cedula",
      "createdAt",
      "updatedAt",
      "activo",
      "secuencia",
      "historial",
    ]) {
      assert.ok(!res.text.includes(privado), `la respuesta incluye «${privado}»`);
    }
  });

  it("nunca se cachea: Cache-Control: no-store", async () => {
    ctx = await montarPanel();
    const cliente = await crearCliente(ctx, { documento: CEDULA });
    await registrarMensualidad(ctx, cliente.id);

    const res = await consultar(ctx, CEDULA);
    assert.match(res.headers["cache-control"], /no-store/);
  });

  it("acepta la cédula escrita con puntos, guiones o espacios, como la guarda el sistema", async () => {
    ctx = await montarPanel();
    const cliente = await crearCliente(ctx, { documento: "1.012.345.678" });
    await registrarMensualidad(ctx, cliente.id);

    const referencia = (await consultar(ctx, "1012345678")).json();
    assert.equal(referencia.success, true);
    for (const variante of [
      "1.012.345.678",
      "1 012 345 678",
      "1-012-345-678",
      "  1012345678  ",
    ]) {
      const res = await consultar(ctx, variante);
      assert.equal(res.status, 200, `«${variante}»: ${res.text}`);
      assert.deepEqual(res.json(), referencia, variante);
    }
  });

  it("los ceros iniciales cuentan, y un documento con letras (pasaporte) también se consulta", async () => {
    ctx = await montarPanel();
    const conCeros = await crearCliente(ctx, {
      nombre: "Ana Ceros",
      documento: "0012345678",
    });
    await registrarMensualidad(ctx, conCeros.id, "anual");
    const sinCeros = await crearCliente(ctx, {
      nombre: "Beto Sinceros",
      documento: "12345678",
    });
    await registrarMensualidad(ctx, sinCeros.id, "mensual");
    const pasaporte = await crearCliente(ctx, {
      nombre: "Caro Letras",
      documento: "AB123456",
    });
    await registrarMensualidad(ctx, pasaporte.id, "semestral");

    const nombre = async (cedula) =>
      (await consultar(ctx, cedula)).json().data?.cliente.nombre;
    assert.equal(await nombre("0012345678"), "Ana C.");
    assert.equal(await nombre("12345678"), "Beto S.");
    assert.equal(await nombre("ab123456"), "Caro L.");
  });

  it("el valor de renovación es la tarifa de la modalidad: mensual $70.000, semestral $350.000, anual $700.000", async () => {
    ctx = await montarPanel();
    const esperado = {
      mensual: ["Mensual", 70000],
      semestral: ["Semestral", 350000],
      anual: ["Anual", 700000],
    };

    let documento = 1000000000;
    for (const [modalidad, [nombre, valor]] of Object.entries(esperado)) {
      const cedula = String(++documento);
      const cliente = await crearCliente(ctx, { documento: cedula });
      await registrarMensualidad(ctx, cliente.id, modalidad);

      const { data } = (await consultar(ctx, cedula)).json();
      assert.deepEqual(
        [data.mensualidad.modalidad, data.mensualidad.modalidadNombre],
        [modalidad, nombre]
      );
      assert.equal(data.mensualidad.valorRenovacion, valor, modalidad);
    }
  });

  it("vigente, por vencer y vencida: lo calcula el servidor con la fecha de Bogotá, con los límites exactos", async () => {
    ctx = await montarPanel();
    const cliente = await crearCliente(ctx, { documento: CEDULA });
    await registrarMensualidad(ctx, cliente.id, "mensual"); // vence el 9 de abril

    const casos = [
      // [hoy en UTC, estado, días]
      ["2027-03-10", "15:00:00", "vigente", 30],
      ["2027-04-03", "15:00:00", "vigente", 6],
      ["2027-04-04", "15:00:00", "por_vencer", 5],
      ["2027-04-08", "15:00:00", "por_vencer", 1],
      ["2027-04-09", "15:00:00", "por_vencer", 0], // el día del vencimiento aún vale
      ["2027-04-10", "15:00:00", "vencida", -1],
      ["2027-05-09", "15:00:00", "vencida", -30],
      // 23:59:59 del 9 en Bogotá (04:59:59Z del 10) sigue siendo el 9…
      ["2027-04-10", "04:59:59", "por_vencer", 0],
      // …y a las 00:00 del 10 en Bogotá (05:00:00Z) ya venció.
      ["2027-04-10", "05:00:00", "vencida", -1],
    ];
    for (const [fecha, hora, estado, dias] of casos) {
      ctx.fijarHoy(fecha, hora);
      const { data } = (await consultar(ctx, CEDULA)).json();
      assert.deepEqual(
        [data.mensualidad.estado, data.mensualidad.diasRestantes],
        [estado, dias],
        `${fecha}T${hora}Z`
      );
      assert.equal(data.mensualidad.fechaVencimiento, "2027-04-09");
    }
  });

  it("con renovaciones históricas muestra la ÚLTIMA mensualidad, sin rastro de las anteriores", async () => {
    ctx = await montarPanel();
    const cliente = await crearCliente(ctx, {
      nombre: "Luis Fernando Mora Ríos",
      documento: CEDULA,
    });
    await registrarMensualidad(ctx, cliente.id, "mensual");
    ctx.fijarHoy("2027-04-09");
    await renovarMensualidad(ctx, cliente.id, "mensual");
    ctx.fijarHoy("2027-05-09");
    const ultima = (await renovarMensualidad(ctx, cliente.id, "anual")).mensualidad;

    const res = await consultar(ctx, CEDULA);
    const { data } = res.json();
    assert.equal(data.mensualidad.fechaVencimiento, ultima.fechaVencimiento);
    assert.equal(data.mensualidad.modalidad, "anual");
    assert.equal(data.mensualidad.valorRenovacion, 700000);
    // Solo existe UNA mensualidad en la respuesta.
    assert.ok(!Array.isArray(data.mensualidad));
    assert.equal(Object.keys(data).length, 2);
  });

  it("con una renovación ANTICIPADA muestra la última registrada, aunque la anterior siga vigente", async () => {
    ctx = await montarPanel();
    const cliente = await crearCliente(ctx, { documento: CEDULA });
    const primera = (await registrarMensualidad(ctx, cliente.id, "mensual"))
      .mensualidad;
    const anticipada = (await renovarMensualidad(ctx, cliente.id, "semestral"))
      .mensualidad;
    assert.ok(anticipada.fechaInicio > primera.fechaInicio);
    assert.ok(anticipada.fechaInicio > "2027-03-10", "empieza en el futuro");

    const { data } = (await consultar(ctx, CEDULA)).json();
    assert.equal(data.mensualidad.fechaVencimiento, anticipada.fechaVencimiento);
    assert.equal(data.mensualidad.modalidad, "semestral");
    assert.equal(data.mensualidad.estado, "vigente");
    assert.equal(data.mensualidad.valorRenovacion, 350000);
    assert.ok(data.mensualidad.diasRestantes > 30);
  });

  it("una mensualidad anterior a las modalidades usa el valor de renovación GUARDADO y no inventa una modalidad", async () => {
    ctx = await montarPanel();
    const cliente = await crearCliente(ctx, { documento: CEDULA });
    insertarAnterior(ctx, cliente.id, {
      fechaInicio: "2027-02-01",
      fechaVencimiento: "2027-04-20",
      valor: 80000,
      valorRenovacion: 85000,
    });

    const { data } = (await consultar(ctx, CEDULA)).json();
    assert.deepEqual(data.mensualidad, {
      estado: "vigente",
      fechaVencimiento: "2027-04-20",
      diasRestantes: 41,
      modalidad: null,
      modalidadNombre: null,
      valorRenovacion: 85000,
    });
  });

  it("si una mensualidad anterior no tiene un valor de renovación válido, no se muestra ninguno (nunca se inventa un precio)", async () => {
    ctx = await montarPanel();
    let documento = 1000000000;
    for (const invalido of [0, -5, 1.5, "85000", null, undefined, NaN]) {
      const cedula = String(++documento);
      const cliente = await crearCliente(ctx, { documento: cedula });
      insertarAnterior(ctx, cliente.id, {
        fechaInicio: "2027-02-01",
        fechaVencimiento: "2027-04-20",
        valor: 80000,
        valorRenovacion: invalido,
      });

      const res = await consultar(ctx, cedula);
      assert.equal(res.status, 200, String(invalido));
      assert.equal(res.json().data.mensualidad.valorRenovacion, null);
    }
  });

  it("TARIFA VIGENTE: una mensualidad semestral guardada con el importe antiguo ($420.000) muestra $350.000, y el registro histórico no se toca", async () => {
    ctx = await montarPanel();
    const cliente = await crearCliente(ctx, { documento: CEDULA });
    insertarAnterior(ctx, cliente.id, {
      modalidad: "semestral",
      duracionMeses: 6,
      secuencia: 1,
      fechaInicio: "2027-03-01",
      fechaVencimiento: calcularVencimiento("2027-03-01", 6),
      valor: 420000,
      valorRenovacion: 420000,
    });
    const antes = instantanea(ctx);

    const { data } = (await consultar(ctx, CEDULA)).json();

    assert.equal(data.mensualidad.valorRenovacion, 350000);
    assert.equal(
      instantanea(ctx),
      antes,
      "la consulta no modificó ningún registro"
    );
    const [guardada] = [...ctx.repos.almacen.mensualidades.values()];
    assert.deepEqual([guardada.valor, guardada.valorRenovacion], [420000, 420000]);
  });

  it("es de SOLO LECTURA: ninguna consulta escribe ni cambia un registro", async () => {
    ctx = await montarPanel();
    const activo = await crearCliente(ctx, { documento: "1000000001" });
    await registrarMensualidad(ctx, activo.id);
    const inactivo = await crearCliente(ctx, { documento: "1000000002" });
    await registrarMensualidad(ctx, inactivo.id);
    await ctx.api.patch(`/api/admin/clientes/${inactivo.id}/estado`, {
      activo: false,
    });
    await crearCliente(ctx, { documento: "1000000003" });

    const antes = instantanea(ctx);
    const llamadasAntes = ctx.repos.llamadas.length;
    for (const cedula of [
      "1000000001",
      "1000000002",
      "1000000003",
      CEDULA_NO_REGISTRADA,
      "no-es-una-cedula!",
    ]) {
      await consultar(ctx, cedula);
    }
    await consultarCon(ctx, "1000000001", "0000");

    assert.equal(instantanea(ctx), antes);
    const nuevas = ctx.repos.llamadas.slice(llamadasAntes).map(([n]) => n);
    assert.ok(nuevas.length > 0);
    for (const nombre of nuevas) {
      assert.match(
        nombre,
        /^(clientes\.buscarParaConsultaPublica|mensualidades\.ultimaDeCliente)$/,
        `la consulta pública usó «${nombre}»`
      );
    }
  });
});

describe("Consulta pública: sin resultado (una única respuesta para no decir si un documento está registrado)", () => {
  let ctx;
  afterEach(async () => {
    await ctx?.cerrar();
    ctx = undefined;
  });

  /**
   * Un cliente activo con mensualidad, uno inactivo con mensualidad, uno activo
   * sin ninguna y uno activo con mensualidad pero SIN teléfono.
   */
  async function prepararCasos() {
    const activo = await crearCliente(ctx, {
      nombre: "Ana Pérez",
      documento: "7000000001",
    });
    await registrarMensualidad(ctx, activo.id);
    const inactivo = await crearCliente(ctx, {
      nombre: "Beto Ríos",
      documento: "7000000002",
    });
    await registrarMensualidad(ctx, inactivo.id);
    await ctx.api.patch(`/api/admin/clientes/${inactivo.id}/estado`, {
      activo: false,
    });
    const sinMensualidad = await crearCliente(ctx, {
      nombre: "Caro Díaz",
      documento: "7000000003",
    });
    const sinTelefono = await crearCliente(ctx, {
      nombre: "Dora Vega",
      documento: "7000000004",
      telefono: undefined,
    });
    await registrarMensualidad(ctx, sinTelefono.id);
    return { activo, inactivo, sinMensualidad, sinTelefono };
  }

  it("no registrado, dígitos incorrectos, sin teléfono, inactivo y sin mensualidades reciben EXACTAMENTE la misma respuesta", async () => {
    ctx = await montarPanel();
    await prepararCasos();

    const control = await consultar(ctx, "7000000001");
    assert.equal(control.status, 200, "con sus datos correctos sí se ve");

    const noRegistrado = await consultar(ctx, CEDULA_NO_REGISTRADA);
    const otros = [
      await consultarCon(ctx, "7000000001", "0000"), // dígitos incorrectos
      await consultar(ctx, "7000000002"), // inactivo
      await consultar(ctx, "7000000003"), // sin mensualidades
      await consultar(ctx, "7000000004"), // sin teléfono
    ];

    for (const res of [noRegistrado, ...otros]) {
      const cuerpo = errorEstandar(res, 404, "LOOKUP_NOT_FOUND");
      assert.equal(cuerpo.message, MENSAJE_SIN_RESULTADO);
      assert.equal(cuerpo.details, undefined);
    }
    // Mismo estado, mismo cuerpo (byte a byte) y mismas cabeceras.
    for (const res of otros) {
      assert.equal(res.text, noRegistrado.text);
      assert.deepEqual(
        cabecerasComparables(res),
        cabecerasComparables(noRegistrado)
      );
    }
  });

  it("cédula correcta y teléfono incorrecto: nada, aunque se acierten 3 cifras o las PRIMERAS 4", async () => {
    ctx = await montarPanel();
    await prepararCasos(); // el teléfono de todos es 3001234567

    for (const digitos of ["4568", "4560", "3456", "3001", "0000", "7654"]) {
      const res = await consultarCon(ctx, "7000000001", digitos);
      errorEstandar(res, 404, "LOOKUP_NOT_FOUND");
      assert.ok(!res.text.includes("Ana"), digitos);
    }
    assert.equal((await consultarCon(ctx, "7000000001", "4567")).status, 200);
  });

  it("sin teléfono registrado NINGUNA combinación muestra nada; al registrarlo puede consultar y al borrarlo deja de poder", async () => {
    ctx = await montarPanel();
    const { sinTelefono } = await prepararCasos();
    const editar = (telefono) =>
      ctx.api.patch(`/api/admin/clientes/${sinTelefono.id}`, { telefono });

    for (const digitos of ["0000", "4567", "1234", "9999"]) {
      errorEstandar(
        await consultarCon(ctx, "7000000004", digitos),
        404,
        "LOOKUP_NOT_FOUND"
      );
    }

    assert.equal((await editar("+57 (310) 555-0042")).status, 200);
    const res = await consultarCon(ctx, "7000000004", "0042");
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json().data.cliente.nombre, "Dora V.");

    assert.equal((await editar("")).status, 200);
    errorEstandar(
      await consultarCon(ctx, "7000000004", "0042"),
      404,
      "LOOKUP_NOT_FOUND"
    );
  });

  it("un teléfono cargado a mano que no cumple la regla (demasiado corto) no sirve para identificar", async () => {
    ctx = await montarPanel();
    const { activo } = await prepararCasos();
    ctx.repos.almacen.clientes.get(activo.id).telefono = "4567";

    errorEstandar(await consultar(ctx, "7000000001"), 404, "LOOKUP_NOT_FOUND");
  });

  it("si cambia el teléfono en el panel, los dígitos antiguos dejan de servir", async () => {
    ctx = await montarPanel();
    const { activo } = await prepararCasos();
    await ctx.api.patch(`/api/admin/clientes/${activo.id}`, {
      telefono: "3109876543",
    });

    errorEstandar(await consultar(ctx, "7000000001"), 404, "LOOKUP_NOT_FOUND");
    assert.equal((await consultarCon(ctx, "7000000001", "6543")).status, 200);
  });

  it("una cédula repetida en la base (ambigua) tampoco devuelve a nadie: la misma respuesta", async () => {
    ctx = await montarPanel();
    await prepararCasos();
    duplicarDocumento(ctx, "7000000001"); // la del cliente activo con mensualidad

    const ambigua = await consultar(ctx, "7000000001");
    const noRegistrada = await consultar(ctx, CEDULA_NO_REGISTRADA);

    errorEstandar(ambigua, 404, "LOOKUP_NOT_FOUND");
    assert.equal(ambigua.text, noRegistrada.text);
  });

  it("el panel sigue impidiendo registrar dos clientes con la misma cédula, escrita de otra forma incluso", async () => {
    ctx = await montarPanel();
    await crearCliente(ctx, { documento: "7000000009" });

    const res = await ctx.api.post("/api/admin/clientes", {
      nombre: "Otra Persona",
      documento: "7.000.000.009",
    });
    assert.equal(res.status, 409, res.text);
  });

  it("la respuesta no repite la cédula ni dice nada que distinga los casos (nombre, «inactivo», «sin mensualidad»…)", async () => {
    ctx = await montarPanel();
    await prepararCasos();

    for (const cedula of [
      "7000000002",
      "7000000003",
      "7000000004",
      CEDULA_NO_REGISTRADA,
    ]) {
      const { text } = await consultar(ctx, cedula);
      for (const prohibido of [
        cedula,
        DIGITOS,
        "Beto",
        "Caro",
        "Dora",
        "Ríos",
        "Díaz",
        "Vega",
        "inactiv",
        "baja",
        "no tiene",
        "sin teléfono",
        "no coincide",
        "incorrect",
        "sin mensualidad",
        "no registrad",
        "no existe",
      ]) {
        assert.ok(
          !text.toLowerCase().includes(prohibido.toLowerCase()),
          `la respuesta incluye «${prohibido}»: ${text}`
        );
      }
    }
  });

  it("cada caso hace las mismas DOS consultas a la base, y nunca lee la mensualidad de quien no superó la comprobación", async () => {
    ctx = await montarPanel();
    const { activo } = await prepararCasos();

    const medir = async (cedula, digitos = DIGITOS) => {
      const antes = consultasHechas(ctx).length;
      await consultarCon(ctx, cedula, digitos);
      return consultasHechas(ctx).slice(antes);
    };

    const delActivo = await medir("7000000001");
    const noRegistrado = await medir(CEDULA_NO_REGISTRADA);
    const conDigitosMalos = await medir("7000000001", "0000");
    const deInactivo = await medir("7000000002");
    const deSinMensualidad = await medir("7000000003");
    const deSinTelefono = await medir("7000000004");

    for (const llamadas of [
      delActivo,
      noRegistrado,
      conDigitosMalos,
      deInactivo,
      deSinMensualidad,
      deSinTelefono,
    ]) {
      assert.deepEqual(
        llamadas.map(([nombre]) => nombre),
        ["clientes.buscarParaConsultaPublica", "mensualidades.ultimaDeCliente"]
      );
    }
    assert.equal(delActivo[1][1], activo.id);
    for (const llamadas of [
      noRegistrado,
      conDigitosMalos,
      deInactivo,
      deSinTelefono,
    ]) {
      assert.equal(llamadas[1][1], "0".repeat(24), "se usa un id que no existe");
    }
  });

  it("al reactivar a un cliente inactivo vuelve a ver su mensualidad", async () => {
    ctx = await montarPanel();
    const { inactivo } = await prepararCasos();
    assert.equal((await consultar(ctx, "7000000002")).status, 404);

    await ctx.api.patch(`/api/admin/clientes/${inactivo.id}/estado`, {
      activo: true,
    });
    const res = await consultar(ctx, "7000000002");
    assert.equal(res.status, 200);
    assert.equal(res.json().data.cliente.nombre, "Beto R.");
  });

  it("el código de cliente ya NO sirve para consultar", async () => {
    ctx = await montarPanel();
    const { activo } = await prepararCasos();
    const noRegistrada = await consultar(ctx, CEDULA_NO_REGISTRADA);

    // Como si fuera una cédula: es solo un documento que nadie tiene.
    for (const codigo of [
      activo.codigoCliente,
      formatearCodigoCliente(activo.codigoCliente),
    ]) {
      const res = await consultar(ctx, codigo);
      errorEstandar(res, 404, "LOOKUP_NOT_FOUND");
      assert.equal(res.text, noRegistrada.text);
    }
    // Con el campo antiguo: se rechaza como cualquier campo desconocido.
    errorEstandar(
      await ctx.anonimo("POST", RUTA, { codigoCliente: activo.codigoCliente }),
      422,
      "VALIDATION_ERROR"
    );
  });

  it("una ruta pública que no existe responde con el 404 general (NOT_FOUND), no con el de la consulta", async () => {
    ctx = await montarPanel();
    const res = await ctx.anonimo("POST", "/api/public/clientes", {
      cedula: CEDULA_NO_REGISTRADA,
    });
    errorEstandar(res, 404, "NOT_FOUND");
  });
});

describe("Consulta pública: validación y entradas hostiles", () => {
  let ctx;
  afterEach(async () => {
    await ctx?.cerrar();
    ctx = undefined;
  });

  async function conUnCliente() {
    ctx = await montarPanel();
    const cliente = await crearCliente(ctx, { documento: CEDULA });
    await registrarMensualidad(ctx, cliente.id);
    return cliente;
  }

  it("cédula vacía o mal formada: 422, sin repetirla y sin consultar la base de datos", async () => {
    await conUnCliente();
    const antes = consultasHechas(ctx).length;

    const malas = [
      "",
      "   ",
      "1",
      "1234",
      "9".repeat(21),
      "9".repeat(500),
      "91357*92468",
      "91357$92468",
      "9135792468'; DROP TABLE clientes; --",
      "9135792468\u0000",
      "91357\t92468",
      "9,135,792,468",
      "😀😀😀😀😀",
    ];
    for (const mala of malas) {
      const res = await consultar(ctx, mala);
      const cuerpo = errorEstandar(res, 422, "VALIDATION_ERROR");
      assert.equal(cuerpo.details[0].campo, "cedula");
      if (mala.trim().length >= 3) {
        assert.ok(!res.text.includes(mala.trim()), `repite «${mala}»`);
      }
    }
    assert.equal(consultasHechas(ctx).length, antes, "se tocó la base de datos");
  });

  it("solo admite TEXTO: un número, un objeto con operadores, un arreglo, un booleano o null dan 422", async () => {
    await conUnCliente();
    const antes = consultasHechas(ctx).length;

    for (const mala of [
      Number(CEDULA),
      { $ne: null },
      { $gt: "" },
      { $regex: "^9" },
      { $in: [CEDULA] },
      [CEDULA],
      true,
      null,
    ]) {
      const res = await consultar(ctx, mala);
      errorEstandar(res, 422, "VALIDATION_ERROR");
      assert.ok(!res.text.includes(CEDULA));
    }
    assert.equal(consultasHechas(ctx).length, antes);
  });

  it("rechaza cualquier campo de más (un id, el código, operadores…) sin repetir su nombre ni su valor", async () => {
    const cliente = await conUnCliente();
    const antes = consultasHechas(ctx).length;

    const cuerpos = [
      { cedula: CEDULA, id: cliente.id },
      { cedula: CEDULA, clienteId: cliente.id },
      { cedula: CEDULA, codigoCliente: cliente.codigoCliente },
      { cedula: CEDULA, activo: true },
      { cedula: CEDULA, $where: "1" },
      { cedula: CEDULA, otroCampoInventado: "x" },
      { documento: CEDULA }, // el campo se llama «cedula»
      { id: cliente.id },
      { _id: cliente.id },
    ];
    for (const cuerpo of cuerpos) {
      const res = await ctx.anonimo("POST", RUTA, cuerpo);
      errorEstandar(res, 422, "VALIDATION_ERROR");
      assert.ok(!res.text.includes(CEDULA), "repite la cédula");
      for (const [clave, valor] of Object.entries(cuerpo)) {
        if (clave === "cedula") continue;
        // La clave entre comillas (una subcadena corta como «id» está en «válidos»).
        assert.ok(!res.text.includes(`"${clave}"`), `repite el campo «${clave}»`);
        if (typeof valor === "string" && valor.length >= 4) {
          assert.ok(!res.text.includes(valor), `repite el valor de «${clave}»`);
        }
      }
    }

    // `__proto__` solo se puede enviar como texto JSON (JSON.stringify de un objeto lo omitiría).
    const conProto = await enviarCrudo(
      ctx,
      `{"cedula":"${CEDULA}","__proto__":{"admin":true}}`
    );
    errorEstandar(conProto, 422, "VALIDATION_ERROR");
    assert.ok(!conProto.text.includes("__proto__"));

    assert.equal(consultasHechas(ctx).length, antes);
  });

  it("un identificador de MongoDB NO sustituye a la cédula", async () => {
    const cliente = await conUnCliente();
    for (const sustituto of [cliente.id, "507f1f77bcf86cd799439011"]) {
      errorEstandar(await consultar(ctx, sustituto), 422, "VALIDATION_ERROR");
    }
  });

  it("la cédula no se acepta por la URL: con la cédula en la query y sin cuerpo da 422", async () => {
    await conUnCliente();
    const res = await ctx.app.request(`${RUTA}?cedula=${CEDULA}`, {
      method: "POST",
    });
    errorEstandar(res, 422, "VALIDATION_ERROR");
    assert.ok(!res.text.includes(CEDULA));
  });

  it("cuerpo ausente, JSON roto, de otro tipo, de un arreglo o demasiado grande", async () => {
    ctx = await montarPanel();

    errorEstandar(
      await ctx.app.request(RUTA, { method: "POST" }),
      422,
      "VALIDATION_ERROR"
    );
    const roto = await enviarCrudo(ctx, `{"cedula": "${CEDULA}"`);
    errorEstandar(roto, 400, "INVALID_JSON");
    assert.ok(!roto.text.includes(CEDULA));
    errorEstandar(
      await enviarCrudo(ctx, JSON.stringify({ cedula: CEDULA }), {
        "Content-Type": "text/plain",
      }),
      422,
      "VALIDATION_ERROR"
    );
    errorEstandar(
      await enviarCrudo(ctx, JSON.stringify([CEDULA])),
      422,
      "VALIDATION_ERROR"
    );
    errorEstandar(
      await enviarCrudo(ctx, JSON.stringify({ cedula: "9".repeat(11_000) })),
      413,
      "PAYLOAD_TOO_LARGE"
    );
  });

  it("solo admite POST: el resto de métodos reciben 405 con la cabecera Allow", async () => {
    ctx = await montarPanel();
    for (const metodo of ["GET", "HEAD", "PUT", "PATCH", "DELETE"]) {
      const res = await ctx.anonimo(metodo, RUTA);
      assert.equal(res.status, 405, metodo);
      assert.equal(res.headers.allow, "POST", metodo);
    }
  });
});

describe("Consulta pública: límite de consultas por IP", () => {
  let ctx;
  afterEach(async () => {
    await ctx?.cerrar();
    ctx = undefined;
  });

  // `undefined` anula el valor alto que ponen los ayudantes: vale el real (30 cada 15 minutos).
  const LIMITE_REAL = { PUBLIC_LOOKUP_RATE_LIMIT_MAX: undefined };

  const LIMITE = 30;
  const repetir = async (veces, accion) => {
    for (let i = 0; i < veces; i++) await accion(i);
  };

  it("por defecto: 30 consultas por IP cada 15 minutos", async () => {
    ctx = await montarPanel({ env: LIMITE_REAL });
    assert.deepEqual(ctx.app.config.publicLookupRateLimit, {
      windowMs: 15 * 60 * 1000,
      limit: 30,
    });
  });

  it("la consulta número 31 recibe 429 con un mensaje claro y el tiempo de espera, aunque la cédula sea correcta", async () => {
    ctx = await montarPanel({ env: LIMITE_REAL });
    const cliente = await crearCliente(ctx, { documento: CEDULA });
    await registrarMensualidad(ctx, cliente.id);

    await repetir(LIMITE, async (i) => {
      const res = await consultar(ctx, CEDULA);
      assert.equal(res.status, 200, `consulta ${i + 1}`);
    });

    const bloqueada = await consultar(ctx, CEDULA);
    const cuerpo = errorEstandar(bloqueada, 429, "RATE_LIMITED");
    assert.match(cuerpo.message, /30 consultas cada 15 minutos/);
    assert.match(cuerpo.message, /espera/i);
    const espera = Number(bloqueada.headers["retry-after"]);
    assert.ok(espera > 0 && espera <= 15 * 60, `Retry-After: ${espera}`);
    assert.ok(bloqueada.headers.ratelimit, "faltan las cabeceras RateLimit");
    assert.ok(!bloqueada.text.includes(CEDULA));
    assert.ok(
      !bloqueada.text.includes("data"),
      "una respuesta bloqueada no lleva datos"
    );

    // Sigue bloqueada mientras dure la ventana.
    assert.equal((await consultar(ctx, CEDULA)).status, 429);
  });

  it("cuentan TODAS las consultas, exitosas y fallidas: probar cédulas gasta cupo igual que acertar", async () => {
    ctx = await montarPanel({ env: LIMITE_REAL });
    const cliente = await crearCliente(ctx, { documento: CEDULA });
    await registrarMensualidad(ctx, cliente.id);

    // 12 sin resultado, 9 mal formadas, 8 con campos de más y 1 correcta: 30.
    await repetir(12, async () => {
      assert.equal((await consultar(ctx, CEDULA_NO_REGISTRADA)).status, 404);
    });
    await repetir(9, async () => {
      assert.equal((await consultar(ctx, "mal!")).status, 422);
    });
    await repetir(8, async () => {
      const res = await ctx.anonimo("POST", RUTA, { cedula: "12345", id: "1" });
      assert.equal(res.status, 422);
    });
    assert.equal((await consultar(ctx, CEDULA)).status, 200);

    assert.equal((await consultar(ctx, CEDULA)).status, 429);
  });

  it("probar dígitos contra una cédula gasta cupo: tras 30 intentos, ni los correctos entran", async () => {
    ctx = await montarPanel({ env: LIMITE_REAL });
    const cliente = await crearCliente(ctx, { documento: CEDULA });
    await registrarMensualidad(ctx, cliente.id);

    await repetir(LIMITE, async (i) => {
      const res = await consultarCon(ctx, CEDULA, String(1000 + i));
      assert.equal(res.status, 404, `intento ${i + 1}`);
    });

    errorEstandar(await consultar(ctx, CEDULA), 429, "RATE_LIMITED");
  });

  it("también gastan cupo las que ni se llegan a leer: JSON roto y cuerpo demasiado grande", async () => {
    ctx = await montarPanel({ env: LIMITE_REAL });
    const roto = () => enviarCrudo(ctx, `{"cedula": "${CEDULA}"`);
    const enorme = () =>
      enviarCrudo(ctx, JSON.stringify({ cedula: "9".repeat(11_000) }));

    await repetir(LIMITE / 2, async () => {
      errorEstandar(await roto(), 400, "INVALID_JSON");
      errorEstandar(await enorme(), 413, "PAYLOAD_TOO_LARGE");
    });

    errorEstandar(await consultar(ctx, CEDULA), 429, "RATE_LIMITED");
    // Agotado el cupo ni se lee el cuerpo: un JSON roto recibe 429, no 400.
    errorEstandar(await roto(), 429, "RATE_LIMITED");
  });

  it("también gastan cupo las que encuentran la base de datos caída", async () => {
    ctx = await montarPanel({ env: LIMITE_REAL, dbState: "disconnected" });

    await repetir(LIMITE, async () => {
      errorEstandar(await consultar(ctx, CEDULA), 503, "DATABASE_UNAVAILABLE");
    });

    errorEstandar(await consultar(ctx, CEDULA), 429, "RATE_LIMITED");
  });

  it("el límite se aplica ANTES de validar y de consultar la base de datos", async () => {
    ctx = await montarPanel({ env: LIMITE_REAL });
    await repetir(LIMITE, () => consultar(ctx, CEDULA_NO_REGISTRADA));
    const antes = ctx.repos.llamadas.length;

    errorEstandar(await consultar(ctx, CEDULA_NO_REGISTRADA), 429, "RATE_LIMITED");
    errorEstandar(await consultar(ctx, "mal!"), 429, "RATE_LIMITED");
    errorEstandar(await consultar(ctx, { $ne: null }), 429, "RATE_LIMITED");

    assert.equal(ctx.repos.llamadas.length, antes);
  });

  it("es por IP: quien agota su cupo no bloquea a otra IP, y falsificar X-Forwarded-For no lo esquiva", async () => {
    ctx = await montarPanel({ env: { ...LIMITE_REAL, TRUST_PROXY: "1" } });
    const desde = (ip) => ({ "X-Forwarded-For": ip });

    await repetir(LIMITE, async () => {
      const res = await consultar(ctx, CEDULA_NO_REGISTRADA, desde("203.0.113.7"));
      assert.equal(res.status, 404);
    });
    assert.equal(
      (await consultar(ctx, CEDULA_NO_REGISTRADA, desde("203.0.113.7"))).status,
      429
    );
    // Otra IP tiene su propio cupo.
    assert.equal(
      (await consultar(ctx, CEDULA_NO_REGISTRADA, desde("203.0.113.8"))).status,
      404
    );
    // Con un proxy de confianza solo cuenta la última IP: una cabecera inventada no ayuda.
    for (const falsa of ["198.51.100.1", "198.51.100.2"]) {
      const res = await consultar(
        ctx,
        CEDULA_NO_REGISTRADA,
        desde(`${falsa}, 203.0.113.7`)
      );
      assert.equal(res.status, 429, `X-Forwarded-For falsificado: ${falsa}`);
    }
  });

  it("la comprobación previa de CORS (OPTIONS) no gasta cupo", async () => {
    ctx = await montarPanel({ env: LIMITE_REAL });
    for (let i = 0; i < LIMITE + 5; i++) {
      const previa = await ctx.app.request(RUTA, {
        method: "OPTIONS",
        headers: {
          Origin: ORIGEN,
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "content-type",
        },
      });
      assert.equal(previa.status, 204);
    }
    await repetir(LIMITE, async (i) => {
      const res = await consultar(ctx, CEDULA_NO_REGISTRADA);
      assert.equal(res.status, 404, `${i + 1}`);
    });
    assert.equal((await consultar(ctx, CEDULA_NO_REGISTRADA)).status, 429);
  });

  it("es independiente del límite general y del de inicio de sesión (que no se debilitan)", async () => {
    ctx = await montarPanel({ env: LIMITE_REAL });
    await repetir(LIMITE + 1, () => consultar(ctx, CEDULA_NO_REGISTRADA));
    assert.equal((await consultar(ctx, CEDULA_NO_REGISTRADA)).status, 429);

    // Lo demás sigue funcionando para la misma IP.
    assert.equal((await ctx.app.request("/api/health")).status, 200);
    const login = await ctx.anonimo("POST", "/api/auth/login", {
      email: "nadie@forja-prueba.test",
      password: "una-clave-cualquiera",
    });
    assert.equal(login.status, 401, "el inicio de sesión no comparte el cupo");
  });

  it("el límite GENERAL de la API también cuenta las consultas públicas", async () => {
    ctx = await montarPanel({ env: { RATE_LIMIT_MAX: "5" } });
    for (let i = 0; i < 5; i++) {
      assert.equal((await consultar(ctx, CEDULA_NO_REGISTRADA)).status, 404);
    }
    errorEstandar(await consultar(ctx, CEDULA_NO_REGISTRADA), 429, "RATE_LIMITED");
  });

  it("la ventana se reinicia: pasado el tiempo se puede volver a consultar", async () => {
    ctx = await montarPanel({
      env: {
        PUBLIC_LOOKUP_RATE_LIMIT_MAX: "2",
        PUBLIC_LOOKUP_RATE_LIMIT_WINDOW_MS: "1000",
      },
    });
    assert.equal((await consultar(ctx, CEDULA_NO_REGISTRADA)).status, 404);
    assert.equal((await consultar(ctx, CEDULA_NO_REGISTRADA)).status, 404);
    const bloqueada = await consultar(ctx, CEDULA_NO_REGISTRADA);
    errorEstandar(bloqueada, 429, "RATE_LIMITED");
    assert.match(
      bloqueada.json().message,
      /2 consultas cada 1 minuto\b/,
      "el mensaje usa el singular"
    );

    await new Promise((resolver) => setTimeout(resolver, 1200));
    assert.equal((await consultar(ctx, CEDULA_NO_REGISTRADA)).status, 404);
  });
});

describe("Consulta pública: CORS, errores de MongoDB y registros", () => {
  let ctx;
  afterEach(async () => {
    await ctx?.cerrar();
    ctx = undefined;
    mock.restoreAll();
  });

  it("el frontend autorizado puede consultar: la comprobación previa se acepta y la respuesta lleva su origen", async () => {
    ctx = await montarPanel();
    const cliente = await crearCliente(ctx, { documento: CEDULA });
    await registrarMensualidad(ctx, cliente.id);

    const previa = await ctx.app.request(RUTA, {
      method: "OPTIONS",
      headers: {
        Origin: ORIGEN,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
      },
    });
    assert.equal(previa.status, 204);
    assert.equal(previa.headers["access-control-allow-origin"], ORIGEN);
    assert.match(previa.headers["access-control-allow-methods"], /POST/);
    assert.match(previa.headers["access-control-allow-headers"], /content-type/i);
    assert.equal(previa.headers["access-control-allow-credentials"], undefined);

    const res = await consultar(ctx, CEDULA, { Origin: ORIGEN });
    assert.equal(res.status, 200);
    assert.equal(res.headers["access-control-allow-origin"], ORIGEN);
    assert.notEqual(res.headers["access-control-allow-origin"], "*");
  });

  it("las cabeceras de seguridad (Helmet) siguen en la consulta pública", async () => {
    ctx = await montarPanel();
    const res = await consultar(ctx, CEDULA_NO_REGISTRADA);
    assert.equal(res.headers["x-content-type-options"], "nosniff");
    assert.ok(res.headers["content-security-policy"]);
    assert.ok(res.headers["strict-transport-security"]);
    assert.equal(res.headers["x-powered-by"], undefined);
  });

  it("un origen no autorizado recibe 403 sin cabeceras CORS y la consulta ni se ejecuta", async () => {
    ctx = await montarPanel();
    const antes = consultasHechas(ctx).length;

    const res = await consultar(ctx, CEDULA, {
      Origin: "https://sitio-malo.example",
    });
    errorEstandar(res, 403, "CORS_ORIGIN_DENIED");
    assert.equal(res.headers["access-control-allow-origin"], undefined);
    assert.equal(consultasHechas(ctx).length, antes);
  });

  it("sin conexión con MongoDB responde 503 genérico, sin detalles y sin consultar nada", async () => {
    ctx = await montarPanel({ dbState: "disconnected" });

    const res = await consultar(ctx, CEDULA);
    errorEstandar(res, 503, "DATABASE_UNAVAILABLE");
    assert.ok(!/mongo|cluster|uri/i.test(res.text), res.text);
    assert.ok(!res.text.includes(CEDULA));
    assert.equal(consultasHechas(ctx).length, 0);
  });

  for (const [fallido, metodo] of [
    ["la búsqueda del cliente", "buscarParaConsultaPublica"],
    ["la lectura de la mensualidad", "ultimaDeCliente"],
  ]) {
    it(`si falla ${fallido}: 500 genérico y el registro NO contiene la cédula, aunque el error de MongoDB la repita`, async () => {
      ctx = await montarPanel({ env: { NODE_ENV: "production" } });
      mock.method(console, "log", () => {});
      const error = mock.method(console, "error", () => {});
      const cliente = await crearCliente(ctx, { documento: CEDULA });
      await registrarMensualidad(ctx, cliente.id);

      const repositorio =
        metodo === "ultimaDeCliente" ? ctx.repos.mensualidades : ctx.repos.clientes;
      mock.method(repositorio, metodo, async () => {
        // Lo peor que podría pasar: un error del controlador que repite el filtro.
        const fallo = new Error(
          `MongoServerError en cluster0.secreto.mongodb.net: filter { documento: "${CEDULA}" }`
        );
        fallo.name = "MongoServerError";
        fallo.code = 13;
        throw fallo;
      });

      const res = await consultar(ctx, CEDULA);

      const cuerpo = errorEstandar(res, 500, "INTERNAL_ERROR");
      assert.equal(cuerpo.message, "Error interno del servidor.");
      assert.ok(!/mongo|cluster0|secreto/i.test(res.text));
      assert.ok(!res.text.includes(CEDULA));
      assert.equal(cuerpo.stack, undefined);

      const impreso = error.mock.calls.map((c) => c.arguments.join(" ")).join("\n");
      assert.match(
        impreso,
        /fallo al leer la base de datos: MongoServerError \(13\)/
      );
      assert.ok(!impreso.includes(CEDULA), impreso);
      assert.ok(!impreso.includes("secreto"));
    });
  }

  it("los registros del servidor solo dicen método, ruta y estado: ni la cédula ni el teléfono aparecen NUNCA", async () => {
    ctx = await montarPanel({
      env: { NODE_ENV: "production", PUBLIC_LOOKUP_RATE_LIMIT_MAX: "7" },
    });
    const salidas = ["log", "info", "warn", "error"].map((m) =>
      mock.method(console, m, () => {})
    );
    const cliente = await crearCliente(ctx, {
      nombre: "Juan Carlos Pérez Gómez",
      documento: CEDULA,
      telefono: "3157246809",
    });
    await registrarMensualidad(ctx, cliente.id);
    // Solo interesa lo que se registre a partir de aquí: las consultas públicas.
    for (const salida of salidas) salida.mock.resetCalls();

    await consultarCon(ctx, CEDULA, "6809"); // 200
    await consultarCon(ctx, "9.135.792.468", "6809"); // 200
    await consultarCon(ctx, "1111111111", "6809"); // 404
    await consultarCon(ctx, CEDULA, "7246"); // 404 (dígitos incorrectos)
    await consultarCon(ctx, `${CEDULA}!`, "6809"); // 422
    await enviarCrudo(ctx, `{"cedula": "${CEDULA}"`); // 400 (también gasta cupo)
    await consultarCon(ctx, CEDULA, "6809"); // 200
    await consultarCon(ctx, CEDULA, "6809"); // 429

    const impreso = salidas
      .flatMap((s) => s.mock.calls.map((c) => c.arguments.join(" ")))
      .join("\n");
    assert.match(impreso, /POST \/api\/public\/consulta-mensualidad 200/);
    assert.match(impreso, /POST \/api\/public\/consulta-mensualidad 404/);
    assert.match(impreso, /POST \/api\/public\/consulta-mensualidad 429/);
    // Se quitan las marcas de tiempo y las duraciones para que un «6809» casual no cuente.
    const sinHoras = impreso
      .replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, "")
      .replace(/\d+ms/g, "");
    for (const privado of [
      CEDULA,
      "9.135.792.468",
      ...trozos(CEDULA),
      "1111111111",
      "3157246809",
      "6809",
      "7246",
      "Pérez",
      "Juan",
      cliente.id,
    ]) {
      assert.ok(!sinHoras.includes(privado), `el registro contiene «${privado}»`);
    }
  });
});
