import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import mongoose from "../../src/config/mongoose.js";
import { Client, Membership } from "../../src/models/index.js";
import { createClientRepository } from "../../src/repositories/client.repository.js";
import { createMembershipRepository } from "../../src/repositories/membership.repository.js";
import { createMensualidadService } from "../../src/services/mensualidad.service.js";
import {
  crearAleatorio,
  crearBarrera,
  exigirHistorialIntegro,
  resumir,
  superposiciones,
} from "../concurrencia.helpers.js";
import { HAY_MONGO, MOTIVO_DE_OMISION, abrirBaseDePrueba } from "./entorno.js";

/*
 * CONCURRENCIA CONTRA UN MONGODB REAL.
 *
 * Es la misma batería de test/mensualidad.concurrencia.test.js, pero aquí el
 * índice único (clienteId, secuencia) lo impone MongoDB de verdad, y lo que se
 * lee para comprobar el resultado se lee DIRECTAMENTE de la colección (sin pasar
 * por el repositorio que se está probando).
 *
 * Cada escenario forzado usa una BARRERA justo tras leer el historial: todas las
 * operaciones parten del mismo historial y luego guardan a la vez. Así el peor
 * entrelazado posible ocurre SIEMPRE, no por suerte del planificador.
 *
 * El E11000 que se convierte en 409 MEMBERSHIP_CONFLICT es el error REAL del
 * servidor: se captura en el repositorio y se comprueba su código y su patrón.
 */
const AHORA = new Date("2027-03-10T15:00:00Z");

