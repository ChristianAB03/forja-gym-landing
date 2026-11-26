import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import mongoose from "../src/config/mongoose.js";
import { Client } from "../src/models/Client.js";
import { esCodigoClienteValido } from "../src/utils/codigoCliente.js";
import { translateMongooseError } from "../src/utils/mongooseErrors.js";
import { capturarOperacion } from "./helpers.js";

const oid = () => new mongoose.Types.ObjectId();
const valido = { nombre: "Ana Pérez", documento: "1012345678" };

/** Valida un cliente y devuelve los errores por campo (o {} si es válido). */
async function erroresDe(datos) {
  try {
    await new Client(datos).validate();
    return {};
  } catch (err) {
    return err.errors ?? { _: err };
  }
}

describe("Client: creación y normalización", () => {
  it("acepta un cliente válido y rellena lo que falta", async () => {
    const cliente = new Client({
      nombre: "  Ana   Pérez ",
      documento: "1.012.345.678",
      telefono: "+57 (300) 123-4567",
      email: " ANA@Correo.COM ",
    });
    await cliente.validate();

    assert.equal(cliente.nombre, "Ana Pérez");
    assert.equal(cliente.documento, "1012345678");
    assert.equal(cliente.telefono, "573001234567");
    assert.equal(cliente.email, "ana@correo.com");
    assert.equal(cliente.activo, true);
    assert.equal(esCodigoClienteValido(cliente.codigoCliente), true);
  });

  it("solo exige nombre y documento: teléfono y correo son opcionales", async () => {
    const cliente = new Client(valido);
    await cliente.validate();
    assert.equal(cliente.telefono, undefined);
    assert.equal(cliente.email, undefined);
  });

  it("un teléfono o correo vacío no se guarda como cadena vacía", async () => {
    const cliente = new Client({ ...valido, telefono: "  ", email: "" });
    await cliente.validate();
    assert.ok(!("telefono" in cliente.toObject()));
    assert.ok(!("email" in cliente.toObject()));
  });

  it("el documento se almacena como texto, aunque llegue como número", async () => {
    assert.equal(Client.schema.path("documento").instance, "String");
    const cliente = new Client({ nombre: "Ana Pérez", documento: 1012345678 });
    assert.equal(typeof cliente.documento, "string");
  });

  it("exige nombre y documento, cada uno con su mensaje", async () => {
    const errores = await erroresDe({});
    assert.match(errores.nombre.message, /nombre es obligatorio/);
    assert.match(errores.documento.message, /documento es obligatorio/);
    assert.equal(errores.codigoCliente, undefined); // lo genera el sistema
  });

  it("rechaza nombres, documentos, teléfonos y correos inválidos", async () => {
    const errores = await erroresDe({
      nombre: "Ana 99 <b>",
      documento: "12",
      telefono: "123",
      email: "no-es-un-correo",
    });
    assert.deepEqual(Object.keys(errores).sort(), [
      "documento",
      "email",
      "nombre",
      "telefono",
    ]);
  });

  it("permite desactivar al cliente (no se borra: conserva su historial)", async () => {
    const cliente = new Client({ ...valido, activo: false });
    await cliente.validate();
    assert.equal(cliente.activo, false);
  });

  it("guarda solo los datos personales imprescindibles (más un campo derivado para buscar)", () => {
    assert.deepEqual(Object.keys(Client.schema.paths).sort(), [
      "_id",
      "activo",
      "codigoCliente",
      "createdAt",
      "documento",
      "email",
      "nombre",
      "nombreBusqueda", // derivado de `nombre`, no es un dato del cliente
      "telefono",
      "updatedAt",
    ]);
  });

  it("la colección se llama `clientes` y lleva marcas de tiempo", () => {
    assert.equal(Client.collection.collectionName, "clientes");
    assert.ok(Client.schema.path("createdAt"));
    assert.ok(Client.schema.path("updatedAt"));
  });
});

