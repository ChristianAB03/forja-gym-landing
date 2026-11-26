import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AppError } from "../src/utils/AppError.js";
import {
  coincidenUltimosDigitos,
  esDocumentoValido,
  normalizarDocumento,
  sonCuatroDigitos,
} from "../src/validators/client.validator.js";
import {
  MENSAJES_CONSULTA_PUBLICA as M,
  validarConsultaPublica,
} from "../src/validators/consultaPublica.validator.js";

const CEDULA = "1012345678";
const DIGITOS = "4567";
const BASE = { cedula: CEDULA, ultimosDigitosTelefono: DIGITOS };

const validar = (extra) => validarConsultaPublica({ ...BASE, ...extra });

function rechazo(input) {
  try {
    validarConsultaPublica(input);
  } catch (error) {
    assert.ok(error instanceof AppError, "se esperaba un AppError");
    assert.equal(error.statusCode, 422);
    assert.equal(error.code, "VALIDATION_ERROR");
    return error;
  }
  assert.fail(`se aceptó ${JSON.stringify(input)}`);
}

const rechazoCedula = (cedula) => rechazo({ ...BASE, cedula });
const rechazoDigitos = (ultimosDigitosTelefono) =>
  rechazo({ ...BASE, ultimosDigitosTelefono });

describe("validarConsultaPublica: documento", () => {
  it("devuelve el documento como se guarda, venga escrito con puntos, guiones o espacios", () => {
    for (const escrita of [
      CEDULA,
      "1.012.345.678",
      "1 012 345 678",
      "1-012-345-678",
      `  ${CEDULA}  `,
      "1.012.345-678",
    ]) {
      assert.deepEqual(validar({ cedula: escrita }), BASE, escrita);
    }
  });

  it("normaliza EXACTAMENTE igual que al dar de alta a un cliente (y cumple su mismo formato)", () => {
    for (const escrita of [
      "12345",
      "00123456",
      "1.012.345.678",
      "ab123456",
      "AB-12 34.56",
      "9".repeat(20),
    ]) {
      const { cedula } = validar({ cedula: escrita });
      assert.equal(cedula, normalizarDocumento(escrita), escrita);
      assert.ok(esDocumentoValido(cedula), escrita);
    }
  });

  it("conserva los ceros iniciales y admite documentos con letras (pasaportes)", () => {
    assert.equal(validar({ cedula: "0012345678" }).cedula, "0012345678");
    assert.equal(validar({ cedula: "ab123456" }).cedula, "AB123456");
  });

  it("rechaza lo que no tiene el formato de un documento: vacío, corto, largo o solo signos", () => {
    for (const mala of [
      "",
      " ",
      "1",
      "1234",
      "1.2.3.4",
      "...-...",
      "9".repeat(21),
    ]) {
      assert.deepEqual(rechazoCedula(mala).details, [
        { campo: "cedula", mensaje: M.cedulaInvalida },
      ]);
    }
  });

  it("no «arregla» en silencio los símbolos: solo letras, números, espacios, puntos y guiones", () => {
    for (const mala of [
      "10*12345678",
      "1012345678$",
      "10,123,456",
      "1012345678;",
      "1012_345_678",
      "10/12/345",
      "1012345678'--",
      "1012345678\u0000",
      "1012\t345678",
      "1012\n345678",
      "１０１２３４５６７８", // cifras de ancho completo
      "10123456٧8", // un dígito árabe
      "1012345678 OR 1=1",
    ]) {
      rechazoCedula(mala);
    }
  });

  it("rechaza un texto demasiado largo sin intentar normalizarlo", () => {
    rechazoCedula("9".repeat(33));
    rechazoCedula(`${" ".repeat(40)}${CEDULA}`);
    assert.equal(validar({ cedula: `  ${CEDULA}  ` }).cedula, CEDULA);
  });

  it("exige que sea TEXTO: un número (perdería ceros), un objeto, un arreglo, un booleano o null se rechazan", () => {
    for (const mala of [
      1012345678,
      { $ne: null },
      { $gt: "" },
      [CEDULA],
      true,
      null,
    ]) {
      assert.deepEqual(rechazoCedula(mala).details, [
        { campo: "cedula", mensaje: M.cedulaTipo },
      ]);
    }
  });
});

