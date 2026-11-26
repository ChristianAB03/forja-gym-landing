import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import bcrypt from "bcryptjs";
import {
  MENSAJE_CREDENCIALES_INVALIDAS,
  MENSAJE_SESION_INVALIDA,
  createAuthService,
} from "../src/services/auth.service.js";
import { AppError } from "../src/utils/AppError.js";
import {
  COSTE_RAPIDO,
  crearAdminDePrueba,
  crearAuth,
  crearRepositorioEnMemoria,
  passwordAleatoria,
} from "./auth.helpers.js";

/** Lo observable de un error: dos errores «indistinguibles» deben dar el mismo resultado. */
const huella = (err) => ({
  clase: err.constructor.name,
  statusCode: err.statusCode,
  code: err.code,
  message: err.message,
  details: err.details,
});

async function falla(promesa) {
  try {
    await promesa;
  } catch (err) {
    assert.ok(
      err instanceof AppError,
      `se esperaba AppError y llegó ${err?.name}: ${err?.message}`
    );
    return err;
  }
  return assert.fail("debía rechazarse");
}

const entorno = async (extra = {}) => {
  const { admin, password } = await crearAdminDePrueba(extra);
  return { admin, password, ...crearAuth({ admins: [admin] }) };
};

describe("authService.login: credenciales correctas", () => {
  it("devuelve el token, su caducidad y SOLO los datos públicos del administrador", async () => {
    const { admin, password, authService, tokenService } = await entorno();
    const sesion = await authService.login({ email: admin.email, password });

    assert.deepEqual(Object.keys(sesion).sort(), [
      "admin",
      "expiresAt",
      "expiresIn",
      "token",
    ]);
    assert.deepEqual(sesion.admin, {
      id: admin.id,
      nombre: admin.nombre,
      email: admin.email,
      rol: "admin",
    });
    assert.equal(sesion.expiresIn, 3600);
    assert.ok(sesion.expiresAt instanceof Date);
    assert.ok(sesion.expiresAt.getTime() > Date.now());

    const verificado = await tokenService.verify(sesion.token);
    assert.equal(verificado.adminId, admin.id);
  });

  it("nada de lo devuelto contiene el hash ni la contraseña", async () => {
    const { admin, password, authService } = await entorno();
    const sesion = await authService.login({ email: admin.email, password });
    const texto = JSON.stringify(sesion);

    assert.ok(!texto.includes(admin.passwordHash));
    assert.ok(!texto.includes(password));
    assert.ok(!/passwordHash|password/i.test(texto));
  });

  it("trata la contraseña con exactitud: espacios, mayúsculas y NFKC", async () => {
    const base = passwordAleatoria();
    const conEspacios = ` ${base} `;
    const { admin, authService } = await entorno({ password: conEspacios });

    await authService.login({ email: admin.email, password: conEspacios });
    const variantes = [base, base.toUpperCase(), ` ${base}`, `${base} `].filter(
      (variante) => variante !== conEspacios
    );
    assert.ok(variantes.length >= 3);
    for (const mala of variantes) {
      await falla(authService.login({ email: admin.email, password: mala }));
    }
  });

  it("una contraseña Unicode guardada compuesta entra también escrita descompuesta", async () => {
    const compuesta = `contraseña-ñandú-${passwordAleatoria()}`;
    const { admin, authService } = await entorno({ password: compuesta });

    const sesion = await authService.login({
      email: admin.email,
      password: compuesta.normalize("NFD"),
    });
    assert.equal(sesion.admin.id, admin.id);
  });

  it("no deja entrar con los 72 primeros bytes de una contraseña más larga (sin truncar)", async () => {
    const setenta2 = "k9".repeat(36);
    const { admin, authService } = await entorno({ password: setenta2 });

    await authService.login({ email: admin.email, password: setenta2 });
    await falla(
      authService.login({ email: admin.email, password: `${setenta2}-extra` })
    );
  });
});

