import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AppError } from "../src/utils/AppError.js";
import {
  esHashBcryptValido,
  validarAdmin,
} from "../src/validators/admin.validator.js";
import {
  esDocumentoValido,
  esTelefonoValido,
  normalizarDocumento,
  normalizarTelefono,
  validarCliente,
} from "../src/validators/client.validator.js";
import { esEmailValido, esNombrePersonaValido } from "../src/validators/common.js";
import {
  MONTO_MAXIMO,
  esMontoValido,
  validarMembresia,
} from "../src/validators/membership.validator.js";
import { HASH_BCRYPT_DE_PRUEBA } from "./helpers.js";

/** Ejecuta `fn`, espera un AppError 422 de validación y devuelve su lista de problemas. */
function problemas(fn) {
  try {
    fn();
  } catch (err) {
    assert.ok(err instanceof AppError, `no es AppError: ${err}`);
    assert.equal(err.statusCode, 422);
    assert.equal(err.code, "VALIDATION_ERROR");
    assert.ok(Array.isArray(err.details) && err.details.length > 0);
    return err.details;
  }
  return assert.fail("debía lanzar un error de validación");
}

const campos = (lista) => lista.map((p) => p.campo).sort();
const mensajeDe = (lista, campo) => lista.find((p) => p.campo === campo)?.mensaje;

describe("primitivas compartidas", () => {
  it("nombres de persona: letras de cualquier alfabeto, espacios, puntos, apóstrofes y guiones", () => {
    for (const nombre of [
      "Ana",
      "María José",
      "O'Brien-Pérez",
      "Jr. Smith",
      "李小龍",
      "Ñandú Ünal",
    ]) {
      assert.equal(esNombrePersonaValido(nombre), true, nombre);
    }
  });

  it("nombres de persona: rechaza dígitos, símbolos, etiquetas y longitudes fuera de rango", () => {
    const malos = [
      "A",
      "",
      "Juan 2",
      "<script>alert(1)</script>",
      "Ana;DROP",
      "-Ana",
      "x".repeat(101),
      5,
      null,
    ];
    for (const nombre of malos)
      assert.equal(esNombrePersonaValido(nombre), false, String(nombre));
  });

  it("correo: acepta direcciones comunes y rechaza las mal formadas", () => {
    for (const email of [
      "ana@correo.com",
      "a.b+c@sub.dominio.co",
      "o'brien@x.io",
    ]) {
      assert.equal(esEmailValido(email), true, email);
    }
    for (const email of [
      "",
      "ana",
      "ana@",
      "@correo.com",
      "ana@correo",
      "a b@x.com",
      "a@@x.com",
      "ana@correo..com",
      `${"x".repeat(65)}@x.com`,
      null,
    ]) {
      assert.equal(esEmailValido(email), false, String(email));
    }
  });
});

