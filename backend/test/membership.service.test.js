import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  obtenerMembresiaActual,
  obtenerMembresiaVigente,
  obtenerUltimaMembresia,
  ordenarHistorial,
  resumirEstadoCliente,
} from "../src/services/membership.service.js";

let secuencia = 0;
/** Una mensualidad de prueba, congelada: si el código la modifica, la prueba falla. */
const m = (fechaInicio, fechaVencimiento, extra = {}) =>
  Object.freeze({
    _id: `m${++secuencia}`,
    fechaInicio,
    fechaVencimiento,
    valor: 80000,
    valorRenovacion: 80000,
    ...extra,
  });
const historial = (...membresias) => Object.freeze(membresias);

// Mediodía en Bogotá (UTC-5) de cada fecha: el día de Bogotá coincide con el nombre.
const a = (fecha) => new Date(`${fecha}T17:00:00.000Z`);

describe("ordenarHistorial", () => {
  it("ordena cronológicamente, sin importar el orden de entrada", () => {
    const enero = m("2027-01-01", "2027-01-31");
    const febrero = m("2027-02-01", "2027-02-28");
    const marzo = m("2027-03-01", "2027-03-31");

    assert.deepEqual(ordenarHistorial(historial(marzo, enero, febrero)), [
      enero,
      febrero,
      marzo,
    ]);
    assert.deepEqual(
      ordenarHistorial(historial(enero, febrero, marzo), { descendente: true }),
      [marzo, febrero, enero]
    );
  });

  it("devuelve una copia y no modifica el historial recibido", () => {
    const entrada = historial(
      m("2027-02-01", "2027-02-28"),
      m("2027-01-01", "2027-01-31")
    );
    const copia = [...entrada];
    const salida = ordenarHistorial(entrada);

    assert.notEqual(salida, entrada);
    assert.deepEqual([...entrada], copia); // mismo orden que antes
  });

  it("desempata con la fecha de creación y luego con el id, siempre igual", () => {
    const antes = m("2027-01-01", "2027-01-31", {
      createdAt: new Date("2027-01-01T10:00:00Z"),
    });
    const despues = m("2027-01-01", "2027-01-31", {
      createdAt: new Date("2027-01-02T10:00:00Z"),
    });
    assert.deepEqual(ordenarHistorial(historial(despues, antes)), [antes, despues]);

    const x = m("2027-01-01", "2027-01-31", { _id: "a" });
    const y = m("2027-01-01", "2027-01-31", { _id: "b" });
    assert.deepEqual(ordenarHistorial(historial(y, x)), [x, y]);
  });

  it("acepta un historial vacío y rechaza datos corruptos", () => {
    assert.deepEqual(ordenarHistorial([]), []);
    assert.throws(() => ordenarHistorial("no es un arreglo"), TypeError);
    assert.throws(
      () => ordenarHistorial([{ fechaInicio: "2027-01-01" }]),
      TypeError
    );
    assert.throws(
      () => ordenarHistorial([m("01/01/2027", "2027-01-31")]),
      TypeError
    );
  });
});

describe("obtenerUltimaMembresia", () => {
  it("es null si el cliente no tiene mensualidades", () => {
    assert.equal(obtenerUltimaMembresia([]), null);
  });

  it("devuelve la que termina más tarde, esté donde esté en el arreglo", () => {
    const enero = m("2027-01-01", "2027-01-31", { valor: 80000 });
    const febrero = m("2027-02-01", "2027-02-28", { valor: 80000 });
    const marzo = m("2027-03-01", "2027-03-31", { valor: 90000 });

    for (const orden of [
      [enero, febrero, marzo],
      [marzo, enero, febrero],
      [febrero, marzo, enero],
    ]) {
      assert.equal(obtenerUltimaMembresia(historial(...orden)), marzo);
    }
  });

  it("es la misma referencia, no una copia", () => {
    const unica = m("2027-01-01", "2027-01-31");
    assert.equal(obtenerUltimaMembresia(historial(unica)), unica);
  });
});

