import assert from "node:assert/strict";
import { before, beforeEach, after, describe, it } from "node:test";
import mongoose from "../../src/config/mongoose.js";
import { listarTarifas, obtenerTarifa } from "../../src/config/tarifas.js";
import { Admin, Client, Membership } from "../../src/models/index.js";
import { createClientRepository } from "../../src/repositories/client.repository.js";
import { createMembershipRepository } from "../../src/repositories/membership.repository.js";
import {
  obtenerUltimaMembresia,
  resumirEstadoCliente,
} from "../../src/services/membership.service.js";
import { createMensualidadService } from "../../src/services/mensualidad.service.js";
import { createPanelServices } from "../../src/services/panel.js";
import { formatearCodigoCliente } from "../../src/utils/codigoCliente.js";
import { translateMongooseError } from "../../src/utils/mongooseErrors.js";
import { HASH_BCRYPT_DE_PRUEBA } from "../helpers.js";
import {
  HAY_MONGO,
  MOTIVO_DE_OMISION,
  abrirBaseDePrueba,
} from "../mongo/entorno.js";

/*
 * PRUEBAS DE INTEGRACIÓN — necesitan un MongoDB REAL.
 *
 * Todas las demás pruebas son unitarias o usan réplicas en memoria. Estas
 * comprueban lo único que un esquema o una réplica no pueden demostrar por sí
 * solos: que MongoDB de verdad impone las restricciones de unicidad (incluido el
 * índice PARCIAL del número de orden), que el historial sobrevive a ser guardado
 * y leído, que las tarifas se guardan tal cual y que las protecciones valen
 * contra el servidor y no solo contra Mongoose.
 *
 * Se OMITEN solas si no hay MongoDB de pruebas (backend/test/mongo/entorno.js):
 * define MONGODB_URI_TEST o ejecuta `npm run test:mongo`.
 *
 * ⚠️ BORRAN el contenido de las colecciones `clientes`, `mensualidades` y
 * `administradores` de esa base. Por eso se niegan a correr si su nombre no
 * contiene «test»: nunca las apuntes a la base de datos real.
 */
