import assert from "node:assert/strict";
import { describe, it } from "node:test";
import mongoose from "../src/config/mongoose.js";

/*
 * Fija el comportamiento de seguridad de Mongoose que las etapas 3-6 darán por
 * hecho. Si alguien quita `mongoose.set(...)` de src/config/mongoose.js, estas
 * pruebas fallan. No necesitan MongoDB: Mongoose valida el filtro ANTES de
 * enviarlo, y una consulta válida se queda esperando conexión (buffer) hasta
 * que vence bufferTimeoutMS.
 */
mongoose.set("bufferTimeoutMS", 300);

const Prueba = mongoose.model(
  "PruebaDeSeguridad",
  new mongoose.Schema({ codigo: String })
);

describe("Ajustes de seguridad de Mongoose", () => {
  it("un filtro con un campo inexistente lanza error (strictQuery: 'throw')", async () => {
    await assert.rejects(Prueba.findOne({ codgio: "FG-1" }).exec(), {
      name: "StrictModeError",
    });
  });

  it("un operador enviado por el usuario se rechaza: { $ne: null } no devuelve 'cualquier cliente'", async () => {
    await assert.rejects(Prueba.findOne({ codigo: { $ne: null } }).exec(), {
      name: "CastError",
    });
    await assert.rejects(Prueba.findOne({ codigo: { $regex: ".*" } }).exec(), {
      name: "CastError",
    });
  });

  it("un filtro legítimo pasa la validación y llega al driver", async () => {
    // Sin conexión, llegar al driver significa quedarse en el buffer hasta el timeout.
    await assert.rejects(Prueba.findOne({ codigo: "FG-1" }).exec(), {
      name: "MongooseError",
      message: /buffering timed out/,
    });
  });

  it("un operador escrito por el propio código se permite con mongoose.trusted()", async () => {
    await assert.rejects(
      Prueba.findOne({ codigo: mongoose.trusted({ $ne: null }) }).exec(),
      { name: "MongooseError", message: /buffering timed out/ }
    );
  });
});
