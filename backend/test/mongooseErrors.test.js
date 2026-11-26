import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import express from "express";
import { loadConfig } from "../src/config/env.js";
import { createErrorHandler } from "../src/middlewares/errorHandler.js";
import { Admin } from "../src/models/Admin.js";
import { Client } from "../src/models/Client.js";
import { Membership } from "../src/models/Membership.js";
import { AppError } from "../src/utils/AppError.js";
import { translateMongooseError } from "../src/utils/mongooseErrors.js";
import { HASH_BCRYPT_DE_PRUEBA, TEST_ENV, serve } from "./helpers.js";

/** Un error de clave duplicada con la forma que entrega el driver de MongoDB. */
function duplicado(keyPattern, keyValue) {
  return Object.assign(
    new Error(
      `E11000 duplicate key error collection: forja.coleccion dup key: ${JSON.stringify(keyValue)}`
    ),
    { name: "MongoServerError", code: 11000, keyPattern, keyValue }
  );
}

describe("translateMongooseError", () => {
  it("un ValidationError de Mongoose pasa a 422 con un detalle por campo", async () => {
    const err = await new Client({ nombre: "1", documento: "x" })
      .validate()
      .catch((e) => e);
    const traducido = translateMongooseError(err);

    assert.ok(traducido instanceof AppError);
    assert.equal(traducido.statusCode, 422);
    assert.equal(traducido.code, "VALIDATION_ERROR");
    assert.deepEqual(traducido.details.map((d) => d.campo).sort(), [
      "documento",
      "nombre",
    ]);
    assert.match(
      traducido.details.find((d) => d.campo === "nombre").mensaje,
      /entre 2 y 100 caracteres/
    );
  });

  it("un error de formato dentro de la validación usa un mensaje genérico, sin el valor recibido", async () => {
    const err = await new Membership({ valor: "ochenta mil" })
      .validate()
      .catch((e) => e);
    const traducido = translateMongooseError(err);

    const detalle = traducido.details.find((d) => d.campo === "valor");
    assert.equal(detalle.mensaje, "El valor no tiene un formato válido.");
    assert.ok(!JSON.stringify(traducido).includes("ochenta mil"));
  });

  it("un CastError de una consulta (id que no es un ObjectId) pasa a 400", async () => {
    const err = await Client.findById("esto-no-es-un-id").catch((e) => e);
    const traducido = translateMongooseError(err);

    assert.equal(err.name, "CastError");
    assert.equal(traducido.statusCode, 400);
    assert.equal(traducido.code, "INVALID_VALUE");
    assert.equal(traducido.details[0].campo, "_id");
    assert.ok(!JSON.stringify(traducido).includes("esto-no-es-un-id"));
  });

  it("una clave duplicada pasa a 409 con un mensaje por restricción y SIN el valor duplicado", () => {
    const casos = [
      [
        { documento: 1 },
        { documento: "1012345678" },
        /Ya existe un cliente con ese documento/,
      ],
      [
        { codigoCliente: 1 },
        { codigoCliente: "FGAAAAAAAAAA" },
        /código de cliente generado ya existe/,
      ],
      [
        { email: 1 },
        { email: "laura@gym.com" },
        /Ya existe un administrador con ese correo/,
      ],
      [
        { clienteId: 1, fechaInicio: 1 },
        { clienteId: "65f1a2b3c4d5e6f7a8b9c0d1", fechaInicio: "2027-01-01" },
        /ya tiene una mensualidad que empieza ese día/,
      ],
    ];

    for (const [patron, valores, mensaje] of casos) {
      const traducido = translateMongooseError(duplicado(patron, valores));

      assert.equal(traducido.statusCode, 409);
      assert.equal(traducido.code, "DUPLICATE_KEY");
      assert.match(traducido.message, mensaje);
      assert.deepEqual(
        traducido.details.map((d) => d.campo).sort(),
        Object.keys(patron).sort()
      );
      for (const valor of Object.values(valores)) {
        assert.ok(!JSON.stringify(traducido).includes(valor), `filtra ${valor}`);
      }
    }
  });

  it("una clave duplicada desconocida usa un mensaje genérico, y sin keyPattern no inventa detalles", () => {
    assert.equal(
      translateMongooseError(duplicado({ otraCosa: 1 }, { otraCosa: "x" })).message,
      "Ya existe un registro con ese valor."
    );
    const sinPatron = translateMongooseError(
      Object.assign(new Error("E11000"), { code: 11000 })
    );
    assert.equal(sinPatron.statusCode, 409);
    assert.equal(sinPatron.details, undefined);
  });

  it("devuelve null para todo lo demás (será un 500 o lo gestionará otro)", () => {
    for (const err of [
      new Error("x"),
      new TypeError("y"),
      new AppError(404, "z"),
      null,
      undefined,
      "texto",
      {},
    ]) {
      assert.equal(translateMongooseError(err), null, String(err));
    }
  });

  it("ningún modelo refleja lo que recibe en sus mensajes de error", async () => {
    const intentos = [
      new Client({
        nombre: "SENTINELA<>1",
        documento: "SENTINELA<>",
        telefono: "SENTINELA",
        email: "SENTINELA",
      }),
      new Membership({
        clienteId: "SENTINELA",
        fechaInicio: "SENTINELA",
        fechaVencimiento: "SENTINELA",
        valor: "SENTINELA",
        valorRenovacion: "SENTINELA",
      }),
      new Admin({
        nombre: "SENTINELA<>1",
        email: "SENTINELA",
        passwordHash: "SENTINELA",
        rol: "SENTINELA",
      }),
    ];

    for (const documento of intentos) {
      const err = await documento.validate().catch((e) => e);
      const traducido = translateMongooseError(err);
      assert.equal(traducido.statusCode, 422, documento.constructor.modelName);
      assert.ok(traducido.details.length >= 3, documento.constructor.modelName);
      assert.ok(
        !JSON.stringify(traducido).includes("SENTINELA"),
        `${documento.constructor.modelName} refleja el valor recibido`
      );
    }
  });
});