describe("authService.login: credenciales incorrectas", () => {
  it("rechaza una contraseña incorrecta con 401 INVALID_CREDENTIALS", async () => {
    const { admin, authService } = await entorno();
    const err = await falla(
      authService.login({ email: admin.email, password: passwordAleatoria() })
    );

    assert.equal(err.statusCode, 401);
    assert.equal(err.code, "INVALID_CREDENTIALS");
    assert.equal(err.message, MENSAJE_CREDENCIALES_INVALIDAS);
  });

  it("rechaza un correo inexistente con la MISMA respuesta que una contraseña incorrecta", async () => {
    const { admin, authService } = await entorno();

    const inexistente = await falla(
      authService.login({
        email: "nadie@forja-prueba.test",
        password: passwordAleatoria(),
      })
    );
    const incorrecta = await falla(
      authService.login({ email: admin.email, password: passwordAleatoria() })
    );

    assert.deepEqual(huella(inexistente), huella(incorrecta));
    assert.equal(inexistente.code, "INVALID_CREDENTIALS");
  });

  it("rechaza una cuenta DESACTIVADA, incluso con la contraseña correcta, con la misma respuesta", async () => {
    const { admin, password, authService } = await entorno({ activo: false });

    const desactivada = await falla(
      authService.login({ email: admin.email, password })
    );
    const incorrecta = await falla(
      authService.login({ email: admin.email, password: passwordAleatoria() })
    );

    assert.deepEqual(huella(desactivada), huella(incorrecta));
    assert.equal(desactivada.code, "INVALID_CREDENTIALS");
  });

  it("una cuenta cuyo `activo` no es exactamente true tampoco entra (null, 'true', 1…)", async () => {
    for (const activo of [null, "true", 1, 0, false]) {
      const { admin, password, authService } = await entorno({ activo });
      await falla(authService.login({ email: admin.email, password }));
    }

    // Y un registro sin el campo `activo` (un parámetro por defecto lo habría puesto a true).
    const { admin, password } = await crearAdminDePrueba();
    delete admin.activo;
    const { authService } = crearAuth({ admins: [admin] });
    await falla(authService.login({ email: admin.email, password }));
  });

  it("sin passwordHash en el registro, falla igual que cualquier otro (sin romper)", async () => {
    const { admin } = await crearAdminDePrueba();
    const sinHash = { ...admin };
    delete sinHash.passwordHash;
    const { authService } = crearAuth({ admins: [sinHash] });

    const err = await falla(
      authService.login({ email: admin.email, password: passwordAleatoria() })
    );
    assert.equal(err.code, "INVALID_CREDENTIALS");
  });

  it("un hash corrupto en la base de datos tampoco rompe nada: simplemente no entra", async () => {
    const { admin, password } = await crearAdminDePrueba();
    const { authService } = crearAuth({
      admins: [{ ...admin, passwordHash: "no-es-bcrypt" }],
    });

    const err = await falla(authService.login({ email: admin.email, password }));
    assert.equal(err.code, "INVALID_CREDENTIALS");
  });
});

describe("authService.login: igualdad de trabajo (anti-enumeración por tiempo)", () => {
  async function comparaciones(accion) {
    const espia = mock.method(bcrypt, "compare");
    try {
      await accion();
    } catch {
      /* el rechazo es lo esperado */
    } finally {
      espia.mock.restore();
    }
    return espia.mock.callCount();
  }

  it("ejecuta EXACTAMENTE una comparación bcrypt en cada caso: éxito, contraseña mala, correo inexistente, cuenta desactivada", async () => {
    const activo = await entorno();
    const inactivo = await entorno({ activo: false });

    const casos = {
      exito: () =>
        activo.authService.login({
          email: activo.admin.email,
          password: activo.password,
        }),
      passwordMala: () =>
        activo.authService.login({
          email: activo.admin.email,
          password: passwordAleatoria(),
        }),
      correoInexistente: () =>
        activo.authService.login({
          email: "nadie@forja-prueba.test",
          password: passwordAleatoria(),
        }),
      cuentaDesactivada: () =>
        inactivo.authService.login({
          email: inactivo.admin.email,
          password: inactivo.password,
        }),
    };

    for (const [nombre, accion] of Object.entries(casos)) {
      assert.equal(await comparaciones(accion), 1, nombre);
    }
  });

  it("el correo inexistente se compara contra un hash de relleno que NUNCA calcula en cada intento", async () => {
    const hash = mock.method(bcrypt, "hash");
    try {
      const { authService } = crearAuth();
      const antes = hash.mock.callCount(); // como mucho, el del relleno al crear el servicio
      for (let i = 0; i < 3; i++) {
        await falla(
          authService.login({
            email: `nadie${i}@forja-prueba.test`,
            password: passwordAleatoria(),
          })
        );
      }
      assert.equal(
        hash.mock.callCount(),
        antes,
        "se recalculó el hash de relleno en un intento"
      );
    } finally {
      hash.mock.restore();
    }
  });
});