describe("validarCliente", () => {
  it("normaliza un alta completa", () => {
    const datos = validarCliente({
      nombre: "  María   José  Pérez ",
      documento: " 1.012.345.678 ",
      telefono: "+57 (300) 123-4567",
      email: " ANA@Correo.COM ",
    });
    assert.deepEqual(datos, {
      nombre: "María José Pérez",
      documento: "1012345678",
      telefono: "573001234567",
      email: "ana@correo.com",
    });
  });

  it("con solo los obligatorios, la salida tiene solo esos campos", () => {
    assert.deepEqual(
      validarCliente({ nombre: "Ana Pérez", documento: "1012345678" }),
      {
        nombre: "Ana Pérez",
        documento: "1012345678",
      }
    );
  });

  it("nombre y documento son obligatorios, y se informan los dos a la vez", () => {
    assert.deepEqual(campos(problemas(() => validarCliente({}))), [
      "documento",
      "nombre",
    ]);
  });

  it("el documento debe llegar como TEXTO: un número perdería los ceros iniciales", () => {
    const lista = problemas(() =>
      validarCliente({ nombre: "Ana Pérez", documento: 1012345678 })
    );
    assert.match(mensajeDe(lista, "documento"), /como texto/);
  });

  it("documento: quita separadores, pasa a mayúsculas y valida longitud y caracteres", () => {
    assert.equal(normalizarDocumento(" ab-123.456 "), "AB123456");
    assert.equal(normalizarDocumento("0012345"), "0012345"); // conserva los ceros
    for (const bueno of ["12345", "AB123456", "1".repeat(20)]) {
      assert.equal(esDocumentoValido(bueno), true, bueno);
    }
    for (const malo of [
      "1234",
      "1".repeat(21),
      "12<3>4",
      "12 34",
      "",
      null,
      12345678,
    ]) {
      assert.equal(esDocumentoValido(malo), false, String(malo));
    }
  });

  it("teléfono: solo dígitos (7 a 15), sin añadir indicativos por su cuenta", () => {
    assert.equal(normalizarTelefono("+57 (300) 123-4567"), "573001234567");
    assert.equal(normalizarTelefono("300.123.4567"), "3001234567");
    assert.equal(esTelefonoValido("3001234567"), true);
    for (const malo of ["123456", "1".repeat(16), "300abc4567", "", null]) {
      assert.equal(esTelefonoValido(malo), false, String(malo));
    }
  });

  it("teléfono y correo vacíos o null significan «sin valor» y salen como null", () => {
    const datos = validarCliente({
      nombre: "Ana Pérez",
      documento: "1012345678",
      telefono: "   ",
      email: null,
    });
    assert.equal(datos.telefono, null);
    assert.equal(datos.email, null);
  });

  it("rechaza tipos incorrectos sin intentar convertirlos", () => {
    const lista = problemas(() =>
      validarCliente({
        nombre: 123,
        documento: ["1012345678"],
        telefono: 3001234567,
        email: {},
        activo: "true",
      })
    );
    assert.deepEqual(campos(lista), [
      "activo",
      "documento",
      "email",
      "nombre",
      "telefono",
    ]);
  });

  it("el código de cliente NO se puede enviar: lo genera el sistema", () => {
    const lista = problemas(() =>
      validarCliente({
        nombre: "Ana Pérez",
        documento: "1012345678",
        codigoCliente: "FGAAAAAAAAAA",
      })
    );
    assert.match(mensajeDe(lista, "codigoCliente"), /lo genera el sistema/);
  });

  it("rechaza propiedades no permitidas por su nombre, incluidas __proto__ y constructor", () => {
    const hostil = JSON.parse(
      '{"nombre":"Ana Pérez","documento":"1012345678","rol":"admin","__proto__":{"admin":true},"constructor":{"x":1}}'
    );
    const lista = problemas(() => validarCliente(hostil));

    assert.deepEqual(campos(lista), ["__proto__", "constructor", "rol"]);
    assert.equal({}.admin, undefined, "se contaminó Object.prototype");
  });

  it("rechaza un cuerpo que no es un objeto", () => {
    for (const cuerpo of [null, undefined, "texto", 42, [], [{ nombre: "Ana" }]]) {
      assert.deepEqual(campos(problemas(() => validarCliente(cuerpo))), ["cuerpo"]);
    }
  });

  it("no refleja en los mensajes lo que envió el usuario", () => {
    const lista = problemas(() =>
      validarCliente({
        nombre: "SENTINELA<>1",
        documento: "SENTINELA<>",
        telefono: "SENTINELA",
        email: "SENTINELA",
        extra: "SENTINELA",
      })
    );
    assert.ok(
      !JSON.stringify(lista)
        .replace(/"campo":"extra"/, "")
        .includes("SENTINELA")
    );
  });

  describe("modificación parcial", () => {
    it("acepta solo los campos indicados", () => {
      assert.deepEqual(validarCliente({ activo: false }, { parcial: true }), {
        activo: false,
      });
      assert.deepEqual(validarCliente({ telefono: null }, { parcial: true }), {
        telefono: null,
      });
      assert.deepEqual(
        validarCliente({ nombre: " Ana  Gómez " }, { parcial: true }),
        { nombre: "Ana Gómez" }
      );
    });

    it("exige al menos un campo", () => {
      assert.match(
        mensajeDe(
          problemas(() => validarCliente({}, { parcial: true })),
          "cuerpo"
        ),
        /ningún campo/
      );
    });

    it("sigue validando lo que se envía y sigue prohibiendo el código", () => {
      assert.deepEqual(
        campos(
          problemas(() =>
            validarCliente(
              { nombre: "1", codigoCliente: "FGAAAAAAAAAA" },
              { parcial: true }
            )
          )
        ),
        ["codigoCliente", "nombre"]
      );
    });
  });
});

