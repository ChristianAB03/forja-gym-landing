import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Admin } from "../src/models/Admin.js";
import { HASH_BCRYPT_DE_PRUEBA, capturarOperacion } from "./helpers.js";

const valido = () => ({
  nombre: "Laura Gómez",
  email: "laura@gym.com",
  passwordHash: HASH_BCRYPT_DE_PRUEBA,
});

async function erroresDe(datos) {
  try {
    await new Admin(datos).validate();
    return {};
  } catch (err) {
    return err.errors ?? { _: err };
  }
}

describe("Admin: datos y normalización", () => {
  it("acepta un administrador válido y rellena rol y estado", async () => {
    const admin = new Admin(valido());
    await admin.validate();

    assert.equal(admin.rol, "admin");
    assert.equal(admin.activo, true);
  });

  it("el correo se guarda normalizado: sin espacios y en minúsculas", async () => {
    const admin = new Admin({ ...valido(), email: "  Laura@GYM.Com " });
    await admin.validate();
    assert.equal(admin.email, "laura@gym.com");
  });

  it("el correo es obligatorio y debe ser válido", async () => {
    const sinCorreo = valido();
    delete sinCorreo.email;
    assert.match(
      (await erroresDe(sinCorreo)).email.message,
      /correo electrónico es obligatorio/
    );

    for (const email of [
      "",
      "   ",
      "laura",
      "laura@",
      "@gym.com",
      "laura@gym",
      "a b@gym.com",
    ]) {
      assert.ok(
        (await erroresDe({ ...valido(), email })).email,
        JSON.stringify(email)
      );
    }
  });

  it("el nombre es obligatorio", async () => {
    const sinNombre = valido();
    delete sinNombre.nombre;
    assert.match(
      (await erroresDe(sinNombre)).nombre.message,
      /nombre es obligatorio/
    );
  });

  it("solo admite los roles definidos", async () => {
    const errores = await erroresDe({ ...valido(), rol: "superadmin" });
    assert.deepEqual(Object.keys(errores), ["rol"]);
    assert.ok(!errores.rol.message.includes("superadmin"));
  });

  it("la colección se llama `administradores` y lleva marcas de tiempo", () => {
    assert.equal(Admin.collection.collectionName, "administradores");
    assert.ok(Admin.schema.path("createdAt") && Admin.schema.path("updatedAt"));
  });

  it("el correo es único (índice de MongoDB) y las búsquedas lo normalizan igual", async () => {
    assert.deepEqual(
      Admin.schema.indexes().find(([campos]) => "email" in campos),
      [{ email: 1 }, { unique: true, name: "email_unico" }]
    );

    const captura = capturarOperacion(Admin, "findOne");
    try {
      await Admin.findOne({ email: "  LAURA@Gym.COM " });
      assert.deepEqual(captura.llamadas[0][0], { email: "laura@gym.com" });
    } finally {
      captura.restaurar();
    }
  });
});

describe("Admin: la contraseña solo existe como hash", () => {
  it("exige el hash", async () => {
    const sinHash = valido();
    delete sinHash.passwordHash;
    assert.match(
      (await erroresDe(sinHash)).passwordHash.message,
      /contraseña cifrada es obligatoria/
    );
  });

  it("rechaza una contraseña en texto plano asignada por error a passwordHash, sin repetirla", async () => {
    for (const passwordHash of [
      "ContraseñaSecreta123!",
      "password",
      "e3b0c44298fc1c149afbf4c8996fb924",
    ]) {
      const errores = await erroresDe({ ...valido(), passwordHash });
      assert.deepEqual(Object.keys(errores), ["passwordHash"], passwordHash);
      assert.match(errores.passwordHash.message, /hash bcrypt/);
      assert.ok(!errores.passwordHash.message.includes(passwordHash));
    }
  });

  it("el esquema no tiene ningún campo `password`: no hay dónde guardar texto plano", () => {
    assert.equal(Admin.schema.path("password"), undefined);
    assert.throws(
      () => new Admin({ ...valido(), password: "ContraseñaSecreta123!" }),
      {
        name: "StrictModeError",
      }
    );
  });

  it("passwordHash no sale en las consultas normales (select: false)", async () => {
    assert.equal(Admin.schema.path("passwordHash").options.select, false);

    const captura = capturarOperacion(Admin, "findOne");
    try {
      await Admin.findOne({ email: "laura@gym.com" });
      await Admin.findOne({ email: "laura@gym.com" }).select("+passwordHash"); // solo al iniciar sesión (etapa 4)

      assert.deepEqual(captura.llamadas[0][1].projection, { passwordHash: 0 });
      assert.equal(captura.llamadas[1][1].projection, undefined);
    } finally {
      captura.restaurar();
    }
  });

  it("toJSON elimina siempre passwordHash, aunque se hubiera cargado", () => {
    const admin = new Admin(valido());
    assert.equal(admin.passwordHash, HASH_BCRYPT_DE_PRUEBA); // está cargado en memoria…

    const json = admin.toJSON();
    assert.ok(!("passwordHash" in json));
    assert.ok(!JSON.stringify(admin).includes(HASH_BCRYPT_DE_PRUEBA));
    assert.ok(!JSON.stringify({ admin }).includes("passwordHash"));
    assert.equal(json.email, "laura@gym.com");
  });

  it("toObject() sí lo conserva: es para código interno, no para responder por HTTP", () => {
    assert.equal(
      new Admin(valido()).toObject().passwordHash,
      HASH_BCRYPT_DE_PRUEBA
    );
  });

  it("guarda solo los campos previstos", () => {
    assert.deepEqual(Object.keys(Admin.schema.paths).sort(), [
      "_id",
      "activo",
      "createdAt",
      "email",
      "nombre",
      "passwordHash",
      "rol",
      "updatedAt",
    ]);
  });
});