describe("authService.login: lo que no debe ocurrir", () => {
  it("un fallo de la base de datos NO se disfraza de credenciales inválidas", async () => {
    const boom = new Error("la base de datos se cayó");
    const repo = {
      findByEmailWithHash: async () => {
        throw boom;
      },
    };
    const { tokenService } = crearAuth();
    const authService = createAuthService({
      adminRepository: repo,
      tokenService,
      log: { warn() {} },
      dummyHashCost: COSTE_RAPIDO,
    });

    await assert.rejects(
      authService.login({ email: "a@b.co", password: "x" }),
      (err) => {
        assert.equal(err, boom);
        assert.ok(!(err instanceof AppError));
        return true;
      }
    );
  });

  it("no modifica el registro del administrador al iniciar sesión", async () => {
    const { admin, password, authService, repo } = await entorno();
    const antes = JSON.stringify(repo.almacen.get(admin.id));
    await authService.login({ email: admin.email, password });
    assert.equal(JSON.stringify(repo.almacen.get(admin.id)), antes);
    assert.ok(repo.llamadas.every(([metodo]) => metodo !== "create"));
  });

  it("al registrar un rechazo solo escribe el MOTIVO: ni correo, ni contraseña, ni hash, ni token", async () => {
    const { admin, password, authService, log, tokenService } = await entorno();
    const { admin: otro, password: passwordOtro } = await crearAdminDePrueba({
      activo: false,
    });
    const { authService: conInactivo, log: logInactivo } = crearAuth({
      admins: [otro],
    });
    const mala = passwordAleatoria();
    const { token } = await tokenService.sign(admin.id);

    await falla(authService.login({ email: admin.email, password: mala }));
    await falla(
      authService.login({ email: "fantasma@forja-prueba.test", password: mala })
    );
    await falla(conInactivo.login({ email: otro.email, password: passwordOtro }));
    // Un token inválido tampoco deja rastro del token en el registro.
    await falla(authService.authenticate(`${token}x`));

    assert.deepEqual(log.lineas, [
      "Inicio de sesión rechazado (motivo: contraseña incorrecta).",
      "Inicio de sesión rechazado (motivo: cuenta inexistente).",
    ]);
    assert.deepEqual(logInactivo.lineas, [
      "Inicio de sesión rechazado (motivo: cuenta desactivada).",
    ]);

    const todo = [...log.lineas, ...logInactivo.lineas].join("\n");
    for (const secreto of [
      admin.email,
      otro.email,
      password,
      passwordOtro,
      mala,
      admin.passwordHash,
      token,
    ]) {
      assert.ok(!todo.includes(secreto), "el registro contiene un dato sensible");
    }
  });

  it("con el logger real, lo que llega a la consola tampoco lleva datos sensibles", async () => {
    const aviso = mock.method(console, "warn", () => {});
    try {
      const { admin } = await crearAdminDePrueba();
      const repo = crearRepositorioEnMemoria([admin]);
      const { tokenService } = crearAuth();
      const authService = createAuthService({
        adminRepository: repo,
        tokenService,
        dummyHashCost: COSTE_RAPIDO,
      });
      const mala = passwordAleatoria();

      await falla(authService.login({ email: admin.email, password: mala }));

      assert.equal(aviso.mock.callCount(), 1);
      const linea = String(aviso.mock.calls[0].arguments[0]);
      assert.match(
        linea,
        /WARN\s+Inicio de sesión rechazado \(motivo: contraseña incorrecta\)\./
      );
      assert.ok(!linea.includes(admin.email));
      assert.ok(!linea.includes(mala));
    } finally {
      aviso.mock.restore();
    }
  });
});

