import assert from "node:assert/strict";
import { after, afterEach, before, describe, it } from "node:test";
import {
  ORDENES_DE_CLIENTES,
  ORDENES_DE_MENSUALIDADES,
} from "../../src/config/listados.js";
import mongoose from "../../src/config/mongoose.js";
import { obtenerTarifa } from "../../src/config/tarifas.js";
import { obtenerUltimaMembresia } from "../../src/services/membership.service.js";
import { esCodigoClienteValido } from "../../src/utils/codigoCliente.js";
import { interpretarBusqueda } from "../../src/utils/busqueda.js";
import {
  calcularVencimiento,
  sumarDias,
  sumarMeses,
} from "../../src/utils/dateUtils.js";
import { rangoDeVencimientoParaEstado } from "../../src/utils/membershipStatus.js";

/**
 * CONTRATO de los repositorios del panel. Se ejecuta contra:
 *   - las réplicas en memoria (test/fakes/repositorios.js), siempre;
 *   - los repositorios reales sobre un MongoDB real (test/mongo/), si se activa.
 *
 * Cada caso describe lo que el servicio da por hecho del repositorio. Si la
 * réplica en memoria se desviara de MongoDB, el mismo caso fallaría en una de
 * las dos ejecuciones.
 *
 * `abrir()` devuelve { clientes, mensualidades, limpiar, insertarAnterior, cerrar }:
 *   insertarAnterior(datos)  inserta una mensualidad SIN pasar por el modelo,
 *                            como las guardadas antes de la etapa 5 (sin
 *                            modalidad, duración ni secuencia).
 */
export const HOY = "2027-03-10";
export const AHORA = new Date(`${HOY}T15:00:00Z`); // 10:00 en Bogotá

