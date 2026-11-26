import assert from "node:assert/strict";
import { describe, it } from "node:test";
import mongoose from "../src/config/mongoose.js";
import { Admin } from "../src/models/index.js";
import { createAdminRepository } from "../src/repositories/admin.repository.js";
import { hashPassword } from "../src/services/password.service.js";
import { COSTE_RAPIDO, passwordAleatoria } from "./auth.helpers.js";
import { HASH_BCRYPT_DE_PRUEBA, capturarOperacion } from "./helpers.js";

/*
 * El repositorio REAL con el modelo REAL de Mongoose, sin base de datos: se
 * intercepta el driver para ver exactamente qué consulta saldría hacia MongoDB.
 */
const repo = createAdminRepository();

const crudo = (extra = {}) => ({
  _id: new mongoose.Types.ObjectId(),
  nombre: "Laura Gómez",
  email: "laura@gym.com",
  passwordHash: HASH_BCRYPT_DE_PRUEBA,
  rol: "admin",
  activo: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...extra,
});

/** Ejecuta `accion` con el método del driver interceptado y siempre lo restaura. */
async function interceptando(metodo, respuesta, accion) {
  const captura = capturarOperacion(Admin, metodo, respuesta);
  try {
    const resultado = await accion(captura);
    return { resultado, llamadas: captura.llamadas };
  } finally {
    captura.restaurar();
  }
}

describe("adminRepository.findByEmailWithHash", () => {
  it("busca por el correo NORMALIZADO y pide el hash (es la única consulta que lo trae)", async () => {
    const { resultado, llamadas } = await interceptando("findOne", crudo(), () =>
      repo.findByEmailWithHash("  LAURA@Gym.COM ")
    );

    assert.equal(llamadas.length, 1);
    assert.deepEqual(llamadas[0][0], { email: "laura@gym.com" });
    assert.equal(
      llamadas[0][1].projection,
      undefined,
      "no debe excluir passwordHash"
    );
    assert.equal(resultado.passwordHash, HASH_BCRYPT_DE_PRUEBA);
  });

  it("aunque el documento traiga el hash, lo que se serializa NUNCA lo lleva", async () => {
    const { resultado } = await interceptando("findOne", crudo(), () =>
      repo.findByEmailWithHash("laura@gym.com")
    );

    assert.ok(!("passwordHash" in resultado.toJSON()));
    assert.ok(!JSON.stringify(resultado).includes(HASH_BCRYPT_DE_PRUEBA));
    assert.ok(
      !JSON.stringify({ admin: resultado, sesion: { admin: resultado } }).includes(
        "passwordHash"
      )
    );
  });

  it("devuelve null si no existe", async () => {
    const { resultado } = await interceptando("findOne", null, () =>
      repo.findByEmailWithHash("nadie@gym.com")
    );
    assert.equal(resultado, null);
  });

  it("un operador de MongoDB en lugar del correo NO llega a la base de datos (sanitizeFilter + CastError)", async () => {
    const ataques = [
      { $ne: null },
      { $gt: "" },
      { $regex: ".*" },
      { $in: ["laura@gym.com"] },
      ["laura@gym.com"],
    ];

    for (const ataque of ataques) {
      const { llamadas } = await interceptando("findOne", crudo(), async () => {
        await assert.rejects(
          () => repo.findByEmailWithHash(ataque),
          (err) => err.name === "CastError",
          JSON.stringify(ataque)
        );
      });
      assert.equal(
        llamadas.length,
        0,
        `se consultó la base con ${JSON.stringify(ataque)}`
      );
    }
  });
});

describe("adminRepository.findById", () => {
  it("excluye passwordHash en la consulta: el hash no se carga en cada solicitud", async () => {
    const id = new mongoose.Types.ObjectId();
    const { llamadas } = await interceptando("findOne", null, () =>
      repo.findById(String(id))
    );

    assert.equal(llamadas.length, 1);
    assert.deepEqual(llamadas[0][1].projection, { passwordHash: 0 });
    assert.equal(String(llamadas[0][0]._id), String(id));
  });

  it("devuelve el administrador sin hash (como lo entrega MongoDB con esa proyección)", async () => {
    const sinHash = crudo();
    delete sinHash.passwordHash;
    const { resultado } = await interceptando("findOne", sinHash, () =>
      repo.findById(String(sinHash._id))
    );

    assert.equal(resultado.email, "laura@gym.com");
    assert.equal(resultado.passwordHash, undefined);
  });

  it("devuelve null si no existe", async () => {
    const { resultado } = await interceptando("findOne", null, () =>
      repo.findById(String(new mongoose.Types.ObjectId()))
    );
    assert.equal(resultado, null);
  });

  it("un id que no es un ObjectId, o un operador, no llega a la base de datos", async () => {
    for (const malo of [
      "no-es-un-id",
      "123",
      "{$ne:null}",
      { $ne: null },
      { $gt: "" },
    ]) {
      const { llamadas } = await interceptando("findOne", crudo(), async () => {
        await assert.rejects(
          () => repo.findById(malo),
          (err) => err.name === "CastError",
          JSON.stringify(malo)
        );
      });
      assert.equal(llamadas.length, 0);
    }
  });
});