describe("authService.authenticate: la sesión depende de la cuenta, no solo del token", () => {
  async function sesionAbierta(extra) {
    const entornoCompleto = await entorno(extra);
    const sesion = await entornoCompleto.authService.login({
      email: entornoCompleto.admin.email,
      password: entornoCompleto.password,
    });
    return { ...entornoCompleto, sesion };
  }

  it("un token válido devuelve la identidad pública del administrador", async () => {
    const { admin, authService, sesion } = await sesionAbierta();
    const identidad = await authService.authenticate(sesion.token);

    assert.deepEqual(identidad, {
      id: admin.id,
      nombre: admin.nombre,
      email: admin.email,
      rol: "admin",
    });
  });

  it("consulta la cuenta en CADA verificación (no confía en una copia)", async () => {
    const { authService, repo, sesion } = await sesionAbierta();
    const antes = repo.llamadas.filter(([m]) => m === "findById").length;

    await authService.authenticate(sesion.token);
    await authService.authenticate(sesion.token);

    assert.equal(repo.llamadas.filter(([m]) => m === "findById").length, antes + 2);
  });

  it("si la cuenta se DESACTIVA, el token (aún sin caducar) deja de servir al instante", async () => {
    const { admin, authService, repo, sesion } = await sesionAbierta();
    await authService.authenticate(sesion.token); // funciona

    repo.almacen.get(admin.id).activo = false;

    const err = await falla(authService.authenticate(sesion.token));
    assert.equal(err.statusCode, 401);
    assert.equal(err.code, "INVALID_TOKEN");
    assert.equal(err.message, MENSAJE_SESION_INVALIDA);
  });

  it("si la cuenta se reactiva, el mismo token vuelve a valer mientras no caduque", async () => {
    const { admin, authService, repo, sesion } = await sesionAbierta();
    repo.almacen.get(admin.id).activo = false;
    await falla(authService.authenticate(sesion.token));
    repo.almacen.get(admin.id).activo = true;
    assert.equal((await authService.authenticate(sesion.token)).id, admin.id);
  });

  it("si la cuenta se ELIMINA, el token deja de servir", async () => {
    const { admin, authService, repo, sesion } = await sesionAbierta();
    repo.almacen.delete(admin.id);

    const err = await falla(authService.authenticate(sesion.token));
    assert.equal(err.code, "INVALID_TOKEN");
  });

  it("un token caducado se rechaza con TOKEN_EXPIRED sin consultar la base de datos", async () => {
    const { admin, authService, tokenService, repo } = await sesionAbierta();
    const { token } = await tokenService.sign(admin.id, {
      now: new Date(Date.now() - 2 * 3600 * 1000),
    });
    const antes = repo.llamadas.length;

    const err = await falla(authService.authenticate(token));
    assert.equal(err.code, "TOKEN_EXPIRED");
    assert.equal(
      repo.llamadas.length,
      antes,
      "no hace falta consultar la base de datos"
    );
  });

  it("un token firmado para un administrador que no existe se rechaza", async () => {
    const { authService, tokenService } = await sesionAbierta();
    const { token } = await tokenService.sign("65f1a2b3c4d5e6f708192a3b");
    const err = await falla(authService.authenticate(token));
    assert.equal(err.code, "INVALID_TOKEN");
  });

  it("devuelve solo los campos públicos aunque el repositorio entregue más (hash, marcas de tiempo…)", async () => {
    const { admin } = await crearAdminDePrueba();
    const { tokenService } = crearAuth();
    const repo = {
      findById: async () => ({
        ...admin,
        __v: 7,
        createdAt: new Date(),
        _id: admin.id,
        id: undefined,
      }),
    };
    const authService = createAuthService({
      adminRepository: repo,
      tokenService,
      log: { warn() {} },
    });
    const { token } = await tokenService.sign(admin.id);

    const identidad = await authService.authenticate(token);
    assert.deepEqual(Object.keys(identidad).sort(), [
      "email",
      "id",
      "nombre",
      "rol",
    ]);
    assert.equal(identidad.id, admin.id);
  });

  it("un fallo de la base de datos al verificar la sesión NO se convierte en un 401", async () => {
    const { admin } = await crearAdminDePrueba();
    const { tokenService } = crearAuth();
    const boom = new Error("caída de la base de datos");
    const authService = createAuthService({
      adminRepository: {
        findById: async () => {
          throw boom;
        },
      },
      tokenService,
      log: { warn() {} },
    });
    const { token } = await tokenService.sign(admin.id);

    await assert.rejects(authService.authenticate(token), (err) => err === boom);
  });
});
