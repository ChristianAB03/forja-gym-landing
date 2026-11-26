import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createAdminService } from "../src/services/admin.service.js";
import { hashPassword, verifyPassword } from "../src/services/password.service.js";
import { AppError } from "../src/utils/AppError.js";
import { esHashBcryptValido } from "../src/validators/admin.validator.js";
import {
  COSTE_RAPIDO,
  crearAdminDePrueba,
  crearRepositorioEnMemoria,
  passwordAleatoria,
} from "./auth.helpers.js";

const hashRapido = (password) => hashPassword(password, { cost: COSTE_RAPIDO });
const fuerte = () => `Zq${passwordAleatoria()}`;

function servicio(admins = []) {
  const repo = crearRepositorioEnMemoria(admins);
  return {
    repo,
    service: createAdminService({ adminRepository: repo, hash: hashRapido }),
  };
}

async function falla(promesa) {
  try {
    await promesa;
  } catch (err) {
    return err;
  }
  return assert.fail("debía rechazarse");
}

describe("adminService.createAdmin", () => {
  it("crea el administrador y devuelve SOLO sus datos públicos", async () => {
    const { service, repo } = servicio();
    const password = fuerte();
    const creado = await service.createAdmin({
      nombre: "Laura Gómez",
      email: "laura@forja-prueba.test",
      password,
    });

    assert.deepEqual(Object.keys(creado).sort(), ["email", "id", "nombre", "rol"]);
    assert.equal(creado.nombre, "Laura Gómez");
    assert.equal(creado.email, "laura@forja-prueba.test");
    assert.equal(creado.rol, "admin");
    assert.equal(repo.almacen.size, 1);
    assert.ok(!JSON.stringify(creado).includes(password));
    assert.ok(!/hash|password/i.test(JSON.stringify(creado)));
  });

  it("guarda un hash bcrypt, nunca la contraseña; el hash verifica y es distinto de la contraseña", async () => {
    const { service, repo } = servicio();
    const password = fuerte();
    await service.createAdmin({
      nombre: "Laura Gómez",
      email: "laura@forja-prueba.test",
      password,
    });

    const [guardado] = [...repo.almacen.values()];
    assert.ok(esHashBcryptValido(guardado.passwordHash));
    assert.notEqual(guardado.passwordHash, password);
    assert.ok(
      !JSON.stringify(guardado).includes(password),
      "la contraseña está en el registro"
    );
    assert.equal(await verifyPassword(password, guardado.passwordHash), true);
    assert.equal(
      await verifyPassword(`${password}x`, guardado.passwordHash),
      false
    );
  });

  it("la cuenta nace activa y con el rol admin", async () => {
    const { service, repo } = servicio();
    await service.createAdmin({
      nombre: "Laura Gómez",
      email: "laura@forja-prueba.test",
      password: fuerte(),
    });

    const [guardado] = [...repo.almacen.values()];
    assert.equal(guardado.activo, true);
    assert.equal(guardado.rol, "admin");
  });

  it("normaliza nombre y correo (espacios y mayúsculas)", async () => {
    const { service, repo } = servicio();
    const creado = await service.createAdmin({
      nombre: "  Laura    Gómez ",
      email: "  Laura@Forja-Prueba.TEST ",
      password: fuerte(),
    });

    assert.equal(creado.nombre, "Laura Gómez");
    assert.equal(creado.email, "laura@forja-prueba.test");
    assert.equal([...repo.almacen.values()][0].email, "laura@forja-prueba.test");
  });

  it("IGNORA el rol, el estado y el hash que se le pasen: el alta siempre es admin activo con hash propio", async () => {
    const { service, repo } = servicio();
    const password = fuerte();
    await service.createAdmin({
      nombre: "Laura Gómez",
      email: "laura@forja-prueba.test",
      password,
      rol: "superadmin",
      activo: false,
      passwordHash: "$2b$10$" + "a".repeat(53),
    });

    const [guardado] = [...repo.almacen.values()];
    assert.equal(guardado.rol, "admin");
    assert.equal(guardado.activo, true);
    assert.equal(await verifyPassword(password, guardado.passwordHash), true);
  });

  it("NO sobrescribe una cuenta existente: el correo repetido (aunque cambie el formato) da 409 y nada se toca", async () => {
    const { admin, password } = await crearAdminDePrueba({
      email: "existente@forja-prueba.test",
    });
    const { service, repo } = servicio([admin]);
    const antes = JSON.stringify([...repo.almacen.values()]);

    for (const email of [
      "existente@forja-prueba.test",
      "  EXISTENTE@Forja-Prueba.TEST ",
    ]) {
      const err = await falla(
        service.createAdmin({ nombre: "Intruso Total", email, password: fuerte() })
      );
      assert.ok(err instanceof AppError);
      assert.equal(err.statusCode, 409);
      assert.equal(err.code, "ADMIN_EXISTS");
    }

    assert.equal(
      JSON.stringify([...repo.almacen.values()]),
      antes,
      "la cuenta existente cambió"
    );
    assert.equal(await verifyPassword(password, admin.passwordHash), true);
    assert.ok(
      repo.llamadas.every(([metodo]) => metodo !== "create"),
      "se intentó escribir"
    );
  });

  it("el error de duplicado no revela el correo ni datos de la cuenta existente", async () => {
    const { admin } = await crearAdminDePrueba({
      email: "existente@forja-prueba.test",
    });
    const { service } = servicio([admin]);
    const err = await falla(
      service.createAdmin({
        nombre: "Intruso Total",
        email: admin.email,
        password: fuerte(),
      })
    );

    assert.ok(
      !JSON.stringify({ m: err.message, d: err.details }).includes(admin.email)
    );
    assert.ok(
      !JSON.stringify({ m: err.message, d: err.details }).includes(
        admin.passwordHash
      )
    );
  });

  it("rechaza una contraseña débil con 422 y no crea nada", async () => {
    const { service, repo } = servicio();

    for (const password of [
      "corta1A!",
      "aaaaaaaaaaaa",
      "abcdefghijkl",
      "Password1234",
      undefined,
      123456789012,
    ]) {
      const err = await falla(
        service.createAdmin({
          nombre: "Laura Gómez",
          email: "laura@forja-prueba.test",
          password,
        })
      );
      assert.ok(err instanceof AppError, String(password));
      assert.equal(err.statusCode, 422);
      assert.equal(err.code, "VALIDATION_ERROR");
    }
    assert.equal(repo.almacen.size, 0);
    assert.ok(repo.llamadas.every(([metodo]) => metodo !== "create"));
  });

  it("rechaza una contraseña que contiene el correo o el nombre", async () => {
    const { service, repo } = servicio();
    const errCorreo = await falla(
      service.createAdmin({
        nombre: "Laura Gómez",
        email: "laura.gomez@forja-prueba.test",
        password: "xx-laura.gomez-81726",
      })
    );
    const errNombre = await falla(
      service.createAdmin({
        nombre: "Laura Gómez",
        email: "otra@forja-prueba.test",
        password: "Mi-GÓMEZ-queridísima-81726",
      })
    );

    assert.equal(errCorreo.statusCode, 422);
    assert.equal(errNombre.statusCode, 422);
    assert.equal(repo.almacen.size, 0);
  });

  it("el error de contraseña débil no repite la contraseña", async () => {
    const { service } = servicio();
    const debil = "xK9#distin"; // demasiado corta, y reconocible si apareciera en el error
    const err = await falla(
      service.createAdmin({
        nombre: "Laura Gómez",
        email: "laura@forja-prueba.test",
        password: debil,
      })
    );

    assert.equal(err.statusCode, 422);
    assert.ok(!JSON.stringify({ m: err.message, d: err.details }).includes(debil));
  });

  it("rechaza nombres y correos inválidos, informando de todos los fallos a la vez", async () => {
    const { service, repo } = servicio();
    const err = await falla(
      service.createAdmin({ nombre: "", email: "no-es-correo", password: fuerte() })
    );

    assert.equal(err.statusCode, 422);
    assert.deepEqual(err.details.map((d) => d.campo).sort(), ["email", "nombre"]);
    assert.equal(repo.almacen.size, 0);
  });

  it("dos altas simultáneas con el mismo correo: la segunda la frena el índice único (409) y no sobrescribe", async () => {
    const duplicado = Object.assign(new Error("E11000 duplicate key"), {
      code: 11000,
      keyPattern: { email: 1 },
      keyValue: { email: "laura@forja-prueba.test" },
    });
    const repo = {
      existsByEmail: async () => false, // la carrera: ambos ven «no existe»
      create: async () => {
        throw duplicado;
      },
    };
    const service = createAdminService({ adminRepository: repo, hash: hashRapido });

    const err = await falla(
      service.createAdmin({
        nombre: "Laura Gómez",
        email: "laura@forja-prueba.test",
        password: fuerte(),
      })
    );
    assert.ok(err instanceof AppError);
    assert.equal(err.statusCode, 409);
    assert.equal(err.code, "DUPLICATE_KEY");
    assert.ok(
      !JSON.stringify({ m: err.message, d: err.details }).includes(
        "laura@forja-prueba.test"
      )
    );
  });

  it("un fallo inesperado de la base de datos se propaga tal cual (no se oculta ni se disfraza)", async () => {
    const boom = new Error("fallo de red");
    const repo = {
      existsByEmail: async () => false,
      create: async () => {
        throw boom;
      },
    };
    const service = createAdminService({ adminRepository: repo, hash: hashRapido });

    const err = await falla(
      service.createAdmin({
        nombre: "Laura Gómez",
        email: "laura@forja-prueba.test",
        password: fuerte(),
      })
    );
    assert.equal(err, boom);
  });

  it("comprueba que el correo esté libre ANTES de gastar tiempo en bcrypt", async () => {
    const { admin } = await crearAdminDePrueba({
      email: "existente@forja-prueba.test",
    });
    let cifrados = 0;
    const repo = crearRepositorioEnMemoria([admin]);
    const service = createAdminService({
      adminRepository: repo,
      hash: async (password) => {
        cifrados += 1;
        return hashRapido(password);
      },
    });

    await falla(
      service.createAdmin({
        nombre: "Intruso Total",
        email: admin.email,
        password: fuerte(),
      })
    );
    assert.equal(cifrados, 0);
  });
});
