import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import mongoose from "../src/config/mongoose.js";
import { Client } from "../src/models/Client.js";
import { Membership } from "../src/models/Membership.js";
import { translateMongooseError } from "../src/utils/mongooseErrors.js";
import {
  MONTO_MAXIMO,
  MONTO_MINIMO,
} from "../src/validators/membership.validator.js";
import { capturarOperacion } from "./helpers.js";

const oid = () => new mongoose.Types.ObjectId();

describe("Membership", () => {
  const clienteId = oid();
  /** Una mensualidad NUEVA y completa: un mes calendario, del 1 al 31 de enero. */
  const valida = () => ({
    clienteId,
    modalidad: "mensual",
    duracionMeses: 1,
    secuencia: 1,
    fechaInicio: "2027-01-01",
    fechaVencimiento: "2027-01-31",
    valor: 80000,
    valorRenovacion: 90000,
  });
  /** Un registro de ANTES de la etapa 5: sin modalidad, duración ni secuencia. */
  const anterior = () => {
    const datos = valida();
    delete datos.modalidad;
    delete datos.duracionMeses;
    delete datos.secuencia;
    return datos;
  };

  /** Por defecto el cliente existe; cada prueba puede cambiarlo. */
  let existe;
  beforeEach(() => {
    existe = mock.method(Client, "exists", async () => ({ _id: clienteId }));
  });
  afterEach(() => mock.restoreAll());

  async function erroresDe(datos) {
    try {
      await new Membership(datos).validate();
      return {};
    } catch (err) {
      return err.errors ?? { _: err };
    }
  }

  describe("creación", () => {
    it("acepta una mensualidad válida", async () => {
      const mensualidad = new Membership(valida());
      await mensualidad.validate();

      assert.equal(mensualidad.modalidad, "mensual");
      assert.equal(mensualidad.duracionMeses, 1);
      assert.equal(mensualidad.secuencia, 1);
      assert.equal(mensualidad.fechaInicio, "2027-01-01");
      assert.equal(mensualidad.fechaVencimiento, "2027-01-31");
      assert.equal(mensualidad.valor, 80000);
      assert.equal(mensualidad.valorRenovacion, 90000);
    });

    it("consulta que el cliente exista, una sola vez", async () => {
      await new Membership(valida()).validate();
      assert.equal(existe.mock.callCount(), 1);
      assert.deepEqual(existe.mock.calls[0].arguments[0], { _id: clienteId });
    });

    it("exige cliente, modalidad, duración, orden, fechas, valor y valor de renovación (no admite registros incompletos)", async () => {
      const obligatorios = [
        "clienteId",
        "duracionMeses",
        "fechaInicio",
        "fechaVencimiento",
        "modalidad",
        "secuencia",
        "valor",
        "valorRenovacion",
      ];
      assert.deepEqual(Object.keys(await erroresDe({})).sort(), obligatorios);

      for (const falta of obligatorios) {
        const datos = valida();
        delete datos[falta];
        assert.deepEqual(
          Object.keys(await erroresDe(datos)),
          [falta],
          `sin ${falta}`
        );
      }
    });

    it("las fechas son texto AAAA-MM-DD: se guardan como String, no como Date", () => {
      assert.equal(Membership.schema.path("fechaInicio").instance, "String");
      assert.equal(Membership.schema.path("fechaVencimiento").instance, "String");
    });

    it("la colección se llama `mensualidades` y lleva marcas de tiempo", () => {
      assert.equal(Membership.collection.collectionName, "mensualidades");
      assert.ok(
        Membership.schema.path("createdAt") && Membership.schema.path("updatedAt")
      );
    });
  });

  describe("modalidad, duración y vencimiento (solo mensualidades nuevas)", () => {
    it("acepta las tres modalidades con su duración y su vencimiento en meses calendario", async () => {
      const casos = [
        ["mensual", 1, "2027-01-31"],
        ["semestral", 6, "2027-06-30"],
        ["anual", 12, "2027-12-31"],
      ];
      for (const [modalidad, duracionMeses, fechaVencimiento] of casos) {
        assert.deepEqual(
          await erroresDe({
            ...valida(),
            modalidad,
            duracionMeses,
            fechaVencimiento,
          }),
          {},
          modalidad
        );
      }
    });

    it("rechaza una cuarta modalidad, en cualquier forma de escribirla", async () => {
      for (const modalidad of [
        "trimestral",
        "Mensual",
        "MENSUAL",
        "gratis",
        "",
        "anual ",
      ]) {
        const errores = await erroresDe({ ...valida(), modalidad });
        assert.ok(errores.modalidad, JSON.stringify(modalidad));
      }
    });

    it("la duración tiene que ser la de la modalidad", async () => {
      const errores = await erroresDe({ ...valida(), modalidad: "anual" });
      assert.ok(errores.duracionMeses, "anual con 1 mes");
      assert.match(errores.duracionMeses.message, /no corresponde a la modalidad/);

      for (const duracionMeses of [0, 2, 1.5, -1]) {
        const e = await erroresDe({ ...valida(), duracionMeses });
        assert.ok(e.duracionMeses, String(duracionMeses));
      }
    });

    it("el vencimiento tiene que ser el de los meses calendario contratados: ni 30 días ni 365", async () => {
      const casos = [
        ["mensual", 1, "2027-01-01", "2027-01-30"], // 30 días: un día menos
        ["mensual", 1, "2027-01-01", "2027-02-01"], // un día más
        ["semestral", 6, "2027-01-01", "2027-06-29"], // 180 días
        ["anual", 12, "2027-01-01", "2028-01-01"], // 365 días contados mal
      ];
      for (const [
        modalidad,
        duracionMeses,
        fechaInicio,
        fechaVencimiento,
      ] of casos) {
        const errores = await erroresDe({
          ...valida(),
          modalidad,
          duracionMeses,
          fechaInicio,
          fechaVencimiento,
        });
        assert.deepEqual(
          Object.keys(errores),
          ["fechaVencimiento"],
          `${modalidad} ${fechaInicio} -> ${fechaVencimiento}`
        );
        assert.match(
          errores.fechaVencimiento.message,
          /no corresponde a la modalidad/
        );
      }
    });

    it("fin de mes: 31 de enero + 1 mes vence el 28 de febrero (no desborda a marzo), y el 29 en bisiesto", async () => {
      assert.deepEqual(
        await erroresDe({
          ...valida(),
          fechaInicio: "2027-01-31",
          fechaVencimiento: "2027-02-28",
        }),
        {}
      );
      assert.deepEqual(
        await erroresDe({
          ...valida(),
          fechaInicio: "2028-01-31",
          fechaVencimiento: "2028-02-29",
        }),
        {}
      );
      const desbordado = await erroresDe({
        ...valida(),
        fechaInicio: "2027-01-31",
        fechaVencimiento: "2027-03-03",
      });
      assert.deepEqual(Object.keys(desbordado), ["fechaVencimiento"]);
    });

    it("el número de orden es un entero de 1 en adelante", async () => {
      for (const secuencia of [0, -1, 1.5, "uno", NaN]) {
        const errores = await erroresDe({ ...valida(), secuencia });
        assert.ok(errores.secuencia, String(secuencia));
      }
      assert.deepEqual(await erroresDe({ ...valida(), secuencia: 37 }), {});
    });
  });

  describe("mensualidades anteriores a la etapa 5 (sin modalidad)", () => {
    it("se siguen leyendo y validando: la modalidad, la duración y el orden no se les exigen", async () => {
      const guardada = Membership.hydrate({ _id: oid(), ...anterior() });
      await guardada.validate();

      assert.equal(guardada.modalidad, undefined);
      assert.equal(guardada.duracionMeses, undefined);
      assert.equal(guardada.secuencia, undefined);
    });

    it("conservan su vencimiento, aunque no sea de meses calendario (el historial no se reescribe)", async () => {
      const guardada = Membership.hydrate({
        _id: oid(),
        ...anterior(),
        fechaInicio: "2027-03-10",
        fechaVencimiento: "2027-03-10", // una mensualidad de un solo día
      });
      await guardada.validate();
      assert.equal(guardada.fechaVencimiento, "2027-03-10");
    });

    it("pero una NUEVA sin modalidad no se puede crear: ya no hay forma de saltarse el catálogo", async () => {
      const errores = await erroresDe(anterior());
      assert.deepEqual(Object.keys(errores).sort(), [
        "duracionMeses",
        "modalidad",
        "secuencia",
      ]);
    });
  });

  describe("fechas", () => {
    it("rechaza formatos y días inválidos", async () => {
      for (const fechaInicio of [
        "2027-02-30",
        "01/01/2027",
        "2027-01-01T00:00:00Z",
        "2027-1-1",
        "ayer",
        "1999-12-31",
      ]) {
        const errores = await erroresDe({ ...valida(), fechaInicio });
        assert.deepEqual(Object.keys(errores), ["fechaInicio"], fechaInicio);
        assert.match(errores.fechaInicio.message, /AAAA-MM-DD/);
      }
    });

    it("rechaza un objeto Date: una fecha de mensualidad es un día, no un instante", async () => {
      const errores = await erroresDe({
        ...valida(),
        fechaInicio: new Date("2027-01-01"),
      });
      assert.deepEqual(Object.keys(errores), ["fechaInicio"]);
    });

    it("el vencimiento no puede ser anterior al inicio", async () => {
      const errores = await erroresDe({
        ...valida(),
        fechaInicio: "2027-02-01",
        fechaVencimiento: "2027-01-31",
      });
      assert.deepEqual(Object.keys(errores), ["fechaVencimiento"]);
      assert.match(
        errores.fechaVencimiento.message,
        /anterior a la fecha de inicio/
      );
    });

    it("con una fecha ya inválida, no añade un segundo error de orden", async () => {
      const errores = await erroresDe({ ...valida(), fechaInicio: "no-es-fecha" });
      assert.deepEqual(Object.keys(errores), ["fechaInicio"]);
    });
  });

  describe("importes", () => {
    it("rechaza cero, negativos, decimales, infinitos y los que superan el tope", async () => {
      for (const valor of [0, -1, 0.5, 80000.5, Infinity, MONTO_MAXIMO + 1]) {
        const errores = await erroresDe({ ...valida(), valor });
        assert.deepEqual(Object.keys(errores), ["valor"], String(valor));
        assert.match(errores.valor.message, /entero de pesos/);
      }
      const errores = await erroresDe({ ...valida(), valorRenovacion: -5 });
      assert.deepEqual(Object.keys(errores), ["valorRenovacion"]);
    });

    it("rechaza lo que no es un número, con un error de formato genérico", async () => {
      const errores = await erroresDe({
        ...valida(),
        valor: "ochenta mil",
        valorRenovacion: NaN,
      });
      assert.deepEqual(Object.keys(errores).sort(), ["valor", "valorRenovacion"]);
      assert.equal(errores.valor.name, "CastError");
    });

    it("no hay mensualidades gratuitas: el mínimo es 1 peso, ni de valor ni de renovación", async () => {
      assert.equal(MONTO_MINIMO, 1);
      for (const campo of ["valor", "valorRenovacion"]) {
        assert.deepEqual(
          Object.keys(await erroresDe({ ...valida(), [campo]: 0 })),
          [campo]
        );
        assert.deepEqual(
          Object.keys(await erroresDe({ ...valida(), [campo]: -0 })),
          [campo]
        );
      }
      assert.deepEqual(await erroresDe({ ...valida(), valor: MONTO_MINIMO }), {});
      assert.deepEqual(await erroresDe({ ...valida(), valor: MONTO_MAXIMO }), {});
    });

    it("los pesos son enteros: un decimal como 0,1 + 0,2 (= 0,30000000000000004) no entra", async () => {
      assert.deepEqual(
        Object.keys(await erroresDe({ ...valida(), valor: 0.1 + 0.2 })),
        ["valor"]
      );
    });
  });

  describe("referencia al cliente", () => {
    it("rechaza un cliente que no existe", async () => {
      existe.mock.mockImplementation(async () => null);
      const errores = await erroresDe(valida());

      assert.deepEqual(Object.keys(errores), ["clienteId"]);
      assert.match(errores.clienteId.message, /cliente indicado no existe/);
    });

    it("rechaza un identificador que no es un ObjectId, sin consultar la base de datos", async () => {
      for (const clienteId of ["abc", "g".repeat(24), 12345]) {
        const errores = await erroresDe({ ...valida(), clienteId });
        assert.equal(errores.clienteId?.name, "CastError", String(clienteId));
      }
      assert.equal(existe.mock.callCount(), 0);
    });

    it("al editar una mensualidad ya guardada no repite la consulta del cliente", async () => {
      const guardada = Membership.hydrate({ _id: oid(), ...valida() });
      guardada.valorRenovacion = 95000;
      await guardada.validate();

      assert.equal(existe.mock.callCount(), 0);
    });
  });

  describe("historial inmutable", () => {
    const guardada = () => Membership.hydrate({ _id: oid(), ...valida() });

    it("`valor` no se puede cambiar en una mensualidad ya guardada", async () => {
      const mensualidad = guardada();
      mensualidad.valor = 1;

      assert.equal(mensualidad.valor, 80000);
      await assert.rejects(
        mensualidad.validate(),
        (err) => err.errors.valor?.isImmutableError === true
      );
    });

    it("`clienteId` tampoco: una mensualidad no cambia de cliente", async () => {
      const mensualidad = guardada();
      mensualidad.clienteId = oid();

      assert.equal(String(mensualidad.clienteId), String(clienteId));
      await assert.rejects(
        mensualidad.validate(),
        (err) => err.errors.clienteId?.isImmutableError === true
      );
    });

    it("ni la modalidad, ni la duración, ni el número de orden: es lo que se contrató", async () => {
      for (const [campo, nuevo] of [
        ["modalidad", "anual"],
        ["duracionMeses", 12],
        ["secuencia", 2],
      ]) {
        const mensualidad = guardada();
        mensualidad[campo] = nuevo;

        assert.notEqual(mensualidad[campo], nuevo, campo);
        await assert.rejects(
          mensualidad.validate(),
          (err) => err.errors[campo]?.isImmutableError === true,
          campo
        );
      }
    });

    it("el error de inmutabilidad se traduce a un mensaje claro, sin valores", async () => {
      const mensualidad = guardada();
      mensualidad.valor = 123456;
      const err = await mensualidad.validate().catch((e) => e);
      const traducido = translateMongooseError(err);

      assert.equal(traducido.statusCode, 422);
      assert.deepEqual(traducido.details, [
        { campo: "valor", mensaje: "Este campo no se puede modificar." },
      ]);
      assert.ok(!JSON.stringify(traducido).includes("123456"));
    });

    it("updateOne descarta valor, clienteId y los campos del plan antes de llegar a MongoDB", async () => {
      const captura = capturarOperacion(Membership, "updateOne", {
        acknowledged: true,
        matchedCount: 1,
      });
      try {
        await Membership.updateOne(
          { _id: oid() },
          {
            $set: {
              valor: 1,
              clienteId: oid(),
              modalidad: "anual",
              duracionMeses: 12,
              secuencia: 9,
              valorRenovacion: 99000,
            },
          }
        );
        const { $set } = captura.llamadas[0][1];
        for (const campo of [
          "valor",
          "clienteId",
          "modalidad",
          "duracionMeses",
          "secuencia",
        ]) {
          assert.ok(!(campo in $set), campo);
        }
        assert.equal($set.valorRenovacion, 99000);
      } finally {
        captura.restaurar();
      }
    });

    it("`valorRenovacion` sí se puede ajustar, y al guardar solo cambia ese campo (el valor histórico no se toca)", async () => {
      const captura = capturarOperacion(Membership, "updateOne", {
        acknowledged: true,
        matchedCount: 1,
        modifiedCount: 1,
      });
      try {
        const mensualidad = guardada();
        mensualidad.valorRenovacion = 100000; // el gimnasio sube la tarifa
        await mensualidad.save();

        const { $set } = captura.llamadas[0][1];
        assert.deepEqual(Object.keys($set).sort(), [
          "updatedAt",
          "valorRenovacion",
        ]);
        assert.equal(mensualidad.valor, 80000);
      } finally {
        captura.restaurar();
      }
    });

    it("rechaza propiedades desconocidas: no se puede guardar un `estado`", () => {
      assert.throws(() => new Membership({ ...valida(), estado: "vigente" }), {
        name: "StrictModeError",
      });
      assert.throws(() => new Membership({ ...valida(), diasRestantes: 3 }), {
        name: "StrictModeError",
      });
    });
  });

  describe("índices", () => {
    const indice = (nombre) =>
      Membership.schema.indexes().find(([, opciones]) => opciones.name === nombre);

    it("un cliente no puede tener dos mensualidades que empiecen el mismo día", () => {
      assert.deepEqual(indice("cliente_inicio_unico"), [
        { clienteId: 1, fechaInicio: 1 },
        { unique: true, name: "cliente_inicio_unico" },
      ]);
    });

    it("un cliente no puede tener dos mensualidades con el mismo número de orden (la base de la protección contra operaciones simultáneas)", () => {
      assert.deepEqual(indice("cliente_secuencia_unica"), [
        { clienteId: 1, secuencia: 1 },
        {
          unique: true,
          name: "cliente_secuencia_unica",
          // Parcial: las mensualidades anteriores a la etapa 5 no tienen el campo.
          partialFilterExpression: { secuencia: { $gte: 1 } },
        },
      ]);
    });

    it("hay un índice para sacar la última mensualidad de cada cliente", () => {
      assert.deepEqual(indice("cliente_ultima"), [
        { clienteId: 1, fechaVencimiento: -1, fechaInicio: -1 },
        { name: "cliente_ultima" },
      ]);
    });

    it("hay un índice por fecha de vencimiento para los listados del panel", () => {
      assert.deepEqual(indice("vencimiento"), [
        { fechaVencimiento: 1 },
        { name: "vencimiento" },
      ]);
    });

    it("no hay más índices que esos cuatro", () => {
      assert.equal(Membership.schema.indexes().length, 4);
    });
  });

  describe("serialización", () => {
    it("las fechas salen como texto AAAA-MM-DD, sin horas ni zonas horarias", () => {
      const json = JSON.parse(JSON.stringify(new Membership(valida())));
      assert.equal(json.fechaInicio, "2027-01-01");
      assert.equal(json.fechaVencimiento, "2027-01-31");
      assert.equal(typeof json.valor, "number");
      assert.ok(!("__v" in json));
    });
  });
});