describe("obtenerMembresiaVigente (la que cubre hoy)", () => {
  const febrero = m("2027-02-01", "2027-02-28");

  it("incluye los dos extremos: el día de inicio y el día de vencimiento", () => {
    assert.equal(
      obtenerMembresiaVigente(historial(febrero), a("2027-02-01")),
      febrero
    );
    assert.equal(
      obtenerMembresiaVigente(historial(febrero), a("2027-02-15")),
      febrero
    );
    assert.equal(
      obtenerMembresiaVigente(historial(febrero), a("2027-02-28")),
      febrero
    );
  });

  it("no cubre el día anterior al inicio ni el posterior al vencimiento", () => {
    assert.equal(
      obtenerMembresiaVigente(historial(febrero), a("2027-01-31")),
      null
    );
    assert.equal(
      obtenerMembresiaVigente(historial(febrero), a("2027-03-01")),
      null
    );
  });

  it("entre dos mensualidades consecutivas siempre hay exactamente una vigente", () => {
    const enero = m("2027-01-01", "2027-01-31");
    const h = historial(enero, febrero);
    assert.equal(obtenerMembresiaVigente(h, a("2027-01-31")), enero);
    assert.equal(obtenerMembresiaVigente(h, a("2027-02-01")), febrero);
  });

  it("es null en un hueco entre mensualidades y sin historial", () => {
    const h = historial(
      m("2027-01-01", "2027-01-31"),
      m("2027-03-01", "2027-03-31")
    );
    assert.equal(obtenerMembresiaVigente(h, a("2027-02-10")), null);
    assert.equal(obtenerMembresiaVigente([], a("2027-02-10")), null);
  });

  it("usa el día de Bogotá: a las 10 p. m. del 28 sigue vigente aunque en UTC ya sea marzo", () => {
    assert.equal(
      obtenerMembresiaVigente(
        historial(febrero),
        new Date("2027-03-01T03:00:00.000Z")
      ),
      febrero
    );
    assert.equal(
      obtenerMembresiaVigente(
        historial(febrero),
        new Date("2027-03-01T05:00:00.000Z")
      ),
      null
    );
  });
});

describe("obtenerMembresiaActual (vigente o, si no hay, la más reciente)", () => {
  const enero = m("2027-01-01", "2027-01-31");
  const febrero = m("2027-02-01", "2027-02-28");
  const abril = m("2027-04-01", "2027-04-30");

  it("la vigente tiene prioridad", () => {
    assert.equal(
      obtenerMembresiaActual(historial(enero, febrero), a("2027-02-10")),
      febrero
    );
  });

  it("sin vigente, la más reciente que ya empezó", () => {
    assert.equal(
      obtenerMembresiaActual(historial(enero, febrero), a("2027-03-15")),
      febrero
    );
    // Hay una futura (abril), pero la última que empezó es la de febrero.
    assert.equal(
      obtenerMembresiaActual(historial(enero, febrero, abril), a("2027-03-15")),
      febrero
    );
  });

  it("si todas empiezan en el futuro, la primera que empezará", () => {
    assert.equal(
      obtenerMembresiaActual(historial(abril, enero), a("2026-12-01")),
      enero
    );
  });

  it("es null sin mensualidades", () => {
    assert.equal(obtenerMembresiaActual([], a("2027-02-10")), null);
  });
});