describe(
  "Concurrencia contra MongoDB REAL",
  { skip: HAY_MONGO ? false : MOTIVO_DE_OMISION },
  () => {
    let base;
    let consecutivo = 0;
    /** Errores E11000 reales devueltos por MongoDB al guardar. */
    let rechazosDeMongo;

    before(async () => {
      base = await abrirBaseDePrueba();
    });
    beforeEach(async () => {
      await base.limpiar();
      rechazosDeMongo = [];
    });
    after(async () => {
      await base?.cerrar();
    });

    const real = createMembershipRepository();
    const clientes = createClientRepository();

    /** El repositorio real con una barrera tras leer el historial y un espía de los rechazos de MongoDB. */
    const repositorioConBarrera = (barrera) => ({
      ...real,
      async historialDeCliente(clienteId) {
        const historial = await real.historialDeCliente(clienteId);
        await barrera.esperar();
        return historial;
      },
      async crear(datos) {
        try {
          return await real.crear(datos);
        } catch (err) {
          rechazosDeMongo.push(err);
          throw err;
        }
      },
    });

    function montar() {
      const barrera = crearBarrera({ esperaMaximaMs: 15_000 });
      const servicio = createMensualidadService({
        clientes,
        mensualidades: repositorioConBarrera(barrera),
        ahora: () => AHORA,
      });
      return { barrera, servicio };
    }

    const nuevoCliente = (nombre = "Ana Prueba") =>
      Client.create({
        nombre,
        documento: `D${String(++consecutivo).padStart(8, "0")}`,
      }).then((c) => String(c._id));

    /** Lo que HAY en MongoDB, leído de la colección cruda y no del repositorio. */
    const enMongo = async (clienteId) =>
      (
        await Membership.collection
          .find({ clienteId: new mongoose.Types.ObjectId(clienteId) })
          .sort({ fechaInicio: 1 })
          .toArray()
      ).map((d) => ({
        modalidad: d.modalidad,
        fechaInicio: d.fechaInicio,
        fechaVencimiento: d.fechaVencimiento,
        valor: d.valor,
        secuencia: d.secuencia ?? null,
      }));

    async function enParalelo(barrera, operaciones) {
      barrera.armar(operaciones.length);
      try {
        return await Promise.allSettled(
          operaciones.map((operacion) => operacion())
        );
      } finally {
        barrera.desarmar();
      }
    }

    describe("renovaciones simultáneas del MISMO cliente", () => {
      it("dos a la vez: MongoDB rechaza una con un E11000 real; la API responde 409 MEMBERSHIP_CONFLICT; no hay superposición", async () => {
        const { barrera, servicio } = montar();
        const id = await nuevoCliente();
        await servicio.registrar({ clienteId: id, modalidad: "mensual" }); // 10 mar → 9 abr

        const resultados = await enParalelo(barrera, [
          () => servicio.renovar({ clienteId: id, modalidad: "mensual" }),
          () => servicio.renovar({ clienteId: id, modalidad: "mensual" }),
        ]);

        assert.deepEqual(resumir(resultados), {
          ok: 1,
          fallidas: 1,
          codigos: { MEMBERSHIP_CONFLICT: 1 },
        });
        // El rechazo vino del SERVIDOR: un duplicado en un índice único por cliente.
        // Las dos renovaciones calculan el MISMO día de inicio y el MISMO número de
        // orden, así que violan los dos índices; MongoDB informa del primero que
        // encuentra. Que sea uno u otro da igual: cualquiera de los dos lo impide.
        assert.equal(rechazosDeMongo.length, 1);
        assert.equal(rechazosDeMongo[0].code, 11000);
        assert.equal(rechazosDeMongo[0].name, "MongoServerError");
        const claves = Object.keys(rechazosDeMongo[0].keyPattern);
        assert.ok(claves.includes("clienteId"));
        assert.ok(
          claves.includes("fechaInicio") || claves.includes("secuencia"),
          claves.join(",")
        );

        const historial = await enMongo(id);
        assert.equal(
          historial.length,
          2,
          "una sola renovación nueva en la base de datos"
        );
        assert.deepEqual(
          historial.map((m) => m.secuencia),
          [1, 2]
        );
        exigirHistorialIntegro(historial, "dos renovaciones reales");
      });

      it("diez a la vez: una gana, nueve reciben el conflicto, y en MongoDB queda UNA mensualidad nueva", async () => {
        const { barrera, servicio } = montar();
        const id = await nuevoCliente();
        await servicio.registrar({ clienteId: id, modalidad: "mensual" });

        const resultados = await enParalelo(
          barrera,
          Array.from(
            { length: 10 },
            () => () => servicio.renovar({ clienteId: id, modalidad: "mensual" })
          )
        );

        assert.deepEqual(resumir(resultados), {
          ok: 1,
          fallidas: 9,
          codigos: { MEMBERSHIP_CONFLICT: 9 },
        });
        assert.equal(rechazosDeMongo.length, 9);
        assert.ok(rechazosDeMongo.every((e) => e.code === 11000));
        const historial = await enMongo(id);
        assert.equal(historial.length, 2);
        exigirHistorialIntegro(historial, "diez renovaciones reales");
      });

      it("el mismo registro enviado dos veces (doble clic): uno se guarda y el otro es un conflicto", async () => {
        const { barrera, servicio } = montar();
        const id = await nuevoCliente();

        const resultados = await enParalelo(barrera, [
          () => servicio.registrar({ clienteId: id, modalidad: "anual" }),
          () => servicio.registrar({ clienteId: id, modalidad: "anual" }),
        ]);

        assert.deepEqual(resumir(resultados), {
          ok: 1,
          fallidas: 1,
          codigos: { MEMBERSHIP_CONFLICT: 1 },
        });
        assert.equal((await enMongo(id)).length, 1);
      });

      it("dos registros con fechas DISTINTAS que se superponen (lo que el índice por día de inicio no ve): uno se guarda, el otro es un conflicto", async () => {
        const { barrera, servicio } = montar();
        const id = await nuevoCliente();

        const resultados = await enParalelo(barrera, [
          () =>
            servicio.registrar({
              clienteId: id,
              modalidad: "mensual",
              fechaInicio: "2027-03-10",
            }), // → 9 abr
          () =>
            servicio.registrar({
              clienteId: id,
              modalidad: "anual",
              fechaInicio: "2027-03-20",
            }), // se superpone
        ]);

        assert.deepEqual(resumir(resultados), {
          ok: 1,
          fallidas: 1,
          codigos: { MEMBERSHIP_CONFLICT: 1 },
        });
        // El rechazo real es por NÚMERO DE ORDEN (las fechas de inicio son distintas).
        assert.deepEqual(Object.keys(rechazosDeMongo[0].keyPattern).sort(), [
          "clienteId",
          "secuencia",
        ]);
        const historial = await enMongo(id);
        assert.equal(historial.length, 1);
        exigirHistorialIntegro(historial, "fechas distintas reales");
      });

      it("una operación que llega DESPUÉS de la primera la ve y se rechaza por superposición, no por conflicto", async () => {
        const { servicio } = montar();
        const id = await nuevoCliente();
        await servicio.registrar({
          clienteId: id,
          modalidad: "mensual",
          fechaInicio: "2027-03-10",
        });

        await assert.rejects(
          servicio.registrar({
            clienteId: id,
            modalidad: "mensual",
            fechaInicio: "2027-03-25",
          }),
          { code: "MEMBERSHIP_OVERLAP", statusCode: 409 }
        );
        assert.equal((await enMongo(id)).length, 1);
        assert.equal(
          rechazosDeMongo.length,
          0,
          "ni siquiera llegó a MongoDB: lo detectó la validación"
        );
      });
    });

    describe("clientes distintos y carreras naturales", () => {
      it("clientes distintos operando a la vez no se estorban", async () => {
        const { barrera, servicio } = montar();
        const ids = [];
        for (let i = 0; i < 6; i++)
          ids.push(await nuevoCliente(`Cliente ${"ABCDEF"[i]}`));

        const resultados = await enParalelo(
          barrera,
          ids.map(
            (id) => () =>
              servicio.registrar({ clienteId: id, modalidad: "semestral" })
          )
        );

        assert.deepEqual(resumir(resultados), { ok: 6, fallidas: 0, codigos: {} });
        for (const id of ids)
          assert.deepEqual(
            (await enMongo(id)).map((m) => m.secuencia),
            [1]
          );
      });

      it("30 rondas SIN barrera (carrera natural contra el servidor), con 2 a 6 operaciones cada una: jamás hay períodos superpuestos", async (t) => {
        const aleatorio = crearAleatorio(20270310);
        const servicio = createMensualidadService({
          clientes,
          mensualidades: repositorioConBarrera(crearBarrera()), // barrera sin armar: no espera
          ahora: () => AHORA,
        });
        let guardadas = 0;
        let conflictos = 0;
        let operaciones = 0;

        for (let ronda = 0; ronda < 30; ronda++) {
          const id = await nuevoCliente();
          if (aleatorio.siguiente() < 0.7) {
            await servicio.registrar({
              clienteId: id,
              modalidad: aleatorio.elegir(["mensual", "semestral", "anual"]),
            });
          }
          const cantidad = aleatorio.entero(2, 6);
          const resultados = await Promise.allSettled(
            Array.from({ length: cantidad }, () => {
              const modalidad = aleatorio.elegir(["mensual", "semestral", "anual"]);
              return aleatorio.siguiente() < 0.5
                ? servicio.renovar({ clienteId: id, modalidad })
                : servicio.registrar({
                    clienteId: id,
                    modalidad,
                    fechaInicio: `2027-${String(aleatorio.entero(3, 9)).padStart(2, "0")}-${String(aleatorio.entero(1, 28)).padStart(2, "0")}`,
                  });
            })
          );

          const resumen = resumir(resultados);
          for (const codigo of Object.keys(resumen.codigos)) {
            assert.ok(
              [
                "MEMBERSHIP_CONFLICT",
                "MEMBERSHIP_OVERLAP",
                "RENEWAL_OUTDATED",
                "NO_PREVIOUS_MEMBERSHIP",
                "VALIDATION_ERROR",
              ].includes(codigo),
              `ronda ${ronda}: error inesperado ${codigo}`
            );
          }
          exigirHistorialIntegro(await enMongo(id), `ronda ${ronda}`);
          guardadas += resumen.ok;
          conflictos += resumen.codigos.MEMBERSHIP_CONFLICT ?? 0;
          operaciones += cantidad;
        }

        t.diagnostic(
          `30 rondas contra MongoDB real: ${operaciones} operaciones simultáneas, ${guardadas} guardadas, ` +
            `${conflictos} conflictos de concurrencia resueltos por el índice`
        );
        // Prueba de que el estrés de verdad compitió contra el servidor. (No se exige
        // «una guardada por ronda»: hay rondas donde todas se rechazan con razón, por
        // fecha ya vencida, solapada, o «renovar» sin historial.)
        assert.ok(
          conflictos >= 5,
          `solo ${conflictos} conflictos reales: la carrera no compitió`
        );
        assert.ok(guardadas >= 10, `solo ${guardadas} mensualidades guardadas`);
      });
    });

    describe("CONTROL NEGATIVO con el índice borrado de verdad", () => {
      it("sin el índice (clienteId, secuencia) en MongoDB, el mismo escenario SÍ crea períodos superpuestos; al restaurarlo, vuelve la protección", async () => {
        const nombre = "cliente_secuencia_unica";
        assert.equal(
          await Membership.collection.indexExists(nombre),
          true,
          "el índice debe existir al empezar"
        );

        try {
          await Membership.collection.dropIndex(nombre);
          assert.equal(await Membership.collection.indexExists(nombre), false);

          const { barrera, servicio } = montar();
          const id = await nuevoCliente();
          const resultados = await enParalelo(barrera, [
            () =>
              servicio.registrar({
                clienteId: id,
                modalidad: "mensual",
                fechaInicio: "2027-03-10",
              }),
            () =>
              servicio.registrar({
                clienteId: id,
                modalidad: "anual",
                fechaInicio: "2027-03-20",
              }),
          ]);

          assert.equal(
            resumir(resultados).ok,
            2,
            "sin el índice, las dos se guardan"
          );
          const historial = await enMongo(id);
          assert.equal(historial.length, 2);
          assert.equal(
            superposiciones(historial).length,
            1,
            "y quedan superpuestas: el fallo de la etapa 3"
          );
          assert.deepEqual(
            historial.map((m) => m.secuencia),
            [1, 1],
            "con el mismo número de orden"
          );
        } finally {
          // Se restaura el índice: antes hay que vaciar los datos duplicados que impedirían crearlo.
          await Membership.deleteMany({});
          await Membership.createIndexes();
        }

        assert.equal(
          await Membership.collection.indexExists(nombre),
          true,
          "el índice se restauró"
        );
        const indices = await Membership.collection.indexes();
        const restaurado = indices.find((i) => i.name === nombre);
        assert.equal(restaurado.unique, true);
        assert.deepEqual(restaurado.partialFilterExpression, {
          secuencia: { $gte: 1 },
        });

        // Y la protección vuelve a funcionar.
        const { barrera, servicio } = montar();
        const id = await nuevoCliente("Beto Protegido");
        const otra = await enParalelo(barrera, [
          () =>
            servicio.registrar({
              clienteId: id,
              modalidad: "mensual",
              fechaInicio: "2027-03-10",
            }),
          () =>
            servicio.registrar({
              clienteId: id,
              modalidad: "anual",
              fechaInicio: "2027-03-20",
            }),
        ]);
        assert.deepEqual(resumir(otra), {
          ok: 1,
          fallidas: 1,
          codigos: { MEMBERSHIP_CONFLICT: 1 },
        });
        exigirHistorialIntegro(await enMongo(id), "tras restaurar el índice");
      });
    });
  }
);