describe(
  "Persistencia real en MongoDB",
  { skip: HAY_MONGO ? false : MOTIVO_DE_OMISION },
  () => {
    let base;

    before(async () => {
      base = await abrirBaseDePrueba();
    });
    beforeEach(async () => {
      await base.limpiar();
    });
    after(async () => {
      await base?.cerrar();
    });

    const cliente = (extra = {}) => ({
      nombre: "Ana Pérez",
      documento: "1012345678",
      ...extra,
    });
    /** Una mensualidad NUEVA y coherente: un mes calendario, del 1 al 31 de enero de 2027. */
    const datosDeMensualidad = (clienteId, extra = {}) => ({
      clienteId,
      modalidad: "mensual",
      duracionMeses: 1,
      secuencia: 1,
      fechaInicio: "2027-01-01",
      fechaVencimiento: "2027-01-31",
      valor: 70000,
      valorRenovacion: 70000,
      ...extra,
    });
    const crudas = (clienteId) =>
      Membership.collection
        .find({ clienteId: new mongoose.Types.ObjectId(String(clienteId)) })
        .sort({ fechaInicio: 1 })
        .toArray();

    describe("índices y unicidad", () => {
      it("los índices únicos existen de verdad en MongoDB", async () => {
        const unicos = async (modelo) =>
          (await modelo.collection.indexes())
            .filter((i) => i.unique)
            .map((i) => i.name)
            .sort();

        assert.deepEqual(await unicos(Client), [
          "codigo_cliente_unico",
          "documento_unico",
        ]);
        assert.deepEqual(await unicos(Membership), [
          "cliente_inicio_unico",
          "cliente_secuencia_unica",
        ]);
        assert.deepEqual(await unicos(Admin), ["email_unico"]);
      });

      it("los índices de mensualidades son exactamente los diseñados, y el del número de orden es PARCIAL", async () => {
        const indices = await Membership.collection.indexes();
        const porNombre = Object.fromEntries(indices.map((i) => [i.name, i]));

        assert.deepEqual(Object.keys(porNombre).sort(), [
          "_id_",
          "cliente_inicio_unico",
          "cliente_secuencia_unica",
          "cliente_ultima",
          "vencimiento",
        ]);
        assert.deepEqual(porNombre.cliente_inicio_unico.key, {
          clienteId: 1,
          fechaInicio: 1,
        });
        assert.deepEqual(porNombre.cliente_secuencia_unica.key, {
          clienteId: 1,
          secuencia: 1,
        });
        assert.equal(porNombre.cliente_secuencia_unica.unique, true);
        assert.deepEqual(
          porNombre.cliente_secuencia_unica.partialFilterExpression,
          {
            secuencia: { $gte: 1 },
          }
        );
        assert.deepEqual(porNombre.cliente_ultima.key, {
          clienteId: 1,
          fechaVencimiento: -1,
          fechaInicio: -1,
        });
        assert.equal(porNombre.cliente_ultima.unique, undefined);
        assert.deepEqual(porNombre.vencimiento.key, { fechaVencimiento: 1 });
      });

      it("un documento duplicado lo rechaza MongoDB, aunque se escriba con otro formato, y no se revela", async () => {
        await Client.create(cliente({ documento: "1.012.345.678" }));
        const err = await Client.create(cliente({ nombre: "Otra Persona" })).catch(
          (e) => e
        );

        assert.equal(err.code, 11000);
        const traducido = translateMongooseError(err);
        assert.equal(traducido.statusCode, 409);
        assert.ok(!JSON.stringify(traducido).includes("1012345678"));
      });

      it("un código de cliente duplicado lo rechaza MongoDB", async () => {
        await Client.create(cliente({ codigoCliente: "FGAAAAAAAAAA" }));
        const err = await Client.create(
          cliente({ documento: "9876543210", codigoCliente: "fg-aaaaa-aaaaa" })
        ).catch((e) => e);

        assert.equal(err.code, 11000);
        assert.deepEqual(Object.keys(err.keyPattern), ["codigoCliente"]);
      });

      it("un cliente no puede tener dos mensualidades que empiecen el mismo día", async () => {
        const { _id } = await Client.create(cliente());
        await Membership.create(datosDeMensualidad(_id));

        const err = await Membership.create(
          datosDeMensualidad(_id, { secuencia: 2 })
        ).catch((e) => e);
        assert.equal(err.code, 11000);
        assert.deepEqual(Object.keys(err.keyPattern).sort(), [
          "clienteId",
          "fechaInicio",
        ]);
        assert.equal(translateMongooseError(err).statusCode, 409);
      });

      it("un cliente no puede tener dos mensualidades con el mismo número de orden, aunque no se superpongan", async () => {
        const { _id } = await Client.create(cliente());
        await Membership.create(datosDeMensualidad(_id));

        const err = await Membership.create(
          datosDeMensualidad(_id, {
            fechaInicio: "2027-02-01",
            fechaVencimiento: "2027-02-28",
          })
        ).catch((e) => e);
        assert.equal(err.code, 11000);
        assert.deepEqual(Object.keys(err.keyPattern).sort(), [
          "clienteId",
          "secuencia",
        ]);
      });

      it("el mismo número de orden en otro cliente no choca", async () => {
        const a = await Client.create(cliente());
        const b = await Client.create(
          cliente({ nombre: "Beto Gómez", documento: "52001234" })
        );
        await Membership.create(datosDeMensualidad(a._id));
        await Membership.create(datosDeMensualidad(b._id));
        assert.equal(await Membership.countDocuments({}), 2);
      });

      it("el correo de un administrador es único sin importar mayúsculas ni espacios", async () => {
        const datos = {
          nombre: "Laura Gómez",
          passwordHash: HASH_BCRYPT_DE_PRUEBA,
        };
        await Admin.create({ ...datos, email: "Laura@Gym.com" });

        const err = await Admin.create({
          ...datos,
          email: "  LAURA@gym.COM ",
        }).catch((e) => e);
        assert.equal(err.code, 11000);
      });
    });

    describe("integridad referencial y del plan", () => {
      it("no se puede crear una mensualidad para un cliente que no existe", async () => {
        const err = await Membership.create(
          datosDeMensualidad(new mongoose.Types.ObjectId())
        ).catch((e) => e);

        assert.equal(err.name, "ValidationError");
        assert.ok(err.errors.clienteId);
        assert.equal(await Membership.countDocuments({}), 0);
      });

      it("el modelo rechaza una mensualidad nueva que no cuadra con su plan: nada llega a la base de datos", async () => {
        const { _id } = await Client.create(cliente());
        const casos = {
          "sin modalidad": { modalidad: undefined },
          "cuarta modalidad": { modalidad: "trimestral" },
          "duración que no es la de la modalidad": { duracionMeses: 6 },
          "vencimiento de 30 días": { fechaVencimiento: "2027-01-30" },
          "valor cero": { valor: 0 },
          "sin número de orden": { secuencia: undefined },
        };
        for (const [caso, cambio] of Object.entries(casos)) {
          const err = await Membership.create(
            datosDeMensualidad(_id, cambio)
          ).catch((e) => e);
          assert.equal(err.name, "ValidationError", caso);
        }
        assert.equal(await Membership.countDocuments({}), 0);
      });
    });

    describe("protección de datos personales", () => {
      it("el documento no sale en las consultas normales, solo con +documento", async () => {
        const creado = await Client.create(cliente());

        const normal = await Client.findById(creado._id);
        assert.equal(normal.documento, undefined);
        assert.ok(!JSON.stringify(normal).includes("1012345678"));

        const pedido = await Client.findById(creado._id).select("+documento");
        assert.equal(pedido.documento, "1012345678");
      });

      it("el campo derivado de búsqueda no sale en las consultas ni en el JSON", async () => {
        const creado = await Client.create(cliente({ nombre: "José Ángel Muñoz" }));

        const normal = await Client.findById(creado._id);
        assert.equal(normal.nombreBusqueda, undefined);
        assert.ok(!JSON.stringify(normal).includes("jose angel munoz"));

        const crudo = await Client.collection.findOne({ _id: creado._id });
        assert.equal(crudo.nombreBusqueda, "jose angel munoz");
      });

      it("se encuentra al cliente por su código escrito de cualquier forma, y por su documento con puntos", async () => {
        const creado = await Client.create(cliente());
        const escrito = formatearCodigoCliente(creado.codigoCliente).toLowerCase();

        assert.equal(
          (await Client.findOne({ codigoCliente: escrito }))?.id,
          creado.id
        );
        assert.equal(
          (await Client.findOne({ documento: "1.012.345.678" }))?.id,
          creado.id
        );
      });

      it("el hash de la contraseña no sale en las consultas ni en el JSON", async () => {
        await Admin.create({
          nombre: "Laura Gómez",
          email: "laura@gym.com",
          passwordHash: HASH_BCRYPT_DE_PRUEBA,
        });

        const normal = await Admin.findOne({ email: "LAURA@gym.com" });
        assert.equal(normal.passwordHash, undefined);

        const paraLogin = await Admin.findOne({ email: "laura@gym.com" }).select(
          "+passwordHash"
        );
        assert.equal(paraLogin.passwordHash, HASH_BCRYPT_DE_PRUEBA);
        assert.ok(!JSON.stringify(paraLogin).includes(HASH_BCRYPT_DE_PRUEBA));
      });

      it("una consulta con un operador inyectado no devuelve a nadie", async () => {
        await Client.create(cliente());
        await assert.rejects(Client.findOne({ codigoCliente: { $ne: null } }), {
          name: "CastError",
        });
      });
    });

    describe("historial de mensualidades", () => {
      it("registrar y renovar con el servicio del panel conserva el historial y lo lee en orden", async () => {
        const reloj = { ahora: new Date("2027-01-01T15:00:00Z") };
        const panel = createPanelServices({ ahora: () => reloj.ahora });
        const dueno = await Client.create(cliente());
        const id = String(dueno._id);

        await panel.mensualidades.registrar({
          clienteId: id,
          modalidad: "mensual",
        });
        reloj.ahora = new Date("2027-01-30T15:00:00Z"); // por vencer (vence el 31)
        await panel.mensualidades.renovar({ clienteId: id, modalidad: "mensual" });
        reloj.ahora = new Date("2027-02-27T15:00:00Z"); // por vencer (vence el 28)
        await panel.mensualidades.renovar({ clienteId: id, modalidad: "mensual" });

        const guardadas = await Membership.find({ clienteId: dueno._id }).sort({
          fechaInicio: 1,
        });
        assert.deepEqual(
          guardadas.map((g) => [
            g.fechaInicio,
            g.fechaVencimiento,
            g.valor,
            g.valorRenovacion,
            g.secuencia,
          ]),
          [
            ["2027-01-01", "2027-01-31", 70000, 70000, 1],
            ["2027-02-01", "2027-02-28", 70000, 70000, 2],
            ["2027-03-01", "2027-03-31", 70000, 70000, 3],
          ]
        );
        assert.equal(
          obtenerUltimaMembresia(guardadas).fechaVencimiento,
          "2027-03-31"
        );

        const resumen = resumirEstadoCliente(
          guardadas,
          new Date("2027-03-28T15:00:00Z")
        );
        assert.equal(resumen.estado, "por_vencer");
        assert.equal(resumen.diasRestantes, 3);
        assert.equal(resumen.valorRenovacion, 70000);
      });

      it("las fechas se guardan como texto en MongoDB, no como Date", async () => {
        const { _id } = await Client.create(cliente());
        await Membership.create(datosDeMensualidad(_id));

        const crudo = await Membership.collection.findOne({});
        assert.equal(typeof crudo.fechaInicio, "string");
        assert.equal(crudo.fechaInicio, "2027-01-01");
        assert.equal(typeof crudo.valor, "number");
        assert.equal(crudo.modalidad, "mensual");
        assert.equal(crudo.duracionMeses, 1);
        assert.equal(crudo.secuencia, 1);
      });

      it("cambiar el valor de renovación no toca el valor histórico; el valor no se puede editar", async () => {
        const { _id } = await Client.create(cliente());
        const creada = await Membership.create(datosDeMensualidad(_id));

        creada.valorRenovacion = 100000;
        await creada.save();
        const releida = await Membership.findById(creada._id);
        assert.equal(releida.valor, 70000);
        assert.equal(releida.valorRenovacion, 100000);

        releida.valor = 1;
        await assert.rejects(releida.save(), { name: "ValidationError" });
        assert.equal((await Membership.findById(creada._id)).valor, 70000);
      });

      it("ni la modalidad, ni la duración, ni el número de orden, ni el valor se pueden cambiar con updateOne: la base de datos conserva lo original", async () => {
        const { _id } = await Client.create(cliente());
        const creada = await Membership.create(datosDeMensualidad(_id));
        const antes = await Membership.collection.findOne({ _id: creada._id });

        await Membership.updateOne(
          { _id: creada._id },
          {
            $set: {
              valor: 1,
              modalidad: "anual",
              duracionMeses: 12,
              secuencia: 9,
              clienteId: new mongoose.Types.ObjectId(),
            },
          }
        );

        const despues = await Membership.collection.findOne({ _id: creada._id });
        for (const campo of [
          "valor",
          "modalidad",
          "duracionMeses",
          "secuencia",
          "clienteId",
        ]) {
          assert.deepEqual(despues[campo], antes[campo], campo);
        }
      });

      it("un cliente desactivado conserva su historial", async () => {
        const dueno = await Client.create(cliente());
        await Membership.create(datosDeMensualidad(dueno._id));

        await Client.updateOne({ _id: dueno._id }, { $set: { activo: false } });

        assert.equal((await Client.findById(dueno._id)).activo, false);
        assert.equal(await Membership.countDocuments({ clienteId: dueno._id }), 1);
      });

      it("una mensualidad anterior a la etapa 5 (sin modalidad) se lee tal cual y el cliente puede recibir una nueva", async () => {
        const dueno = await Client.create(cliente());
        await Membership.collection.insertOne({
          clienteId: dueno._id,
          fechaInicio: "2027-01-01",
          fechaVencimiento: "2027-01-20", // un vencimiento libre, de antes de los meses calendario
          valor: 80000,
          valorRenovacion: 85000,
          createdAt: new Date(),
          updatedAt: new Date(),
        });

        const [anterior] = await Membership.find({ clienteId: dueno._id });
        assert.equal(anterior.modalidad, undefined);
        assert.equal(anterior.fechaVencimiento, "2027-01-20");
        await anterior.validate(); // sigue siendo un documento válido

        const panel = createPanelServices({
          ahora: () => new Date("2027-01-25T15:00:00Z"),
        });
        const nueva = await panel.mensualidades.renovar({
          clienteId: String(dueno._id),
          modalidad: "mensual",
        });
        assert.equal(nueva.mensualidad.fechaInicio, "2027-01-25"); // la anterior ya venció: empieza hoy
        assert.equal(nueva.mensualidad.valor, 70000);

        const intacta = await Membership.collection.findOne({ _id: anterior._id });
        assert.equal(intacta.valor, 80000);
        assert.equal(intacta.fechaVencimiento, "2027-01-20");
      });
    });

    describe("tarifas definitivas guardadas tal cual", () => {
      it("el catálogo es exactamente: mensual $70.000, semestral $350.000, anual $700.000", () => {
        assert.deepEqual(
          listarTarifas().map(({ modalidad, duracionMeses, valor }) => [
            modalidad,
            duracionMeses,
            valor,
          ]),
          [
            ["mensual", 1, 70000],
            ["semestral", 6, 350000],
            ["anual", 12, 700000],
          ]
        );
      });

      it("cada modalidad registrada por el servicio queda en MongoDB con su valor, duración y vencimiento en meses calendario", async () => {
        const panel = createPanelServices({
          ahora: () => new Date("2027-03-10T15:00:00Z"),
        });
        const casos = [
          ["mensual", "1012345601", 1, 70000, "2027-04-09"],
          ["semestral", "1012345602", 6, 350000, "2027-09-09"],
          ["anual", "1012345603", 12, 700000, "2028-03-09"],
        ];

        for (const [modalidad, documento, meses, valor, vencimiento] of casos) {
          const c = await Client.create(cliente({ documento }));
          await panel.mensualidades.registrar({
            clienteId: String(c._id),
            modalidad,
          });

          const [crudo] = await crudas(c._id);
          assert.equal(crudo.modalidad, modalidad);
          assert.equal(crudo.duracionMeses, meses);
          assert.equal(crudo.valor, valor, `valor ${modalidad}`);
          assert.equal(
            crudo.valorRenovacion,
            valor,
            `valor de renovación ${modalidad}`
          );
          assert.equal(crudo.fechaInicio, "2027-03-10");
          assert.equal(
            crudo.fechaVencimiento,
            vencimiento,
            `vencimiento ${modalidad}`
          );
          assert.equal(crudo.secuencia, 1);
          assert.ok(
            Number.isInteger(crudo.valor),
            "los pesos se guardan como enteros"
          );
        }
        assert.equal(await Membership.countDocuments({ valor: 420000 }), 0);
      });

      it("cambiar una tarifa después NO altera las mensualidades ya registradas: cada una conserva su importe", async () => {
        const ahora = () => new Date("2027-03-10T15:00:00Z");
        const c = await Client.create(cliente());
        const id = String(c._id);

        // Con las tarifas definitivas se registra una mensual a $70.000…
        await createPanelServices({ ahora }).mensualidades.registrar({
          clienteId: id,
          modalidad: "mensual",
        });
        const original = (await crudas(c._id))[0];
        assert.equal(original.valor, 70000);

        // …y más tarde el gimnasio sube la mensual a $90.000 (otro catálogo inyectado).
        const nuevoCatalogo = {
          obtener: (m) => ({
            ...obtenerTarifa(m),
            ...(m === "mensual" ? { valor: 90000 } : {}),
          }),
          listar: () => listarTarifas(),
        };
        const servicioNuevo = createMensualidadService({
          clientes: createClientRepository(),
          mensualidades: createMembershipRepository(),
          tarifas: nuevoCatalogo,
          ahora,
        });
        const renovada = await servicioNuevo.renovar({
          clienteId: id,
          modalidad: "mensual",
        });
        assert.equal(renovada.mensualidad.valor, 90000);

        const filas = await crudas(c._id);
        assert.deepEqual(
          filas.map((f) => f.valor),
          [70000, 90000]
        );
        // La primera es EXACTAMENTE igual que antes: ni un campo, ni updatedAt, cambió.
        assert.deepEqual(filas[0], original);
      });
    });
  }
);