export function definirContratoDeRepositorios({ nombre, abrir, omitir = false }) {
  describe(`Contrato de los repositorios: ${nombre}`, { skip: omitir }, () => {
    let env;
    before(async () => {
      env = await abrir();
    });
    afterEach(async () => {
      await env.limpiar();
    });
    after(async () => {
      await env.cerrar();
    });

    let consecutivo = 0;
    const documentoNuevo = () => `D${String(++consecutivo).padStart(8, "0")}`;
    const cliente = (datos = {}) =>
      env.clientes.crear({
        nombre: "Ana Prueba",
        documento: documentoNuevo(),
        ...datos,
      });

    /** Una mensualidad nueva y coherente, con su vencimiento en meses calendario. */
    const mensualidad = (
      clienteId,
      { modalidad = "mensual", inicio, secuencia = 1, ...extra }
    ) => {
      const tarifa = obtenerTarifa(modalidad);
      return env.mensualidades.crear({
        clienteId,
        modalidad,
        duracionMeses: tarifa.duracionMeses,
        secuencia,
        fechaInicio: inicio,
        fechaVencimiento: calcularVencimiento(inicio, tarifa.duracionMeses),
        valor: tarifa.valor,
        valorRenovacion: tarifa.valor,
        ...extra,
      });
    };

    /**
     * Un cliente con una sola mensualidad MENSUAL que vence dentro de `dias` días
     * (negativo: venció hace). El inicio sale de restar un mes al día siguiente
     * del vencimiento; solo sirve para vencimientos cuyo día siguiente cae entre
     * el 1 y el 28 (los que una mensualidad puede producir), y lo comprueba.
     */
    async function clienteQueVence(nombreCliente, dias) {
      const c = await cliente({ nombre: nombreCliente });
      const vencimiento = sumarDias(HOY, dias);
      const inicio = sumarMeses(sumarDias(vencimiento, 1), -1);
      assert.equal(
        calcularVencimiento(inicio, 1),
        vencimiento,
        "fixture mal construido"
      );

      const m = await env.mensualidades.crear({
        clienteId: c.id,
        modalidad: "mensual",
        duracionMeses: 1,
        secuencia: 1,
        fechaInicio: inicio,
        fechaVencimiento: vencimiento,
        valor: 70_000,
        valorRenovacion: 70_000,
      });
      return { c, m };
    }

    const nombres = (items) => items.map((i) => i.nombre);

    /* ============================ CLIENTES ============================ */

    describe("clientes: alta, lectura y cambios", () => {
      it("crea un cliente con código generado, documento normalizado y sin datos opcionales", async () => {
        const creado = await env.clientes.crear({
          nombre: "  María   José  Pérez ",
          documento: "1.012.345.678",
        });

        assert.match(creado.id, /^[0-9a-f]{24}$/);
        assert.equal(creado.nombre, "María José Pérez");
        assert.equal(creado.documento, "1012345678");
        assert.ok(
          esCodigoClienteValido(creado.codigoCliente),
          creado.codigoCliente
        );
        assert.equal(creado.telefono, null);
        assert.equal(creado.email, null);
        assert.equal(creado.activo, true);
        assert.ok(creado.createdAt instanceof Date);
        assert.ok(
          !("nombreBusqueda" in creado),
          "el campo derivado no sale del repositorio"
        );
      });

      it("un documento repetido (aunque se escriba con otro formato) lo rechaza la base de datos con E11000", async () => {
        await env.clientes.crear({ nombre: "Ana Uno", documento: "1.012.345.678" });
        const err = await env.clientes
          .crear({ nombre: "Ana Dos", documento: "1012345678" })
          .catch((e) => e);

        assert.equal(err.code, 11000);
        assert.deepEqual(Object.keys(err.keyPattern), ["documento"]);
      });

      it("un código de cliente repetido lo rechaza la base de datos con E11000", async () => {
        const primero = await cliente();
        const err = await cliente({ codigoCliente: primero.codigoCliente }).catch(
          (e) => e
        );

        assert.equal(err.code, 11000);
        assert.deepEqual(Object.keys(err.keyPattern), ["codigoCliente"]);
      });

      it("busca por id (con documento) y por varios ids", async () => {
        const a = await cliente({ nombre: "Ana Uno" });
        const b = await cliente({ nombre: "Beto Dos" });

        const porId = await env.clientes.buscarPorId(a.id);
        assert.equal(porId.nombre, "Ana Uno");
        assert.equal(porId.documento, a.documento);

        const varios = await env.clientes.buscarPorIds([a.id, b.id]);
        assert.deepEqual(nombres(varios).sort(), ["Ana Uno", "Beto Dos"]);
        assert.deepEqual(await env.clientes.buscarPorIds([]), []);
      });

      it("las listas de ids solo admiten ObjectId: nada de operadores ni de textos cualquiera", async () => {
        for (const mala of [
          [{ $ne: null }],
          ["abc"],
          [{ $in: [] }],
          "no-es-lista",
          [1, 2],
          [null],
        ]) {
          await assert.rejects(
            env.clientes.buscarPorIds(mala),
            TypeError,
            JSON.stringify(mala)
          );
          await assert.rejects(
            env.mensualidades.historialDeClientes(mala),
            TypeError,
            JSON.stringify(mala)
          );
        }
      });

      it("un id o un documento inexistentes dan null, no un error", async () => {
        assert.equal(
          await env.clientes.buscarPorId(String(new mongoose.Types.ObjectId())),
          null
        );
        assert.equal(
          await env.clientes.buscarParaConsultaPublica("9999999999"),
          null
        );
      });

      it("la búsqueda para la consulta pública (por documento) devuelve SOLO id, nombre, si está activo y el teléfono", async () => {
        const a = await cliente({
          nombre: "Beto Dos",
          documento: "9135792468",
          telefono: "+57 300 123 4567",
          email: "beto@forja-prueba.test",
        });

        const r = await env.clientes.buscarParaConsultaPublica("9135792468");
        assert.deepEqual(r, {
          id: a.id,
          nombre: "Beto Dos",
          activo: true,
          telefono: "573001234567",
        });
        const texto = JSON.stringify(r);
        for (const privado of [
          "9135792468",
          "beto@forja-prueba.test",
          a.codigoCliente,
        ]) {
          assert.ok(!texto.includes(privado), `salió ${privado}`);
        }

        // Sin teléfono registrado: null, nunca undefined ni texto vacío.
        await env.clientes.actualizar(a.id, { telefono: null });
        assert.equal(
          (await env.clientes.buscarParaConsultaPublica("9135792468")).telefono,
          null
        );

        // Un cliente inactivo también se encuentra: decidir qué se muestra es cosa del servicio.
        await env.clientes.actualizar(a.id, { activo: false });
        assert.equal(
          (await env.clientes.buscarParaConsultaPublica("9135792468")).activo,
          false
        );
      });

      it("el documento se compara como se guarda (el modelo lo normaliza también al buscar) y conserva los ceros iniciales", async () => {
        const conCeros = await cliente({
          nombre: "Ana Uno",
          documento: "0012345678",
        });
        const sinCeros = await cliente({
          nombre: "Beto Dos",
          documento: "12345678",
        });
        const pasaporte = await cliente({
          nombre: "Caro Tres",
          documento: "AB123456",
        });

        const buscar = async (documento) =>
          (await env.clientes.buscarParaConsultaPublica(documento))?.id ?? null;
        assert.equal(await buscar("0012345678"), conCeros.id);
        assert.equal(await buscar("12345678"), sinCeros.id);
        assert.equal(await buscar("00.123.456-78"), conCeros.id);
        assert.equal(await buscar("ab123456"), pasaporte.id);
        assert.equal(await buscar("00123456780"), null);
        assert.equal(await buscar("234567"), null, "un trozo no vale");
      });

      it("el documento de la consulta pública solo admite texto: ni operadores ni objetos, y nunca devuelve a un cliente", async () => {
        await cliente({ nombre: "Ana Uno", documento: "9135792468" });
        for (const mala of [
          { $ne: null },
          { $regex: "^9" },
          { $gt: "" },
          ["9135792468"],
          9135792468,
          true,
          null,
          undefined,
        ]) {
          await assert.rejects(
            env.clientes.buscarParaConsultaPublica(mala),
            TypeError,
            JSON.stringify(mala)
          );
        }
        // Un texto que parece un operador o una expresión se compara tal cual: no encuentra nada.
        for (const texto of ["^9", "913.*", "$ne", '{"$ne":null}', "", "*"]) {
          assert.equal(
            await env.clientes.buscarParaConsultaPublica(texto),
            null,
            texto
          );
        }
      });

      it("si dos clientes tuvieran el mismo documento (índice ausente, datos a mano) no se devuelve a NINGUNO", async () => {
        const a = await cliente({ nombre: "Ana Uno", documento: "9135792468" });
        assert.equal(
          (await env.clientes.buscarParaConsultaPublica("9135792468")).id,
          a.id
        );

        await env.conDocumentoRepetido("9135792468", async () => {
          assert.equal(
            await env.clientes.buscarParaConsultaPublica("9135792468"),
            null
          );
        });
      });

      it("actualiza con las mismas reglas del modelo: normaliza, borra con null y recalcula la búsqueda", async () => {
        const c = await cliente({
          nombre: "Ana Pérez",
          telefono: "300 123 4567",
          email: "ana@correo.com",
        });
        assert.equal(c.telefono, "3001234567");

        const cambiado = await env.clientes.actualizar(c.id, {
          nombre: "  Ángela  Muñoz ",
          telefono: null,
          email: "ANGELA@Correo.com",
        });
        assert.equal(cambiado.nombre, "Ángela Muñoz");
        assert.equal(cambiado.telefono, null);
        assert.equal(cambiado.email, "angela@correo.com");
        assert.equal(
          cambiado.codigoCliente,
          c.codigoCliente,
          "el código no cambia"
        );
        assert.equal(cambiado.documento, c.documento);

        // La búsqueda sigue el nombre nuevo, no el viejo.
        const nuevo = await env.clientes.listar({
          busqueda: interpretarBusqueda("angela munoz"),
          pagina: 1,
          limite: 10,
        });
        assert.deepEqual(nombres(nuevo.items), ["Ángela Muñoz"]);
        const viejo = await env.clientes.listar({
          busqueda: interpretarBusqueda("perez"),
          pagina: 1,
          limite: 10,
        });
        assert.equal(viejo.total, 0);
      });

      it("actualizar el documento a uno que ya existe falla con E11000 y no cambia nada", async () => {
        const a = await cliente({ nombre: "Ana Uno" });
        const b = await cliente({ nombre: "Beto Dos" });

        const err = await env.clientes
          .actualizar(b.id, { documento: a.documento })
          .catch((e) => e);
        assert.equal(err.code, 11000);
        assert.equal((await env.clientes.buscarPorId(b.id)).documento, b.documento);
      });

      it("desactiva y reactiva; actualizar un cliente inexistente da null", async () => {
        const c = await cliente();
        assert.equal(
          (await env.clientes.actualizar(c.id, { activo: false })).activo,
          false
        );
        assert.equal((await env.clientes.buscarPorId(c.id)).activo, false);
        assert.equal(
          (await env.clientes.actualizar(c.id, { activo: true })).activo,
          true
        );

        assert.equal(
          await env.clientes.actualizar(String(new mongoose.Types.ObjectId()), {
            activo: false,
          }),
          null
        );
      });

      it("cuenta clientes, todos o solo activos/inactivos", async () => {
        const a = await cliente({ nombre: "Ana Uno" });
        await cliente({ nombre: "Beto Dos" });
        await env.clientes.actualizar(a.id, { activo: false });

        assert.equal(await env.clientes.contar(), 2);
        assert.equal(await env.clientes.contar({ activo: true }), 1);
        assert.equal(await env.clientes.contar({ activo: false }), 1);
      });
    });

    describe("clientes: búsqueda, orden y paginación", () => {
      async function sembrar() {
        const a = await cliente({ nombre: "José Pérez", documento: "1012345678" });
        const b = await cliente({ nombre: "Ana Muñoz", documento: "52001234" });
        const c = await cliente({ nombre: "Álvaro Gómez", documento: "AB123456" });
        const d = await cliente({ nombre: "Zoe Ramírez", documento: "1012999000" });
        return { a, b, c, d };
      }
      const buscar = (texto, extra = {}) =>
        env.clientes.listar({
          busqueda: interpretarBusqueda(texto),
          pagina: 1,
          limite: 50,
          ...extra,
        });

      it("el nombre se busca sin mayúsculas ni tildes, y las palabras en cualquier orden", async () => {
        await sembrar();

        assert.deepEqual(nombres((await buscar("jose")).items), ["José Pérez"]);
        assert.deepEqual(nombres((await buscar("JOSÉ PEREZ")).items), [
          "José Pérez",
        ]);
        assert.deepEqual(nombres((await buscar("perez jose")).items), [
          "José Pérez",
        ]);
        assert.deepEqual(nombres((await buscar("munoz")).items), ["Ana Muñoz"]);
        assert.deepEqual(nombres((await buscar("muñoz")).items), ["Ana Muñoz"]);
        assert.deepEqual(nombres((await buscar("alvaro")).items), ["Álvaro Gómez"]);
        assert.deepEqual(nombres((await buscar("omez")).items), ["Álvaro Gómez"]); // «contiene»
        assert.equal((await buscar("jose gomez")).total, 0); // todas las palabras deben estar
        assert.equal((await buscar("xyz")).total, 0);
      });

      it("el documento se busca por prefijo, con o sin puntos y guiones", async () => {
        await sembrar();

        assert.deepEqual(nombres((await buscar("1012")).items).sort(), [
          "José Pérez",
          "Zoe Ramírez",
        ]);
        assert.deepEqual(nombres((await buscar("1.012.345.678")).items), [
          "José Pérez",
        ]);
        assert.deepEqual(nombres((await buscar("ab-123")).items), ["Álvaro Gómez"]);
        assert.equal(
          (await buscar("12345")).total,
          0,
          "es por prefijo: 12345 no está al inicio de ninguno"
        );
      });

      it("el código se busca por prefijo, en cualquier formato", async () => {
        const { a } = await sembrar();
        const escrito = a.codigoCliente.toLowerCase();
        const conGuiones = `${escrito.slice(0, 2)}-${escrito.slice(2, 7)}-${escrito.slice(7)}`;

        assert.deepEqual(
          (await buscar(conGuiones)).items.map((i) => i.id),
          [a.id]
        );
        assert.deepEqual(
          (await buscar(a.codigoCliente.slice(0, 6))).items.map((i) => i.id),
          [a.id]
        );
        assert.equal((await buscar("fg-zzzzz")).total, 0);
      });

      it("una búsqueda vacía o solo de signos no filtra nada", async () => {
        await sembrar();
        assert.equal(interpretarBusqueda("   "), null);
        assert.equal(interpretarBusqueda("---"), null);
        assert.equal(
          (await env.clientes.listar({ busqueda: null, pagina: 1, limite: 50 }))
            .total,
          4
        );
      });

      it("lo escrito en la búsqueda nunca actúa como expresión regular ni como operador, y nunca rompe la consulta", async () => {
        await sembrar();
        for (const hostil of [
          "(a|b)+",
          "[a-z",
          "\\",
          "a{1,}",
          "{$ne:null}",
          "%",
          "'; drop",
          "\u0000",
          "ñ".repeat(60),
        ]) {
          const resultado = await buscar(hostil);
          assert.ok(Number.isInteger(resultado.total), JSON.stringify(hostil));
        }
        // «{$ne:null}» NO significa «todos los que no son null»: son las palabras «ne» y «null».
        assert.equal((await buscar("{$ne:null}")).total, 0);
        // Solo signos = nada que buscar = sin filtro (no un comodín que devuelva «todo menos algo»).
        assert.equal((await buscar(".*")).total, 4);
      });

      it("acepta todos los órdenes que la API permite (la lista de la configuración y la del repositorio coinciden)", async () => {
        await sembrar();
        for (const orden of ORDENES_DE_CLIENTES) {
          const r = await env.clientes.listar({ orden, pagina: 1, limite: 10 });
          assert.equal(r.total, 4, orden);
        }
        for (const orden of [
          "documento_asc",
          "constructor",
          "__proto__",
          { $natural: 1 },
        ]) {
          await assert.rejects(
            env.clientes.listar({ orden, pagina: 1, limite: 10 }),
            TypeError,
            JSON.stringify(orden)
          );
        }
      });

      it("filtra por activo e inactivo", async () => {
        const { a, c } = await sembrar();
        await env.clientes.actualizar(a.id, { activo: false });
        await env.clientes.actualizar(c.id, { activo: false });

        const activos = await env.clientes.listar({
          activo: true,
          pagina: 1,
          limite: 50,
        });
        assert.deepEqual(nombres(activos.items), ["Ana Muñoz", "Zoe Ramírez"]);
        const inactivos = await env.clientes.listar({
          activo: false,
          pagina: 1,
          limite: 50,
        });
        assert.deepEqual(nombres(inactivos.items), ["Álvaro Gómez", "José Pérez"]);
        assert.equal(inactivos.total, 2);
      });

      it("ordena alfabéticamente SIN tener en cuenta tildes ni mayúsculas (Álvaro entre Ana y José)", async () => {
        await sembrar();
        const asc = await env.clientes.listar({
          orden: "nombre_asc",
          pagina: 1,
          limite: 50,
        });
        assert.deepEqual(nombres(asc.items), [
          "Álvaro Gómez",
          "Ana Muñoz",
          "José Pérez",
          "Zoe Ramírez",
        ]);
        const desc = await env.clientes.listar({
          orden: "nombre_desc",
          pagina: 1,
          limite: 50,
        });
        assert.deepEqual(nombres(desc.items), [
          "Zoe Ramírez",
          "José Pérez",
          "Ana Muñoz",
          "Álvaro Gómez",
        ]);
      });

      it("«recientes» devuelve primero al último registrado", async () => {
        const { a, b, c, d } = await sembrar();
        const r = await env.clientes.listar({
          orden: "recientes",
          pagina: 1,
          limite: 50,
        });
        assert.deepEqual(
          r.items.map((i) => i.id),
          [d.id, c.id, b.id, a.id]
        );
      });

      it("pagina sin repetir ni saltarse filas, con el total correcto", async () => {
        const creados = [];
        for (const n of "ABCDEFGHIJK") {
          creados.push(await cliente({ nombre: `Cliente ${n}` }));
        }
        const vistos = [];
        for (const pagina of [1, 2, 3]) {
          const r = await env.clientes.listar({ pagina, limite: 4 });
          assert.equal(r.total, 11);
          vistos.push(...r.items.map((i) => i.id));
          assert.equal(r.items.length, pagina < 3 ? 4 : 3, `página ${pagina}`);
        }
        assert.equal(new Set(vistos).size, 11);
        assert.deepEqual(
          vistos,
          creados.map((c) => c.id)
        ); // «Cliente A»… en orden alfabético

        const fuera = await env.clientes.listar({ pagina: 9, limite: 4 });
        assert.deepEqual(fuera.items, []);
        assert.equal(fuera.total, 11);
      });

      it("el listado incluye el documento (el panel lo muestra) pero ningún campo interno", async () => {
        await cliente({ nombre: "Ana Uno", documento: "1012345678" });
        const { items } = await env.clientes.listar({ pagina: 1, limite: 5 });
        assert.deepEqual(Object.keys(items[0]).sort(), [
          "activo",
          "codigoCliente",
          "createdAt",
          "documento",
          "email",
          "id",
          "nombre",
          "telefono",
          "updatedAt",
        ]);
      });
    });

    /* ========================== MENSUALIDADES ========================== */

    describe("mensualidades: alta e índices únicos", () => {
      it("guarda una mensualidad completa y la devuelve como registro plano", async () => {
        const c = await cliente();
        const m = await mensualidad(c.id, { inicio: "2027-03-01" });

        assert.match(m.id, /^[0-9a-f]{24}$/);
        assert.equal(m.clienteId, c.id);
        assert.deepEqual(
          [
            m.modalidad,
            m.duracionMeses,
            m.secuencia,
            m.fechaInicio,
            m.fechaVencimiento,
            m.valor,
            m.valorRenovacion,
          ],
          ["mensual", 1, 1, "2027-03-01", "2027-03-31", 70_000, 70_000]
        );
        assert.ok(m.createdAt instanceof Date && m.updatedAt instanceof Date);
      });

      it("las fechas se guardan y salen como texto AAAA-MM-DD", async () => {
        const c = await cliente();
        const m = await mensualidad(c.id, { inicio: "2027-01-31" });
        assert.equal(typeof m.fechaInicio, "string");
        assert.equal(m.fechaVencimiento, "2027-02-28");
      });

      it("el modelo rechaza lo que no cuadra: cuarta modalidad, duración o vencimiento distintos, valor 0, cliente inexistente", async () => {
        const c = await cliente();
        const base = {
          clienteId: c.id,
          modalidad: "mensual",
          duracionMeses: 1,
          secuencia: 1,
          fechaInicio: "2027-03-01",
          fechaVencimiento: "2027-03-31",
          valor: 70_000,
          valorRenovacion: 70_000,
        };
        const casos = {
          "cuarta modalidad": { modalidad: "trimestral" },
          "duración que no es la de la modalidad": { duracionMeses: 6 },
          "vencimiento de 30 días": { fechaVencimiento: "2027-03-30" },
          "valor cero": { valor: 0 },
          "valor de renovación cero": { valorRenovacion: 0 },
          "cliente inexistente": {
            clienteId: String(new mongoose.Types.ObjectId()),
          },
        };
        for (const [caso, cambio] of Object.entries(casos)) {
          const err = await env.mensualidades
            .crear({ ...base, ...cambio })
            .catch((e) => e);
          assert.equal(err.name, "ValidationError", caso);
        }
        assert.equal((await env.mensualidades.historialDeCliente(c.id)).length, 0);
      });

      it("dos mensualidades de un cliente que empiezan el mismo día: E11000 sobre (clienteId, fechaInicio)", async () => {
        const c = await cliente();
        await mensualidad(c.id, { inicio: "2027-03-01", secuencia: 1 });
        const err = await mensualidad(c.id, {
          inicio: "2027-03-01",
          secuencia: 2,
        }).catch((e) => e);

        assert.equal(err.code, 11000);
        assert.deepEqual(Object.keys(err.keyPattern).sort(), [
          "clienteId",
          "fechaInicio",
        ]);
      });

      it("dos mensualidades con el mismo número de orden: E11000 sobre (clienteId, secuencia), aunque no se superpongan", async () => {
        const c = await cliente();
        await mensualidad(c.id, { inicio: "2027-03-01", secuencia: 1 });
        const err = await mensualidad(c.id, {
          inicio: "2027-04-01",
          secuencia: 1,
        }).catch((e) => e);

        assert.equal(err.code, 11000);
        assert.deepEqual(Object.keys(err.keyPattern).sort(), [
          "clienteId",
          "secuencia",
        ]);
      });

      it("el mismo número de orden en clientes distintos no choca", async () => {
        const a = await cliente({ nombre: "Ana Uno" });
        const b = await cliente({ nombre: "Beto Dos" });
        await mensualidad(a.id, { inicio: "2027-03-01", secuencia: 1 });
        await mensualidad(b.id, { inicio: "2027-03-01", secuencia: 1 });
        assert.equal(
          (await env.mensualidades.historialDeClientes([a.id, b.id])).length,
          2
        );
      });

      it("busca por id", async () => {
        const c = await cliente();
        const m = await mensualidad(c.id, { inicio: "2027-03-01" });
        assert.deepEqual(await env.mensualidades.buscarPorId(m.id), m);
        assert.equal(
          await env.mensualidades.buscarPorId(
            String(new mongoose.Types.ObjectId())
          ),
          null
        );
      });
    });

    describe("mensualidades: historial", () => {
      it("devuelve el historial del cliente, de la más antigua a la más reciente, sin mezclar clientes", async () => {
        const a = await cliente({ nombre: "Ana Uno" });
        const b = await cliente({ nombre: "Beto Dos" });
        // Se insertan desordenadas a propósito.
        await mensualidad(a.id, { inicio: "2027-03-01", secuencia: 3 });
        await mensualidad(a.id, { inicio: "2027-01-01", secuencia: 1 });
        await mensualidad(a.id, { inicio: "2027-02-01", secuencia: 2 });
        await mensualidad(b.id, { inicio: "2027-02-01", secuencia: 1 });

        const historial = await env.mensualidades.historialDeCliente(a.id);
        assert.deepEqual(
          historial.map((m) => m.fechaInicio),
          ["2027-01-01", "2027-02-01", "2027-03-01"]
        );
        assert.ok(historial.every((m) => m.clienteId === a.id));
      });

      it("el historial de varios clientes se trae de una vez", async () => {
        const a = await cliente({ nombre: "Ana Uno" });
        const b = await cliente({ nombre: "Beto Dos" });
        const c = await cliente({ nombre: "Caro Tres" });
        await mensualidad(a.id, { inicio: "2027-01-01" });
        await mensualidad(b.id, { inicio: "2027-01-01" });
        await mensualidad(b.id, { inicio: "2027-02-01", secuencia: 2 });

        const filas = await env.mensualidades.historialDeClientes([
          a.id,
          b.id,
          c.id,
        ]);
        assert.equal(filas.length, 3);
        assert.deepEqual(await env.mensualidades.historialDeClientes([]), []);
      });

      it("una mensualidad anterior a la etapa 5 (sin modalidad) se lee con modalidad, duración y orden en null", async () => {
        const c = await cliente();
        await env.insertarAnterior({
          clienteId: c.id,
          fechaInicio: "2027-02-01",
          fechaVencimiento: "2027-02-20", // vencimiento libre: no era de meses calendario
          valor: 80_000,
          valorRenovacion: 85_000,
        });

        const [m] = await env.mensualidades.historialDeCliente(c.id);
        assert.deepEqual(
          [m.modalidad, m.duracionMeses, m.secuencia, m.fechaVencimiento, m.valor],
          [null, null, null, "2027-02-20", 80_000]
        );
      });

      it("varias mensualidades anteriores a la etapa 5 conviven (el índice de orden es parcial) y se les puede añadir una nueva", async () => {
        const c = await cliente();
        for (const [inicio, fin] of [
          ["2027-01-01", "2027-01-31"],
          ["2027-02-01", "2027-02-28"],
        ]) {
          await env.insertarAnterior({
            clienteId: c.id,
            fechaInicio: inicio,
            fechaVencimiento: fin,
            valor: 80_000,
            valorRenovacion: 80_000,
          });
        }
        await mensualidad(c.id, { inicio: "2027-03-01", secuencia: 1 });
        assert.equal((await env.mensualidades.historialDeCliente(c.id)).length, 3);
      });
    });

    describe("mensualidades: la última de UN cliente (consulta pública)", () => {
      it("un cliente sin mensualidades, o que no existe, da null", async () => {
        const c = await cliente();
        assert.equal(await env.mensualidades.ultimaDeCliente(c.id), null);
        assert.equal(
          await env.mensualidades.ultimaDeCliente(
            String(new mongoose.Types.ObjectId())
          ),
          null
        );
      });

      it("es la que TERMINA más tarde, no la última que se registró", async () => {
        const c = await cliente();
        // Se registra primero la más reciente (orden 1) y después una más antigua (orden 2).
        const tardia = await mensualidad(c.id, {
          inicio: "2027-03-01",
          secuencia: 1,
        });
        await mensualidad(c.id, { inicio: "2027-01-01", secuencia: 2 });

        const ultima = await env.mensualidades.ultimaDeCliente(c.id);
        assert.equal(ultima.id, tardia.id);
        assert.equal(ultima.fechaInicio, "2027-03-01");
      });

      it("a igual vencimiento gana la que empieza más tarde", async () => {
        const c = await cliente();
        // Un semestral y un mensual que terminan el mismo día (2027-04-09).
        await mensualidad(c.id, {
          modalidad: "semestral",
          inicio: "2026-10-10",
          secuencia: 1,
        });
        const mensual = await mensualidad(c.id, {
          modalidad: "mensual",
          inicio: "2027-03-10",
          secuencia: 2,
        });
        assert.equal(mensual.fechaVencimiento, "2027-04-09");

        const ultima = await env.mensualidades.ultimaDeCliente(c.id);
        assert.equal(ultima.id, mensual.id);
      });

      it("una renovación anticipada (que aún no empezó) es la última, aunque la actual siga vigente", async () => {
        const c = await cliente();
        await mensualidad(c.id, { inicio: "2027-02-15", secuencia: 1 }); // vence 2027-03-14
        const anticipada = await mensualidad(c.id, {
          inicio: "2027-03-15",
          secuencia: 2,
        });

        const ultima = await env.mensualidades.ultimaDeCliente(c.id);
        assert.equal(ultima.id, anticipada.id);
      });

      it("no mezcla clientes: ignora las mensualidades de otros, aunque terminen más tarde", async () => {
        const a = await cliente({ nombre: "Ana Uno" });
        const b = await cliente({ nombre: "Beto Dos" });
        const deAna = await mensualidad(a.id, { inicio: "2027-01-01" });
        await mensualidad(b.id, { modalidad: "anual", inicio: "2027-02-01" });

        assert.equal((await env.mensualidades.ultimaDeCliente(a.id)).id, deAna.id);
      });

      it("coincide con la definición del historial (obtenerUltimaMembresia) para cualquier mezcla de planes", async () => {
        const planes = ["mensual", "semestral", "anual", "mensual", "semestral"];
        const inicios = [
          ["2026-01-05", "2026-02-05", "2027-03-05", "2027-01-20", "2026-09-30"],
          ["2027-03-01", "2026-12-15", "2026-06-15", "2027-02-10", "2026-08-31"],
          ["2026-10-31", "2027-03-31", "2026-04-30", "2027-01-31", "2026-12-01"],
        ];
        const nombresDePrueba = ["Ana Uno", "Beto Dos", "Caro Tres"];
        for (const [i, lista] of inicios.entries()) {
          const c = await cliente({ nombre: nombresDePrueba[i] });
          for (const [j, inicio] of lista.entries()) {
            await mensualidad(c.id, {
              modalidad: planes[j],
              inicio,
              secuencia: j + 1,
            });
          }
          const esperada = obtenerUltimaMembresia(
            await env.mensualidades.historialDeCliente(c.id)
          );
          const obtenida = await env.mensualidades.ultimaDeCliente(c.id);
          assert.equal(obtenida.id, esperada.id, `cliente ${i}`);
        }
      });

      it("una mensualidad anterior a la etapa 5 (sin modalidad) puede ser la última", async () => {
        const c = await cliente();
        await mensualidad(c.id, { inicio: "2027-01-01", secuencia: 1 });
        await env.insertarAnterior({
          clienteId: c.id,
          fechaInicio: "2027-02-01",
          fechaVencimiento: "2027-04-20",
          valor: 80_000,
          valorRenovacion: 85_000,
        });

        const ultima = await env.mensualidades.ultimaDeCliente(c.id);
        assert.deepEqual(
          [ultima.modalidad, ultima.fechaVencimiento, ultima.valorRenovacion],
          [null, "2027-04-20", 85_000]
        );
      });

      it("solo admite un identificador válido: nada de operadores ni de textos cualquiera", async () => {
        for (const mala of [
          { $ne: null },
          { $in: [] },
          "abc",
          { id: "a".repeat(24) },
          12345,
          null,
          undefined,
        ]) {
          await assert.rejects(
            env.mensualidades.ultimaDeCliente(mala),
            TypeError,
            JSON.stringify(mala)
          );
        }
      });
    });

    describe("mensualidades: la última de cada cliente (listados y contadores)", () => {
      /**
       * Hoy es 2027-03-10. Clientes ACTIVOS con mensualidad:
       *   Ana Vigente     vence en 17 días (27 mar)   vigente
       *   Beto Vencido    venció hace 4 días (6 mar)  vencida
       *   Caro Anual      anual, vence el 30 sep      vigente
       *   Dani Pronto     vence en 3 días (13 mar)    por vencer
       *   Eli Hoy         vence HOY (10 mar)          por vencer
       * y además: Fede Inactivo (con mensualidad), Gala Sin (sin mensualidad).
       */
      async function sembrar() {
        const ana = await clienteQueVence("Ana Vigente", 17);
        const beto = await clienteQueVence("Beto Vencido", -4);
        const dani = await clienteQueVence("Dani Pronto", 3);
        const eli = await clienteQueVence("Eli Hoy", 0);

        const caro = await cliente({ nombre: "Caro Anual" });
        const anual = await env.mensualidades.crear({
          clienteId: caro.id,
          modalidad: "anual",
          duracionMeses: 12,
          secuencia: 1,
          fechaInicio: "2026-10-01",
          fechaVencimiento: "2027-09-30",
          valor: 700_000,
          valorRenovacion: 700_000,
        });

        const fede = await clienteQueVence("Fede Inactivo", 10);
        await env.clientes.actualizar(fede.c.id, { activo: false });
        const gala = await cliente({ nombre: "Gala Sin" });
        return { ana, beto, caro: { c: caro, m: anual }, dani, eli, fede, gala };
      }

      const ultimas = (extra = {}) =>
        env.mensualidades.listarUltimas({ pagina: 1, limite: 50, ...extra });
      const nombresDe = (r) => r.items.map((i) => i.cliente.nombre);

      it("hay UNA fila por cliente activo con mensualidad; ni inactivos ni clientes sin mensualidad", async () => {
        await sembrar();
        const r = await ultimas({ orden: "nombre_asc" });

        assert.deepEqual(nombresDe(r), [
          "Ana Vigente",
          "Beto Vencido",
          "Caro Anual",
          "Dani Pronto",
          "Eli Hoy",
        ]);
        assert.equal(r.total, 5);
      });

      it("la fila de cada cliente es su ÚLTIMA mensualidad: la que termina más tarde", async () => {
        const c = await cliente({ nombre: "Ana Renueva" });
        await mensualidad(c.id, { inicio: "2027-01-01", secuencia: 1 });
        await mensualidad(c.id, { inicio: "2027-02-01", secuencia: 2 });
        const ultima = await mensualidad(c.id, {
          inicio: "2027-03-01",
          secuencia: 3,
        });
        const adelantada = await mensualidad(c.id, {
          inicio: "2027-04-01",
          secuencia: 4,
        });

        const r = await ultimas();
        assert.equal(r.total, 1);
        assert.equal(r.items[0].mensualidad.id, adelantada.id);
        assert.notEqual(r.items[0].mensualidad.id, ultima.id);
      });

      it("filtra por estado con un rango sobre el vencimiento (vigente / por vencer / vencida)", async () => {
        await sembrar();
        const porEstado = async (estado) =>
          nombresDe(
            await ultimas({
              rango: rangoDeVencimientoParaEstado(estado, AHORA),
              orden: "nombre_asc",
            })
          );

        assert.deepEqual(await porEstado("vigente"), ["Ana Vigente", "Caro Anual"]);
        assert.deepEqual(await porEstado("por_vencer"), ["Dani Pronto", "Eli Hoy"]);
        assert.deepEqual(await porEstado("vencida"), ["Beto Vencido"]);
      });

      it("los límites del rango son inclusivos: hoy y hoy+5 son «por vencer»; hoy+6 es «vigente»; ayer es «vencida»", async () => {
        await clienteQueVence("Cero Dias", 0);
        await clienteQueVence("Cinco Dias", 5);
        await clienteQueVence("Seis Dias", 6);
        await clienteQueVence("Menos Uno", -1);

        const nombresEn = async (estado) =>
          nombresDe(
            await ultimas({
              rango: rangoDeVencimientoParaEstado(estado, AHORA),
              orden: "nombre_asc",
            })
          );
        assert.deepEqual(await nombresEn("por_vencer"), [
          "Cero Dias",
          "Cinco Dias",
        ]);
        assert.deepEqual(await nombresEn("vigente"), ["Seis Dias"]);
        assert.deepEqual(await nombresEn("vencida"), ["Menos Uno"]);
      });

      it("filtra por modalidad (de la última mensualidad)", async () => {
        await sembrar();
        assert.deepEqual(nombresDe(await ultimas({ modalidad: "anual" })), [
          "Caro Anual",
        ]);
        assert.equal((await ultimas({ modalidad: "mensual" })).total, 4);
        assert.equal((await ultimas({ modalidad: "semestral" })).total, 0);
      });

      it("rechaza una modalidad o un rango que no sean los esperados (no hay forma de colar operadores)", async () => {
        await sembrar();
        for (const modalidad of ["gratis", { $ne: null }, ["anual"], 1]) {
          await assert.rejects(
            ultimas({ modalidad }),
            TypeError,
            JSON.stringify(modalidad)
          );
        }
        for (const rango of [
          { desde: { $gt: "" } },
          { hasta: 5 },
          { otro: "2027-01-01" },
          { desde: "ayer" },
        ]) {
          await assert.rejects(
            ultimas({ rango }),
            TypeError,
            JSON.stringify(rango)
          );
        }
      });

      it("busca por nombre y por código del cliente", async () => {
        const { dani } = await sembrar();
        assert.deepEqual(
          nombresDe(await ultimas({ busqueda: interpretarBusqueda("DANI") })),
          ["Dani Pronto"]
        );
        assert.deepEqual(
          nombresDe(
            await ultimas({
              busqueda: interpretarBusqueda(dani.c.codigoCliente.toLowerCase()),
            })
          ),
          ["Dani Pronto"]
        );
        assert.equal(
          (await ultimas({ busqueda: interpretarBusqueda("nadie") })).total,
          0
        );
        // Un inactivo no aparece aunque coincida.
        assert.equal(
          (await ultimas({ busqueda: interpretarBusqueda("fede") })).total,
          0
        );
      });

      it("acepta todos los órdenes que la API permite y rechaza cualquier otro", async () => {
        await sembrar();
        for (const orden of ORDENES_DE_MENSUALIDADES) {
          assert.equal((await ultimas({ orden })).total, 5, orden);
        }
        for (const orden of [
          "cliente.documento",
          "valor",
          { $natural: 1 },
          "",
          "constructor",
          "__proto__",
        ]) {
          await assert.rejects(
            ultimas({ orden }),
            TypeError,
            JSON.stringify(orden)
          );
        }
      });

      it("ordena por vencimiento (ascendente y descendente) y por nombre", async () => {
        await sembrar();
        assert.deepEqual(nombresDe(await ultimas({ orden: "vencimiento_asc" })), [
          "Beto Vencido",
          "Eli Hoy",
          "Dani Pronto",
          "Ana Vigente",
          "Caro Anual",
        ]);
        assert.deepEqual(nombresDe(await ultimas({ orden: "vencimiento_desc" })), [
          "Caro Anual",
          "Ana Vigente",
          "Dani Pronto",
          "Eli Hoy",
          "Beto Vencido",
        ]);
        assert.deepEqual(nombresDe(await ultimas({ orden: "nombre_asc" })), [
          "Ana Vigente",
          "Beto Vencido",
          "Caro Anual",
          "Dani Pronto",
          "Eli Hoy",
        ]);
      });

      it("pagina en la base de datos: total completo, páginas sin solapes", async () => {
        await sembrar();
        const p1 = await ultimas({
          pagina: 1,
          limite: 2,
          orden: "vencimiento_asc",
        });
        const p2 = await ultimas({
          pagina: 2,
          limite: 2,
          orden: "vencimiento_asc",
        });
        const p3 = await ultimas({
          pagina: 3,
          limite: 2,
          orden: "vencimiento_asc",
        });
        const p4 = await ultimas({
          pagina: 4,
          limite: 2,
          orden: "vencimiento_asc",
        });

        assert.deepEqual([p1.total, p2.total, p3.total, p4.total], [5, 5, 5, 5]);
        assert.deepEqual(
          [p1.items.length, p2.items.length, p3.items.length, p4.items.length],
          [2, 2, 1, 0]
        );
        assert.deepEqual(nombresDe(p1).concat(nombresDe(p2), nombresDe(p3)), [
          "Beto Vencido",
          "Eli Hoy",
          "Dani Pronto",
          "Ana Vigente",
          "Caro Anual",
        ]);
      });

      it("cada fila lleva solo lo imprescindible del cliente: nunca documento, correo ni teléfono", async () => {
        const { ana } = await sembrar();
        await env.clientes.actualizar(ana.c.id, {
          telefono: "3001234567",
          email: "ana@correo.com",
        });

        const r = await ultimas({ busqueda: interpretarBusqueda("ana vigente") });
        const fila = r.items[0];
        assert.deepEqual(Object.keys(fila.cliente).sort(), [
          "activo",
          "codigoCliente",
          "id",
          "nombre",
        ]);
        const texto = JSON.stringify(fila);
        assert.ok(!texto.includes(ana.c.documento), "el documento no puede salir");
        assert.ok(!texto.includes("3001234567"));
        assert.ok(!texto.includes("ana@correo.com"));
        assert.deepEqual(Object.keys(fila.mensualidad).sort(), [
          "clienteId",
          "createdAt",
          "duracionMeses",
          "fechaInicio",
          "fechaVencimiento",
          "id",
          "modalidad",
          "secuencia",
          "updatedAt",
          "valor",
          "valorRenovacion",
        ]);
      });

      it("una mensualidad anterior a la etapa 5 entra en los listados como «modalidad desconocida» (null)", async () => {
        const c = await cliente({ nombre: "Hugo Antiguo" });
        await env.insertarAnterior({
          clienteId: c.id,
          fechaInicio: sumarDias(HOY, -20),
          fechaVencimiento: sumarDias(HOY, 10),
          valor: 80_000,
          valorRenovacion: 90_000,
        });

        const r = await ultimas();
        assert.equal(r.items[0].mensualidad.modalidad, null);
        assert.equal(r.items[0].mensualidad.valorRenovacion, 90_000);
        // No coincide con ninguna modalidad concreta…
        for (const modalidad of ["mensual", "semestral", "anual"]) {
          assert.equal((await ultimas({ modalidad })).total, 0, modalidad);
        }
        // …pero sí con los filtros de estado.
        assert.equal(
          (await ultimas({ rango: rangoDeVencimientoParaEstado("vigente", AHORA) }))
            .total,
          1
        );
      });

      it("contarUltimas coincide con el total del listado para los mismos filtros", async () => {
        await sembrar();
        for (const estado of ["vigente", "por_vencer", "vencida"]) {
          const rango = rangoDeVencimientoParaEstado(estado, AHORA);
          assert.equal(
            await env.mensualidades.contarUltimas({ rango }),
            (await ultimas({ rango })).total,
            estado
          );
        }
        assert.equal(await env.mensualidades.contarUltimas(), 5);
        assert.equal(
          await env.mensualidades.contarUltimas({ modalidad: "anual" }),
          1
        );
      });

      it("sin datos, todo da cero y vacío", async () => {
        const r = await ultimas();
        assert.deepEqual(r, { items: [], total: 0 });
        assert.equal(
          await env.mensualidades.contarUltimas({ rango: { desde: HOY } }),
          0
        );
      });
    });
  });
}