describe("resumirEstadoCliente", () => {
  const AHORA = a("2027-01-20");

  it("sin mensualidades no hay estado (no es ninguno de los tres)", () => {
    assert.deepEqual(resumirEstadoCliente([], AHORA), {
      tieneMembresias: false,
      estado: null,
      diasRestantes: null,
      fechaVencimiento: null,
      valorRenovacion: null,
      ultima: null,
      vigente: null,
      cubiertoHoy: false,
    });
  });

  it("vigente: más de 5 días restantes", () => {
    const actual = m("2027-01-01", "2027-02-19", { valorRenovacion: 85000 });
    const resumen = resumirEstadoCliente(historial(actual), AHORA);

    assert.equal(resumen.estado, "vigente");
    assert.equal(resumen.diasRestantes, 30);
    assert.equal(resumen.fechaVencimiento, "2027-02-19");
    assert.equal(resumen.valorRenovacion, 85000);
    assert.equal(resumen.cubiertoHoy, true);
    assert.equal(resumen.vigente, actual);
    assert.equal(resumen.ultima, actual);
  });

  it("por vencer: de 0 a 5 días, y el día del vencimiento todavía cuenta", () => {
    assert.equal(
      resumirEstadoCliente(historial(m("2026-12-21", "2027-01-23")), AHORA).estado,
      "por_vencer"
    );
    assert.equal(
      resumirEstadoCliente(historial(m("2026-12-21", "2027-01-25")), AHORA)
        .diasRestantes,
      5
    );

    const venceHoy = resumirEstadoCliente(
      historial(m("2026-12-21", "2027-01-20")),
      AHORA
    );
    assert.equal(venceHoy.estado, "por_vencer");
    assert.equal(venceHoy.diasRestantes, 0);
    assert.equal(venceHoy.cubiertoHoy, true);
  });

  it("vencida: ya pasó la fecha; los días restantes son negativos y hoy no está cubierto", () => {
    const resumen = resumirEstadoCliente(
      historial(m("2026-12-01", "2027-01-15")),
      AHORA
    );

    assert.equal(resumen.estado, "vencida");
    assert.equal(resumen.diasRestantes, -5);
    assert.equal(resumen.vigente, null);
    assert.equal(resumen.cubiertoHoy, false);
    assert.ok(resumen.ultima);
  });

  it("con varias mensualidades históricas usa la última, esté donde esté", () => {
    const enero = m("2027-01-01", "2027-01-31", {
      valor: 80000,
      valorRenovacion: 80000,
    });
    const febrero = m("2027-02-01", "2027-02-28", {
      valor: 80000,
      valorRenovacion: 80000,
    });
    const marzo = m("2027-03-01", "2027-03-31", {
      valor: 90000,
      valorRenovacion: 95000,
    });

    const resumen = resumirEstadoCliente(
      historial(marzo, enero, febrero),
      a("2027-04-05")
    );
    assert.equal(resumen.ultima, marzo);
    assert.equal(resumen.estado, "vencida");
    assert.equal(resumen.diasRestantes, -5);
    assert.equal(resumen.valorRenovacion, 95000); // el de la última, no el de las anteriores
  });

  it("renovación anticipada: el estado es el de lo ya pagado (la siguiente), y hoy está cubierto por la actual", () => {
    const enCurso = m("2027-01-01", "2027-01-23"); // quedan 3 días
    const siguiente = m("2027-01-24", "2027-02-23"); // ya pagada
    const resumen = resumirEstadoCliente(historial(enCurso, siguiente), AHORA);

    assert.equal(resumen.estado, "vigente"); // no «por vencer»: el cliente ya renovó
    assert.equal(resumen.diasRestantes, 34);
    assert.equal(resumen.ultima, siguiente);
    assert.equal(resumen.vigente, enCurso);
    assert.equal(resumen.cubiertoHoy, true);
  });

  it("con un hueco antes de una mensualidad futura: estado vigente, pero hoy no está cubierto", () => {
    const vencida = m("2026-12-01", "2027-01-10");
    const futura = m("2027-01-25", "2027-02-24");
    const resumen = resumirEstadoCliente(historial(vencida, futura), AHORA);

    assert.equal(resumen.estado, "vigente");
    assert.equal(resumen.cubiertoHoy, false);
    assert.equal(resumen.vigente, null);
  });

  it("cambia de estado exactamente en la medianoche de Bogotá", () => {
    const enero = historial(m("2027-01-01", "2027-01-31"));

    const antes = resumirEstadoCliente(enero, new Date("2027-02-01T04:59:59.999Z"));
    assert.equal(antes.diasRestantes, 0);
    assert.equal(antes.estado, "por_vencer");
    assert.equal(antes.cubiertoHoy, true);

    const despues = resumirEstadoCliente(
      enero,
      new Date("2027-02-01T05:00:00.000Z")
    );
    assert.equal(despues.diasRestantes, -1);
    assert.equal(despues.estado, "vencida");
    assert.equal(despues.cubiertoHoy, false);
  });

  it("no modifica el historial recibido", () => {
    const h = historial(
      m("2027-02-01", "2027-02-28"),
      m("2027-01-01", "2027-01-31")
    );
    const antes = JSON.stringify(h);
    resumirEstadoCliente(h, AHORA);
    obtenerMembresiaActual(h, AHORA);
    assert.equal(JSON.stringify(h), antes);
  });
});