describe("validarMembresia", () => {
  const ID = "65f1a2b3c4d5e6f7a8b9c0d1";
  const valida = {
    clienteId: ID,
    fechaInicio: "2027-01-01",
    fechaVencimiento: "2027-01-31",
    valor: 80000,
  };

  it("crear: acepta un registro completo; valorRenovacion es opcional", () => {
    assert.deepEqual(validarMembresia(valida), valida);
    assert.deepEqual(validarMembresia({ ...valida, valorRenovacion: 90000 }), {
      ...valida,
      valorRenovacion: 90000,
    });
  });

  it("crear: no admite registros incompletos", () => {
    assert.deepEqual(campos(problemas(() => validarMembresia({}))), [
      "clienteId",
      "fechaInicio",
      "fechaVencimiento",
      "valor",
    ]);
    for (const falta of ["clienteId", "fechaInicio", "fechaVencimiento", "valor"]) {
      const resto = { ...valida };
      delete resto[falta];
      assert.deepEqual(campos(problemas(() => validarMembresia(resto))), [falta]);
    }
  });

  it("fechas: solo AAAA-MM-DD reales; nada de Date, horas ni días inexistentes", () => {
    for (const fechaInicio of [
      "2027-02-30",
      "01/01/2027",
      "2027-01-01T00:00:00Z",
      new Date("2027-01-01"),
      20270101,
    ]) {
      assert.deepEqual(
        campos(problemas(() => validarMembresia({ ...valida, fechaInicio }))),
        ["fechaInicio"]
      );
    }
  });

  it("el vencimiento no puede ser anterior al inicio, pero el mismo día vale", () => {
    const lista = problemas(() =>
      validarMembresia({
        ...valida,
        fechaInicio: "2027-02-01",
        fechaVencimiento: "2027-01-31",
      })
    );
    assert.deepEqual(campos(lista), ["fechaVencimiento"]);
    assert.match(lista[0].mensaje, /anterior a la fecha de inicio/);

    assert.doesNotThrow(() =>
      validarMembresia({
        ...valida,
        fechaInicio: "2027-02-01",
        fechaVencimiento: "2027-02-01",
      })
    );
  });

  it("importes: pesos enteros, de 1 a cien millones; nada de cero, negativos, decimales ni texto", () => {
    for (const valor of [
      0, // no hay mensualidades gratuitas ni de cortesía
      -0,
      -1,
      1.5,
      NaN,
      Infinity,
      "80000",
      null,
      MONTO_MAXIMO + 1,
      1e12,
    ]) {
      assert.deepEqual(
        campos(problemas(() => validarMembresia({ ...valida, valor }))),
        ["valor"],
        String(valor)
      );
    }
    for (const valor of [1, 80000, MONTO_MAXIMO]) {
      assert.doesNotThrow(
        () => validarMembresia({ ...valida, valor }),
        String(valor)
      );
    }
    assert.equal(esMontoValido(0.1 + 0.2), false); // el clásico 0,30000000000000004
    assert.equal(esMontoValido(0), false);
  });

  it("clienteId: exactamente 24 caracteres hexadecimales", () => {
    for (const clienteId of [
      "abc",
      "g".repeat(24),
      "a".repeat(12),
      "a".repeat(25),
      123456789012,
      null,
    ]) {
      assert.deepEqual(
        campos(problemas(() => validarMembresia({ ...valida, clienteId }))),
        ["clienteId"],
        String(clienteId)
      );
    }
  });

  it("renovar: el cliente va aparte, la fecha de inicio es opcional", () => {
    assert.deepEqual(
      validarMembresia(
        { fechaVencimiento: "2027-02-28", valor: 80000 },
        { modo: "renovar" }
      ),
      {
        fechaVencimiento: "2027-02-28",
        valor: 80000,
      }
    );
    assert.deepEqual(
      campos(problemas(() => validarMembresia({ ...valida }, { modo: "renovar" }))),
      ["clienteId"]
    );
    assert.deepEqual(
      campos(problemas(() => validarMembresia({}, { modo: "renovar" }))),
      ["fechaVencimiento", "valor"]
    );
  });

  it("actualizar: solo fechas y valor de renovación; `valor` y `clienteId` son historial", () => {
    assert.deepEqual(
      validarMembresia({ valorRenovacion: 95000 }, { modo: "actualizar" }),
      { valorRenovacion: 95000 }
    );

    const lista = problemas(() =>
      validarMembresia({ valor: 1, clienteId: ID }, { modo: "actualizar" })
    );
    assert.deepEqual(campos(lista), ["clienteId", "valor"]);
    assert.match(mensajeDe(lista, "valor"), /parte del historial/);

    assert.match(
      mensajeDe(
        problemas(() => validarMembresia({}, { modo: "actualizar" })),
        "cuerpo"
      ),
      /ningún campo/
    );
  });

  it("rechaza propiedades desconocidas, como intentar guardar un estado", () => {
    const lista = problemas(() =>
      validarMembresia({ ...valida, estado: "vigente", diasRestantes: 5 })
    );
    assert.deepEqual(campos(lista), ["diasRestantes", "estado"]);
  });

  it("un modo desconocido es un error de programación, no de validación", () => {
    assert.throws(() => validarMembresia(valida, { modo: "borrar" }), TypeError);
  });
});