describe("validarConsultaPublica: últimos 4 dígitos del teléfono", () => {
  it("acepta exactamente 4 dígitos (con ceros iniciales y espacios alrededor)", () => {
    for (const [escrito, esperado] of [
      ["4567", "4567"],
      ["0007", "0007"],
      [" 4567 ", "4567"],
      ["４５６７", "4567"], // ancho completo: NFKC, como al guardar el teléfono
    ]) {
      assert.equal(
        validar({ ultimosDigitosTelefono: escrito }).ultimosDigitosTelefono,
        esperado,
        escrito
      );
    }
  });

  it("rechaza cualquier otra cosa, también un teléfono entero", () => {
    for (const mala of [
      "",
      "123",
      "12345",
      "3001234567",
      "45 67",
      "45-67",
      "45.7",
      "abcd",
      "4567'",
      "٤٥٦٧", // dígitos árabes
    ]) {
      assert.deepEqual(rechazoDigitos(mala).details, [
        { campo: "ultimosDigitosTelefono", mensaje: M.digitosInvalidos },
      ]);
    }
  });

  it("exige que sea TEXTO: un número perdería los ceros iniciales", () => {
    for (const mala of [4567, 7, { $ne: null }, ["4567"], false, null]) {
      assert.deepEqual(rechazoDigitos(mala).details, [
        { campo: "ultimosDigitosTelefono", mensaje: M.digitosTipo },
      ]);
    }
  });

  it("los dos datos son obligatorios (se dicen los dos a la vez)", () => {
    assert.deepEqual(rechazo({}).details, [
      { campo: "cedula", mensaje: M.cedulaObligatoria },
      { campo: "ultimosDigitosTelefono", mensaje: M.digitosObligatorios },
    ]);
    assert.deepEqual(rechazo({ cedula: CEDULA }).details, [
      { campo: "ultimosDigitosTelefono", mensaje: M.digitosObligatorios },
    ]);
  });
});

describe("validarConsultaPublica: campos de más y entradas hostiles", () => {
  it("devuelve solo los dos campos permitidos", () => {
    assert.deepEqual(validar(), BASE);
    assert.deepEqual(Object.keys(validar()).sort(), [
      "cedula",
      "ultimosDigitosTelefono",
    ]);
  });

  it("cualquier otro campo se rechaza SIN repetir su nombre ni su valor; el código de cliente no identifica", () => {
    const hostiles = [
      { ...BASE, id: "507f1f77bcf86cd799439011" },
      { ...BASE, codigoCliente: "FGK7M3P9XQ2R" },
      { ...BASE, telefono: "3001234567" },
      { ...BASE, $where: "sleep(1000)" },
      { codigoCliente: "FGK7M3P9XQ2R" },
      { documento: CEDULA },
    ];
    for (const input of hostiles) {
      const error = rechazo(input);
      assert.deepEqual(error.details, [
        { campo: "cuerpo", mensaje: M.camposNoPermitidos },
      ]);
      const texto = JSON.stringify(error.details) + error.message;
      for (const [clave, valor] of Object.entries(input)) {
        if (clave === "cedula" || clave === "ultimosDigitosTelefono") continue;
        assert.ok(!texto.includes(`"${clave}"`), `repite «${clave}»`);
        assert.ok(!texto.includes(valor), `repite «${valor}»`);
      }
    }
  });

  it("ningún mensaje de error contiene lo que se envió", () => {
    for (const mala of ["10*12345678", "9".repeat(25), "1012345678$"]) {
      const error = rechazoCedula(mala);
      assert.ok(!JSON.stringify(error.details).includes(mala));
      assert.ok(!error.message.includes(mala));
    }
    const error = rechazoDigitos("3001234567");
    assert.ok(!JSON.stringify(error.details).includes("3001234567"));
  });

  it("el cuerpo debe ser un objeto: no vale ausente, un arreglo, un texto ni null", () => {
    for (const malo of [undefined, null, [], [BASE], CEDULA, 7]) {
      assert.equal(rechazo(malo).details[0].campo, "cuerpo");
    }
  });

  it("una propiedad heredada o un «__proto__» no pasan por válidas", () => {
    rechazo(
      JSON.parse(
        `{"cedula":"${CEDULA}","ultimosDigitosTelefono":"4567","__proto__":{"a":1}}`
      )
    );
    rechazo(Object.create(BASE));
  });
});

describe("coincidenUltimosDigitos (la comprobación de identidad)", () => {
  it("solo coincide con el FINAL del teléfono guardado", () => {
    assert.ok(coincidenUltimosDigitos("3001234567", "4567"));
    assert.ok(coincidenUltimosDigitos("573001234567", "4567")); // con indicativo
    assert.ok(coincidenUltimosDigitos("6011230007", "0007"));
    for (const digitos of ["3001", "0012", "4568", "567", "34567", ""]) {
      assert.ok(!coincidenUltimosDigitos("3001234567", digitos), digitos);
    }
  });

  it("normaliza igual que al guardar (datos cargados con signos)", () => {
    assert.ok(coincidenUltimosDigitos("+57 (300) 123-45.67", "4567"));
  });

  it("sin teléfono, o con uno que no cumple la regla de 7 a 15 dígitos, NADA coincide", () => {
    for (const telefono of [
      undefined,
      null,
      "",
      "   ",
      "4567",
      "123456",
      "1".repeat(16),
      "300 ABC 4567",
      3001234567,
    ]) {
      for (const digitos of ["4567", "0000", "1111", ""]) {
        assert.ok(
          !coincidenUltimosDigitos(telefono, digitos),
          `${String(telefono)} / «${digitos}»`
        );
      }
    }
  });

  it("los dígitos tienen que ser exactamente 4 cifras", () => {
    assert.ok(sonCuatroDigitos("0000"));
    for (const malo of ["", "123", "12345", "12a4", " 123", 1234, null]) {
      assert.ok(!sonCuatroDigitos(malo), String(malo));
    }
  });
});