describe("adminRepository.existsByEmail", () => {
  it("responde true/false según lo que devuelva la base y solo pide el _id", async () => {
    const existe = await interceptando(
      "findOne",
      { _id: new mongoose.Types.ObjectId() },
      () => repo.existsByEmail("LAURA@gym.com ")
    );
    assert.equal(existe.resultado, true);
    assert.deepEqual(existe.llamadas[0][0], { email: "laura@gym.com" });
    assert.deepEqual(existe.llamadas[0][1].projection, { _id: 1 });

    const noExiste = await interceptando("findOne", null, () =>
      repo.existsByEmail("nadie@gym.com")
    );
    assert.equal(noExiste.resultado, false);
  });

  it("un operador en lugar del correo no llega a la base de datos", async () => {
    const { llamadas } = await interceptando("findOne", { _id: 1 }, async () => {
      await assert.rejects(
        () => repo.existsByEmail({ $ne: null }),
        (err) => err.name === "CastError"
      );
    });
    assert.equal(llamadas.length, 0);
  });
});

describe("adminRepository.create", () => {
  it("guarda el hash bcrypt, rol y estado, con nombre y correo normalizados", async () => {
    const passwordHash = await hashPassword(passwordAleatoria(), {
      cost: COSTE_RAPIDO,
    });
    const { llamadas, resultado } = await interceptando(
      "insertOne",
      { acknowledged: true },
      () =>
        repo.create({
          nombre: "  Laura   Gómez ",
          email: " LAURA@Gym.com",
          passwordHash,
          rol: "admin",
          activo: true,
        })
    );

    assert.equal(llamadas.length, 1);
    const guardado = llamadas[0][0];
    assert.equal(guardado.nombre, "Laura Gómez");
    assert.equal(guardado.email, "laura@gym.com");
    assert.equal(guardado.passwordHash, passwordHash);
    assert.equal(guardado.rol, "admin");
    assert.equal(guardado.activo, true);
    assert.ok(!("password" in guardado));
    assert.ok(!("passwordHash" in resultado.toJSON()));
  });

  it("NO guarda nada si «passwordHash» es una contraseña en texto plano", async () => {
    // Valores reconocibles: «password» no sirve, porque es parte del NOMBRE del campo (passwordHash).
    for (const textoPlano of [
      passwordAleatoria(),
      "valor-distintivo-123",
      "ContraseñaSecreta123!",
    ]) {
      const { llamadas } = await interceptando(
        "insertOne",
        { acknowledged: true },
        async () => {
          await assert.rejects(
            () =>
              repo.create({
                nombre: "Laura Gómez",
                email: "laura@gym.com",
                passwordHash: textoPlano,
                rol: "admin",
              }),
            (err) => {
              assert.equal(err.name, "ValidationError");
              assert.ok(
                !err.message.includes(textoPlano),
                "el error repite la contraseña"
              );
              return true;
            }
          );
        }
      );
      assert.equal(llamadas.length, 0, "se escribió una contraseña en texto plano");
    }
  });

  it("no existe dónde guardar una contraseña: un campo `password` hace fallar el guardado", async () => {
    const { llamadas } = await interceptando(
      "insertOne",
      { acknowledged: true },
      async () => {
        await assert.rejects(
          () =>
            repo.create({
              nombre: "Laura Gómez",
              email: "laura@gym.com",
              passwordHash: HASH_BCRYPT_DE_PRUEBA,
              password: passwordAleatoria(),
            }),
          (err) => err.name === "StrictModeError"
        );
      }
    );
    assert.equal(llamadas.length, 0);
  });

  it("rechaza un rol que no existe y un correo mal formado", async () => {
    for (const malo of [
      { rol: "superadmin" },
      { rol: "" },
      { email: "no-es-correo" },
    ]) {
      const { llamadas } = await interceptando(
        "insertOne",
        { acknowledged: true },
        async () => {
          await assert.rejects(
            () =>
              repo.create({
                nombre: "Laura Gómez",
                email: "laura@gym.com",
                passwordHash: HASH_BCRYPT_DE_PRUEBA,
                ...malo,
              }),
            (err) => err.name === "ValidationError"
          );
        }
      );
      assert.equal(llamadas.length, 0, JSON.stringify(malo));
    }
  });
});
