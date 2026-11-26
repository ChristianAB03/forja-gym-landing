import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import {
  Admin,
  Client,
  MODELOS,
  Membership,
  initModels,
} from "../src/models/index.js";

describe("registro de modelos", () => {
  afterEach(() => mock.restoreAll());

  it("expone los tres modelos y cada uno vive en su colección", () => {
    assert.deepEqual(
      MODELOS.map((modelo) => [modelo.modelName, modelo.collection.collectionName]),
      [
        ["Client", "clientes"],
        ["Membership", "mensualidades"],
        ["Admin", "administradores"],
      ]
    );
    assert.equal(MODELOS[0], Client);
    assert.equal(MODELOS[1], Membership);
    assert.equal(MODELOS[2], Admin);
    assert.ok(Object.isFrozen(MODELOS));
  });

  it("todos los esquemas rechazan propiedades desconocidas y no llevan el campo __v", () => {
    for (const modelo of MODELOS) {
      assert.equal(modelo.schema.options.strict, "throw", modelo.modelName);
      assert.equal(modelo.schema.options.versionKey, false, modelo.modelName);
      assert.equal(modelo.schema.options.timestamps, true, modelo.modelName);
    }
  });

  it("los índices de todo el sistema son exactamente estos (añadir uno obliga a revisar esta lista)", () => {
    const indices = MODELOS.flatMap((modelo) =>
      modelo.schema.indexes().map(([campos, opciones]) => ({
        coleccion: modelo.collection.collectionName,
        nombre: opciones.name,
        campos,
        unico: opciones.unique === true,
      }))
    ).sort((a, b) => a.nombre.localeCompare(b.nombre));

    // Ordenados por nombre de índice.
    assert.deepEqual(indices, [
      {
        coleccion: "mensualidades",
        nombre: "cliente_inicio_unico",
        campos: { clienteId: 1, fechaInicio: 1 },
        unico: true,
      },
      {
        coleccion: "mensualidades",
        nombre: "cliente_secuencia_unica",
        campos: { clienteId: 1, secuencia: 1 },
        unico: true,
      },
      {
        coleccion: "mensualidades",
        nombre: "cliente_ultima",
        campos: { clienteId: 1, fechaVencimiento: -1, fechaInicio: -1 },
        unico: false,
      },
      {
        coleccion: "clientes",
        nombre: "codigo_cliente_unico",
        campos: { codigoCliente: 1 },
        unico: true,
      },
      {
        coleccion: "clientes",
        nombre: "documento_unico",
        campos: { documento: 1 },
        unico: true,
      },
      {
        coleccion: "administradores",
        nombre: "email_unico",
        campos: { email: 1 },
        unico: true,
      },
      {
        coleccion: "mensualidades",
        nombre: "vencimiento",
        campos: { fechaVencimiento: 1 },
        unico: false,
      },
    ]);
  });

  it("ningún campo declara `unique` por su cuenta: los índices únicos están todos a la vista", () => {
    for (const modelo of MODELOS) {
      for (const [ruta, tipo] of Object.entries(modelo.schema.paths)) {
        assert.equal(tipo.options.unique, undefined, `${modelo.modelName}.${ruta}`);
        assert.equal(tipo.options.index, undefined, `${modelo.modelName}.${ruta}`);
      }
    }
  });

  it("initModels inicializa TODOS los modelos y espera a que terminen", async () => {
    const terminados = [];
    for (const modelo of MODELOS) {
      mock.method(modelo, "init", async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        terminados.push(modelo.modelName);
      });
    }

    await initModels();

    assert.deepEqual(terminados.sort(), ["Admin", "Client", "Membership"]);
    for (const modelo of MODELOS)
      assert.equal(modelo.init.mock.callCount(), 1, modelo.modelName);
  });

  it("si MongoDB rechaza un índice, initModels falla: el servidor no arranca sin integridad", async () => {
    const fallo = Object.assign(
      new Error(
        "E11000 duplicate key error collection: forja.clientes index: documento_unico"
      ),
      {
        name: "MongoServerError",
        code: 11000,
      }
    );
    mock.method(Client, "init", async () => {});
    mock.method(Membership, "init", async () => {});
    mock.method(Admin, "init", async () => {
      throw fallo;
    });

    await assert.rejects(initModels(), fallo);
  });
});