describe("el manejador central de errores los entiende", () => {
  afterEach(() => mock.restoreAll());

  async function iniciar() {
    const config = loadConfig({
      ...TEST_ENV,
      NODE_ENV: "production",
      FRONTEND_URL: "https://x.example",
    });
    const app = express();

    app.get("/validacion", async () => {
      await new Client({ nombre: "1" }).validate();
    });
    app.get("/duplicado", () => {
      throw duplicado({ documento: 1 }, { documento: "1012345678" });
    });
    app.get("/id", async () => {
      await Client.findById("no-es-un-id");
    });
    app.get("/hash", async () => {
      await new Admin({
        nombre: "Laura Gómez",
        email: "laura@gym.com",
        passwordHash: "ContraseñaSecreta1!",
      }).validate();
    });
    app.get("/interno", () => {
      throw new Error("fallo inesperado");
    });
    app.use(createErrorHandler(config));
    return serve(app);
  }

  it("validación -> 422, duplicado -> 409, formato -> 400: JSON uniforme y sin ruido en los logs", async () => {
    const spy = mock.method(console, "error", () => {});
    const app = await iniciar();
    try {
      const validacion = await app.request("/validacion");
      assert.equal(validacion.status, 422);
      assert.equal(validacion.json().code, "VALIDATION_ERROR");
      assert.ok(validacion.json().details.length >= 2);

      const dup = await app.request("/duplicado");
      assert.equal(dup.status, 409);
      assert.deepEqual(dup.json(), {
        success: false,
        message: "Ya existe un cliente con ese documento.",
        code: "DUPLICATE_KEY",
        details: [
          {
            campo: "documento",
            mensaje: "Ya existe un cliente con ese documento.",
          },
        ],
      });
      assert.ok(!dup.text.includes("1012345678"));

      const id = await app.request("/id");
      assert.equal(id.status, 400);
      assert.equal(id.json().code, "INVALID_VALUE");

      assert.equal(
        spy.mock.callCount(),
        0,
        "los errores esperados no se registran como fallos del servidor"
      );
    } finally {
      await app.close();
    }
  });

  it("una contraseña en texto plano asignada a passwordHash se rechaza y no se repite en la respuesta", async () => {
    const app = await iniciar();
    try {
      const res = await app.request("/hash");
      assert.equal(res.status, 422);
      assert.ok(res.json().details.some((d) => d.campo === "passwordHash"));
      assert.ok(!res.text.includes("ContraseñaSecreta1!"));
      assert.ok(!res.text.includes(HASH_BCRYPT_DE_PRUEBA));
    } finally {
      await app.close();
    }
  });

  it("un fallo inesperado sigue siendo un 500 genérico", async () => {
    mock.method(console, "error", () => {});
    const app = await iniciar();
    try {
      const res = await app.request("/interno");
      assert.equal(res.status, 500);
      assert.equal(res.json().code, "INTERNAL_ERROR");
    } finally {
      await app.close();
    }
  });
});
