import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { describe, it } from "node:test";
import { AppError } from "../src/utils/AppError.js";
import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_CARACTERES,
  bytesDe,
  esPasswordDeLoginValida,
  evaluarPasswordNueva,
  normalizarPassword,
  validarLogin,
  validarPasswordNueva,
} from "../src/validators/auth.validator.js";

/** Una contraseña aleatoria que cumple la política (varía en cada ejecución). */
const fuerte = () => `Zq${randomBytes(15).toString("base64url")}`;

function erroresDe(fn) {
  try {
    fn();
  } catch (err) {
    assert.ok(err instanceof AppError, "debe lanzar AppError");
    assert.equal(err.statusCode, 422);
    assert.equal(err.code, "VALIDATION_ERROR");
    return err.details;
  }
  return assert.fail("debía lanzar un error de validación");
}

const camposConError = (detalles) => detalles.map((d) => d.campo).sort();

describe("validarLogin", () => {
  it("normaliza el correo (minúsculas, sin espacios) y deja la contraseña intacta", () => {
    assert.deepEqual(
      validarLogin({
        email: "  Ana.Prueba@Correo.COM ",
        password: "  con espacios  ",
      }),
      { email: "ana.prueba@correo.com", password: "  con espacios  " }
    );
  });

  it("NO recorta la contraseña: los espacios del principio y del final cuentan", () => {
    const { password } = validarLogin({ email: "a@b.co", password: " x y " });
    assert.equal(password, " x y ");
  });

  it("normaliza la contraseña a NFKC: la misma «é» escrita de dos formas es igual", () => {
    const compuesta = "contraseña-é"; // ñ y é en un solo carácter
    const descompuesta = "contraseña-é"; // n + ~ y e + ´
    assert.notEqual(compuesta, descompuesta);
    assert.equal(normalizarPassword(descompuesta), compuesta);
    assert.equal(
      validarLogin({ email: "a@b.co", password: descompuesta }).password,
      compuesta
    );
  });

  it("usa NFKC y no solo NFC: los caracteres de compatibilidad valen como su forma normal", () => {
    // NFC los dejaría tal cual; NFKC los unifica. Es lo que recomienda NIST SP 800-63B.
    assert.equal(normalizarPassword("ﬁnal"), "final"); // ligadura «ﬁ»
    assert.equal(normalizarPassword("ＡＢＣ１"), "ABC1"); // «ＡＢＣ１» de ancho completo
    assert.equal(normalizarPassword("²"), "2"); // «²»
    assert.equal(
      validarLogin({ email: "a@b.co", password: "ﬁnal-clave" }).password,
      "final-clave"
    );
  });

  it("exige correo y contraseña, y avisa de las dos faltas a la vez", () => {
    assert.deepEqual(camposConError(erroresDe(() => validarLogin({}))), [
      "email",
      "password",
    ]);
    assert.deepEqual(
      camposConError(erroresDe(() => validarLogin({ email: "a@b.co" }))),
      ["password"]
    );
    assert.deepEqual(
      camposConError(erroresDe(() => validarLogin({ password: "x" }))),
      ["email"]
    );
  });

  it("rechaza lo que no es texto: números, booleanos, arreglos, null y objetos con operadores", () => {
    const hostiles = [
      123,
      true,
      null,
      ["a@b.co"],
      { $ne: null },
      { $gt: "" },
      { $regex: ".*" },
      { $where: "1" },
    ];
    for (const valor of hostiles) {
      assert.deepEqual(
        camposConError(
          erroresDe(() => validarLogin({ email: valor, password: "x" }))
        ),
        ["email"],
        `email ${JSON.stringify(valor)}`
      );
      assert.deepEqual(
        camposConError(
          erroresDe(() => validarLogin({ email: "a@b.co", password: valor }))
        ),
        ["password"],
        `password ${JSON.stringify(valor)}`
      );
    }
  });

  it("rechaza un correo con formato inválido", () => {
    for (const email of [
      "",
      "sin-arroba",
      "a@b",
      "a b@c.co",
      "a@@b.co",
      "ñ@b.co",
      "a@b.co ' OR '1'='1",
    ]) {
      assert.deepEqual(
        camposConError(erroresDe(() => validarLogin({ email, password: "x" }))),
        ["email"],
        JSON.stringify(email)
      );
    }
  });

  it("rechaza cualquier campo que no sea correo o contraseña, por su nombre", () => {
    for (const extra of [
      "rol",
      "passwordHash",
      "contraseña",
      "activo",
      "admin",
      "isAdmin",
      "token",
    ]) {
      const detalles = erroresDe(() =>
        validarLogin({ email: "a@b.co", password: "x", [extra]: "valor" })
      );
      assert.deepEqual(camposConError(detalles), [extra]);
    }
  });

  it("rechaza __proto__ como campo (contaminación de prototipos)", () => {
    const cuerpo = JSON.parse(
      '{"email":"a@b.co","password":"x","__proto__":{"rol":"admin"}}'
    );
    assert.deepEqual(camposConError(erroresDe(() => validarLogin(cuerpo))), [
      "__proto__",
    ]);
    assert.equal({}.rol, undefined, "Object.prototype no debe contaminarse");
  });

  it("rechaza un cuerpo que no es un objeto", () => {
    for (const cuerpo of [undefined, null, [], "texto", 42, true]) {
      assert.deepEqual(
        camposConError(erroresDe(() => validarLogin(cuerpo))),
        ["cuerpo"],
        JSON.stringify(cuerpo)
      );
    }
  });

  it("la contraseña admite hasta 72 BYTES, no 72 caracteres", () => {
    const limite = "a".repeat(PASSWORD_MAX_BYTES);
    assert.equal(
      validarLogin({ email: "a@b.co", password: limite }).password,
      limite
    );

    assert.deepEqual(
      camposConError(
        erroresDe(() => validarLogin({ email: "a@b.co", password: `${limite}a` }))
      ),
      ["password"]
    );

    // «ñ» ocupa 2 bytes: 36 caben (72 bytes) y 37 no (74).
    assert.equal(bytesDe("ñ"), 2);
    assert.doesNotThrow(() =>
      validarLogin({ email: "a@b.co", password: "ñ".repeat(36) })
    );
    assert.deepEqual(
      camposConError(
        erroresDe(() => validarLogin({ email: "a@b.co", password: "ñ".repeat(37) }))
      ),
      ["password"]
    );
  });

  it("rechaza una contraseña vacía o con caracteres de control", () => {
    for (const password of [
      "",
      "con\ttabulador",
      "con\nsalto",
      "nulo\u0000dentro",
      "borrar\u007f",
    ]) {
      assert.deepEqual(
        camposConError(
          erroresDe(() => validarLogin({ email: "a@b.co", password }))
        ),
        ["password"],
        JSON.stringify(password)
      );
    }
  });

  it("el mensaje de error nunca repite la contraseña recibida", () => {
    const secreta = `${"x".repeat(80)}-valor-secreto`;
    const detalles = erroresDe(() =>
      validarLogin({ email: "a@b.co", password: secreta })
    );
    assert.ok(!JSON.stringify(detalles).includes("valor-secreto"));
  });
});

