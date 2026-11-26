import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DIAS_POR_VENCER,
  ESTADOS_MEMBRESIA,
  calcularDiasRestantes,
  clasificarDiasRestantes,
  estaVencida,
  obtenerEstadoMembresia,
} from "../src/utils/membershipStatus.js";

const { VIGENTE, POR_VENCER, VENCIDA } = ESTADOS_MEMBRESIA;

// 10:00 a. m. del 20 de enero de 2027 en Bogotá.
const AHORA = new Date("2027-01-20T15:00:00.000Z");

describe("clasificarDiasRestantes: la tabla del negocio", () => {
  it("coincide con los ejemplos del enunciado", () => {
    const tabla = [
      [30, VIGENTE],
      [10, VIGENTE],
      [5, POR_VENCER],
      [3, POR_VENCER],
      [1, POR_VENCER],
      [0, POR_VENCER],
      [-1, VENCIDA],
      [-10, VENCIDA],
    ];
    for (const [dias, estado] of tabla) {
      assert.equal(clasificarDiasRestantes(dias), estado, `${dias} días`);
    }
  });

  it("en los bordes: 6 días es vigente, 5 por vencer, 0 por vencer, -1 vencida", () => {
    assert.equal(clasificarDiasRestantes(DIAS_POR_VENCER + 1), VIGENTE);
    assert.equal(clasificarDiasRestantes(DIAS_POR_VENCER), POR_VENCER);
    assert.equal(clasificarDiasRestantes(0), POR_VENCER);
    assert.equal(clasificarDiasRestantes(-1), VENCIDA);
  });

  it("soporta valores extremos", () => {
    assert.equal(clasificarDiasRestantes(36500), VIGENTE);
    assert.equal(clasificarDiasRestantes(-36500), VENCIDA);
  });

  it("exige un número entero", () => {
    for (const dias of [1.5, NaN, Infinity, "5", null, undefined]) {
      assert.throws(() => clasificarDiasRestantes(dias), TypeError, String(dias));
    }
  });

  it("expone solo tres estados", () => {
    assert.deepEqual(Object.values(ESTADOS_MEMBRESIA).sort(), [
      "por_vencer",
      "vencida",
      "vigente",
    ]);
  });
});

describe("calcularDiasRestantes", () => {
  it("cuenta días calendario desde hoy (en Bogotá) hasta el vencimiento", () => {
    const casos = [
      ["2027-02-19", 30],
      ["2027-01-26", 6],
      ["2027-01-25", 5],
      ["2027-01-20", 0], // vence hoy
      ["2027-01-19", -1], // venció ayer
      ["2026-12-31", -20],
    ];
    for (const [vencimiento, esperado] of casos) {
      assert.equal(
        calcularDiasRestantes(vencimiento, AHORA),
        esperado,
        vencimiento
      );
    }
  });

  it("acepta la mensualidad entera además de la fecha", () => {
    assert.equal(
      calcularDiasRestantes({ fechaVencimiento: "2027-01-25" }, AHORA),
      5
    );
  });

  it("rechaza fechas que no son AAAA-MM-DD", () => {
    for (const valor of [
      "25/01/2027",
      undefined,
      null,
      new Date("2027-01-25"),
      {},
    ]) {
      assert.throws(
        () => calcularDiasRestantes(valor, AHORA),
        TypeError,
        String(valor)
      );
    }
  });
});