describe("validarAdmin y esHashBcryptValido", () => {
  it("normaliza el perfil: nombre limpio y correo en minúsculas", () => {
    assert.deepEqual(
      validarAdmin({ nombre: "  Laura   Gómez ", email: " LAURA@Gym.COM " }),
      {
        nombre: "Laura Gómez",
        email: "laura@gym.com",
      }
    );
  });

  it("nombre y correo son obligatorios; el rol debe ser uno permitido", () => {
    assert.deepEqual(campos(problemas(() => validarAdmin({}))), [
      "email",
      "nombre",
    ]);
    assert.deepEqual(
      campos(
        problemas(() =>
          validarAdmin({
            nombre: "Laura Gómez",
            email: "laura@gym.com",
            rol: "superadmin",
          })
        )
      ),
      ["rol"]
    );
    assert.doesNotThrow(() =>
      validarAdmin({ nombre: "Laura Gómez", email: "laura@gym.com", rol: "admin" })
    );
  });

  it("la contraseña no entra por aquí, y no se repite en el mensaje", () => {
    const lista = problemas(() =>
      validarAdmin({
        nombre: "Laura Gómez",
        email: "laura@gym.com",
        password: "ContraseñaSecreta123!",
        passwordHash: HASH_BCRYPT_DE_PRUEBA,
      })
    );
    assert.deepEqual(campos(lista), ["password", "passwordHash"]);
    assert.ok(!JSON.stringify(lista).includes("ContraseñaSecreta123"));
  });

  it("reconoce la forma de un hash bcrypt (2a/2b/2y, coste 04-31, 60 caracteres)", () => {
    assert.equal(esHashBcryptValido(HASH_BCRYPT_DE_PRUEBA), true);
    assert.equal(esHashBcryptValido(`$2a$04$${"A".repeat(53)}`), true);
    assert.equal(esHashBcryptValido(`$2y$31$${"./9".repeat(17)}ab`), true);
  });

  it("rechaza contraseñas en texto plano, otros formatos de hash y bcrypt mal formado", () => {
    const malos = [
      "ContraseñaSecreta123!",
      "password",
      "",
      "$2b$10$corto",
      `$2b$03$${"a".repeat(53)}`, // coste fuera de rango
      `$2b$32$${"a".repeat(53)}`,
      `$2b$10$${"a".repeat(52)}`, // 59 caracteres
      `$2b$10$${"a".repeat(54)}`, // 61
      `$2c$10$${"a".repeat(53)}`, // versión inexistente
      `$2b$10$${"!".repeat(53)}`, // caracteres fuera del alfabeto de bcrypt
      "d41d8cd98f00b204e9800998ecf8427e", // MD5
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", // SHA-256
      null,
      undefined,
      12345,
    ];
    for (const hash of malos)
      assert.equal(esHashBcryptValido(hash), false, String(hash));
  });
});