describe("esPasswordDeLoginValida", () => {
  it("solo comprueba lo imprescindible: texto, no vacío, ≤ 72 bytes, sin controles", () => {
    assert.equal(esPasswordDeLoginValida("a"), true); // la política completa se exige al CREAR
    assert.equal(esPasswordDeLoginValida(""), false);
    assert.equal(esPasswordDeLoginValida(undefined), false);
    assert.equal(esPasswordDeLoginValida(1234), false);
    assert.equal(esPasswordDeLoginValida("a".repeat(73)), false);
    assert.equal(esPasswordDeLoginValida("a\tb"), false);
  });
});

describe("evaluarPasswordNueva (política de contraseñas)", () => {
  it("acepta una contraseña larga y variada", () => {
    for (let i = 0; i < 20; i++) {
      assert.deepEqual(evaluarPasswordNueva(fuerte()), []);
    }
    assert.deepEqual(evaluarPasswordNueva("correcta caballo pila grapa"), []); // una frase también vale
  });

  it(`exige al menos ${PASSWORD_MIN_CARACTERES} caracteres`, () => {
    const once = fuerte().slice(0, PASSWORD_MIN_CARACTERES - 1);
    const doce = fuerte().slice(0, PASSWORD_MIN_CARACTERES);
    assert.equal(once.length, 11);
    assert.match(evaluarPasswordNueva(once).join("|"), /al menos 12 caracteres/);
    assert.deepEqual(evaluarPasswordNueva(doce), []);
  });

  it("cuenta caracteres, no bytes ni unidades UTF-16 (un emoji es uno)", () => {
    const onceEmojis = "😀😁😂🤣😃😄😅😆😉😊😋"; // 11 caracteres, 44 bytes
    assert.match(
      evaluarPasswordNueva(onceEmojis).join("|"),
      /al menos 12 caracteres/
    );
    assert.deepEqual(evaluarPasswordNueva(`${onceEmojis}😎`), []);
  });

  it("rechaza lo que supera 72 bytes: bcrypt ignoraría el resto", () => {
    const larga = fuerte() + fuerte() + fuerte() + fuerte(); // 4 × 21 = 84 caracteres
    assert.ok(bytesDe(larga) > PASSWORD_MAX_BYTES);
    assert.match(evaluarPasswordNueva(larga).join("|"), /72 bytes/);

    const relleno = (fuerte() + fuerte() + fuerte()).slice(0, 52); // 52 caracteres ASCII
    const conAcentos = "ñ".repeat(10) + relleno; // 20 + 52 = 72 bytes (35 + 37 bytes no cabrían)
    assert.equal(bytesDe(conAcentos), 72);
    assert.deepEqual(evaluarPasswordNueva(conAcentos), []);
    assert.match(evaluarPasswordNueva(`${conAcentos}x`).join("|"), /72 bytes/);
  });

  it("rechaza caracteres de control", () => {
    assert.match(evaluarPasswordNueva(`${fuerte()}\t`).join("|"), /control/);
    assert.match(evaluarPasswordNueva(`${fuerte()}\n`).join("|"), /control/);
  });

  it("rechaza un solo carácter repetido, secuencias y patrones repetidos", () => {
    assert.match(evaluarPasswordNueva("aaaaaaaaaaaa").join("|"), /repetido/);
    assert.match(evaluarPasswordNueva("abcdefghijkl").join("|"), /secuencia/);
    assert.match(evaluarPasswordNueva("lkjihgfedcba").join("|"), /secuencia/);
    assert.match(evaluarPasswordNueva("abcabcabcabc").join("|"), /patrón repetido/);
    assert.match(evaluarPasswordNueva("ab12ab12ab12").join("|"), /patrón repetido/);
  });

  it("rechaza filas del teclado", () => {
    for (const debil of [
      "qwertyuiop",
      "Qwertyuiop-1",
      "x-asdfghjkl",
      "poiuytrewq99",
    ]) {
      const relleno = debil.length < 12 ? debil + "-Zk" : debil;
      assert.match(evaluarPasswordNueva(relleno).join("|"), /teclado/, relleno);
    }
  });

  it("rechaza las contraseñas más conocidas, aunque cambien mayúsculas o separadores", () => {
    for (const comun of [
      "Password1234",
      "password-1234",
      "CONTRASEÑA1234",
      "Forja-Gym-1234",
      "Change.Me.1234",
    ]) {
      assert.match(evaluarPasswordNueva(comun).join("|"), /más conocidas/, comun);
    }
  });

  it("rechaza contraseñas que contienen el correo o el nombre del administrador", () => {
    const contexto = {
      email: "carlos.ruiz@forja.test",
      nombre: "María Fernanda López",
    };

    assert.match(
      evaluarPasswordNueva("xx-Carlos.Ruiz-9931", contexto).join("|"),
      /correo/
    );
    assert.match(
      evaluarPasswordNueva("Mi-FERNANDA-7731-zq", contexto).join("|"),
      /nombre/
    );
    // Sin contexto no hay nada que comparar.
    assert.deepEqual(evaluarPasswordNueva("xx-Carlos.Ruiz-9931"), []);
    // Partes cortas (de menos de 4 letras) no cuentan: «Ana» o «de» no bloquean.
    assert.deepEqual(
      evaluarPasswordNueva(`ana-${fuerte()}`, {
        email: "ana@forja.test",
        nombre: "Ana de Paz",
      }),
      []
    );
  });

  it("un valor que no es texto no es una contraseña", () => {
    for (const valor of [undefined, null, 123456789012, ["a".repeat(12)], {}]) {
      assert.deepEqual(evaluarPasswordNueva(valor), [
        "La contraseña debe ser texto.",
      ]);
    }
  });

  it("aplica NFKC antes de contar: seis «é» descompuestas son seis caracteres, no doce", () => {
    const descompuesta = "é".repeat(6); // 12 caracteres sueltos sin normalizar
    assert.equal([...descompuesta].length, 12);
    assert.match(
      evaluarPasswordNueva(descompuesta).join("|"),
      /al menos 12 caracteres/
    );
  });
});

describe("validarPasswordNueva", () => {
  it("no lanza si la contraseña es válida", () => {
    assert.doesNotThrow(() => validarPasswordNueva(fuerte()));
  });

  it("lanza un 422 con un detalle por problema y sin repetir la contraseña", () => {
    const debil = "abc123";
    const detalles = erroresDe(() => validarPasswordNueva(debil));
    assert.ok(detalles.length >= 1);
    assert.ok(detalles.every((d) => d.campo === "password"));
    assert.ok(!JSON.stringify(detalles).includes(debil));
  });
});