describe("estado en el día del vencimiento y en el cambio de día de Colombia", () => {
  it("el día del vencimiento da 0 días a cualquier hora del día de Bogotá", () => {
    // Del primer al último milisegundo del 31 de enero en Bogotá.
    const inicio = Date.parse("2027-01-31T05:00:00.000Z");
    const fin = Date.parse("2027-02-01T04:59:59.999Z");

    for (let t = inicio; t <= fin; t += 15 * 60 * 1000) {
      const ahora = new Date(t);
      assert.equal(
        calcularDiasRestantes("2027-01-31", ahora),
        0,
        ahora.toISOString()
      );
      assert.equal(obtenerEstadoMembresia("2027-01-31", ahora), POR_VENCER);
      assert.equal(estaVencida("2027-01-31", ahora), false);
    }
    // Y el último milisegundo del día:
    const ultimo = new Date(fin);
    assert.equal(calcularDiasRestantes("2027-01-31", ultimo), 0);
    assert.equal(obtenerEstadoMembresia("2027-01-31", ultimo), POR_VENCER);
  });

  it("pasa a vencida justo en la medianoche de Bogotá, no antes", () => {
    const ultimoInstante = new Date("2027-02-01T04:59:59.999Z"); // 23:59:59.999 del 31
    const primerInstante = new Date("2027-02-01T05:00:00.000Z"); // 00:00:00.000 del 1

    assert.equal(estaVencida("2027-01-31", ultimoInstante), false);
    assert.equal(obtenerEstadoMembresia("2027-01-31", ultimoInstante), POR_VENCER);

    assert.equal(estaVencida("2027-01-31", primerInstante), true);
    assert.equal(calcularDiasRestantes("2027-01-31", primerInstante), -1);
    assert.equal(obtenerEstadoMembresia("2027-01-31", primerInstante), VENCIDA);
  });

  it("un servidor en UTC no adelanta el día: a las 10 p. m. del 31 en Bogotá la mensualidad del 31 sigue vigente", () => {
    // En UTC ya son las 03:00 del 1 de febrero. Calcular con el día UTC la daría por vencida.
    const ahora = new Date("2027-02-01T03:00:00.000Z");
    assert.equal(ahora.getUTCDate(), 1);

    assert.equal(calcularDiasRestantes("2027-01-31", ahora), 0);
    assert.equal(estaVencida("2027-01-31", ahora), false);
    assert.equal(obtenerEstadoMembresia("2027-01-31", ahora), POR_VENCER);
  });

  it("la hora del día no altera el resultado: mismo día de Bogotá, mismo estado", () => {
    const mismaFecha = [
      "2027-01-20T05:00:00.000Z", // 00:00 en Bogotá
      "2027-01-20T12:34:56.000Z",
      "2027-01-21T04:59:59.999Z", // 23:59:59.999
    ];
    for (const instante of mismaFecha) {
      const ahora = new Date(instante);
      assert.equal(calcularDiasRestantes("2027-01-25", ahora), 5, instante);
      assert.equal(
        obtenerEstadoMembresia("2027-01-25", ahora),
        POR_VENCER,
        instante
      );
      assert.equal(obtenerEstadoMembresia("2027-01-26", ahora), VIGENTE, instante);
    }
  });
});

describe("obtenerEstadoMembresia y estaVencida", () => {
  it("clasifica con fechas reales alrededor de hoy", () => {
    const casos = [
      ["2027-02-19", VIGENTE], // 30
      ["2027-01-26", VIGENTE], // 6
      ["2027-01-25", POR_VENCER], // 5
      ["2027-01-23", POR_VENCER], // 3
      ["2027-01-20", POR_VENCER], // 0
      ["2027-01-19", VENCIDA], // -1
      ["2026-12-31", VENCIDA], // -20
    ];
    for (const [vencimiento, estado] of casos) {
      assert.equal(obtenerEstadoMembresia(vencimiento, AHORA), estado, vencimiento);
    }
  });

  it("estaVencida es verdadera solo cuando la fecha ya pasó", () => {
    assert.equal(estaVencida("2027-01-19", AHORA), true);
    assert.equal(estaVencida("2027-01-20", AHORA), false);
    assert.equal(estaVencida("2027-01-21", AHORA), false);
  });

  it("el estado se calcula en el momento: la misma mensualidad cambia con el paso del tiempo", () => {
    const mensualidad = { fechaVencimiento: "2027-01-31" };
    const evolucion = [
      ["2027-01-20T15:00:00Z", VIGENTE], // 11 días
      ["2027-01-25T15:00:00Z", VIGENTE], // 6
      ["2027-01-26T15:00:00Z", POR_VENCER], // 5
      ["2027-01-31T15:00:00Z", POR_VENCER], // 0
      ["2027-02-01T15:00:00Z", VENCIDA], // -1
    ];
    for (const [instante, estado] of evolucion) {
      assert.equal(
        obtenerEstadoMembresia(mensualidad, new Date(instante)),
        estado,
        instante
      );
    }
  });
});