describe("Client: código de cliente", () => {
  it("se genera solo, con formato válido y distinto en cada cliente", () => {
    const codigos = new Set();
    for (let i = 0; i < 1_000; i++) {
      const { codigoCliente } = new Client(valido);
      assert.equal(esCodigoClienteValido(codigoCliente), true);
      codigos.add(codigoCliente);
    }
    assert.equal(codigos.size, 1_000);
  });

  it("si se indica uno, se normaliza: mayúsculas, sin guiones ni espacios", async () => {
    const cliente = new Client({ ...valido, codigoCliente: " fg-aaaaa-bbbbb " });
    await cliente.validate();
    assert.equal(cliente.codigoCliente, "FGAAAAABBBBB");
  });

  it("rechaza un código con formato inválido", async () => {
    for (const codigoCliente of [
      "1012345678",
      "FG-123",
      "XX-AAAAA-BBBBB",
      "FG-00000-OOOOO",
    ]) {
      const errores = await erroresDe({ ...valido, codigoCliente });
      assert.ok(errores.codigoCliente, codigoCliente);
    }
  });

  it("no es la cédula ni se deriva de ella", () => {
    const a = new Client({ nombre: "Ana Pérez", documento: "1012345678" });
    const b = new Client({ nombre: "Ana Pérez", documento: "1012345678" });
    assert.notEqual(a.codigoCliente, b.codigoCliente);
    assert.ok(!a.codigoCliente.includes("1012345678"));
  });

  it("es inmutable: en un cliente existente no se puede cambiar", async () => {
    const existente = Client.hydrate({
      _id: oid(),
      nombre: "Ana Pérez",
      codigoCliente: "FGAAAAAAAAAA",
    });
    existente.codigoCliente = "FGBBBBBBBBBB";

    assert.equal(existente.codigoCliente, "FGAAAAAAAAAA");
    await assert.rejects(
      existente.validate(),
      (err) => err.errors.codigoCliente?.isImmutableError === true
    );
  });

  it("tampoco con updateOne: el cambio se descarta antes de llegar a MongoDB", async () => {
    const captura = capturarOperacion(Client, "updateOne", {
      acknowledged: true,
      matchedCount: 1,
    });
    try {
      await Client.updateOne(
        { _id: oid() },
        { $set: { codigoCliente: "FGBBBBBBBBBB", activo: false } }
      );
      const [, actualizacion] = captura.llamadas[0];
      assert.ok(!("codigoCliente" in actualizacion.$set));
      assert.equal(actualizacion.$set.activo, false);
    } finally {
      captura.restaurar();
    }
  });
});

describe("Client: integridad y protecciones", () => {
  afterEach(() => {
    delete Client.collection.findOne;
  });

  it("declara índices únicos para el documento y para el código", () => {
    const indices = Client.schema.indexes();
    assert.deepEqual(
      indices.find(([campos]) => "documento" in campos),
      [{ documento: 1 }, { unique: true, name: "documento_unico" }]
    );
    assert.deepEqual(
      indices.find(([campos]) => "codigoCliente" in campos),
      [{ codigoCliente: 1 }, { unique: true, name: "codigo_cliente_unico" }]
    );
  });

  it("rechaza propiedades que no están en el esquema (strict: throw)", () => {
    assert.throws(() => new Client({ ...valido, rol: "admin" }), {
      name: "StrictModeError",
    });
    assert.throws(() => new Client({ ...valido, passwordHash: "x" }), {
      name: "StrictModeError",
    });
  });

  it("el documento no sale en ninguna consulta salvo que se pida con +documento", async () => {
    assert.equal(Client.schema.path("documento").options.select, false);

    const captura = capturarOperacion(Client, "findOne");
    await Client.findOne({ codigoCliente: "FGAAAAAAAAAA" });
    await Client.findOne({ codigoCliente: "FGAAAAAAAAAA" }).select("+documento");

    // `nombreBusqueda` también está oculto: es un campo derivado interno.
    assert.deepEqual(captura.llamadas[0][1].projection, {
      documento: 0,
      nombreBusqueda: 0,
    });
    assert.deepEqual(captura.llamadas[1][1].projection, { nombreBusqueda: 0 });
  });

  it("las búsquedas normalizan igual que el guardado: se encuentra por cualquier forma de escribirlo", async () => {
    const captura = capturarOperacion(Client, "findOne");
    await Client.findOne({ documento: " 1.012.345.678 " });
    await Client.findOne({ codigoCliente: "fg-aaaaa-bbbbb" });

    assert.deepEqual(captura.llamadas[0][0], { documento: "1012345678" });
    assert.deepEqual(captura.llamadas[1][0], { codigoCliente: "FGAAAAABBBBB" });
  });

  it("una consulta con operadores enviados por el usuario se rechaza antes de llegar a MongoDB", async () => {
    const captura = capturarOperacion(Client, "findOne");

    for (const filtro of [
      { codigoCliente: { $ne: null } },
      { codigoCliente: { $regex: ".*" } },
      { documento: { $gt: "" } },
    ]) {
      await assert.rejects(Client.findOne(filtro), { name: "CastError" });
    }
    assert.equal(captura.llamadas.length, 0, "ninguna consulta llegó al driver");
  });

  it("una consulta con un campo inexistente (un error de tipeo) lanza en lugar de devolver clientes", async () => {
    await assert.rejects(Client.findOne({ codigoClient: "FGAAAAAAAAAA" }), {
      name: "StrictModeError",
    });
  });

  it("los errores no reflejan lo que envió el usuario", async () => {
    const errores = await erroresDe({
      nombre: "SENTINELA<>1",
      documento: "SENTINELA<>",
      telefono: "SENTINELA",
      email: "SENTINELA",
    });
    const traducido = translateMongooseError({
      name: "ValidationError",
      errors: errores,
    });

    assert.equal(traducido.statusCode, 422);
    assert.equal(traducido.details.length, 4);
    assert.ok(!JSON.stringify(traducido.details).includes("SENTINELA"));
  });
});
