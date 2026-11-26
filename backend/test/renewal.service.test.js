import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SITUACIONES_PREVIAS,
  buscarSuperposicion,
  calcularInicioDeRenovacion,
  periodosSeSuperponen,
  planificarRenovacion,
  validarPeriodo,
} from "../src/services/renewal.service.js";
import { AppError } from "../src/utils/AppError.js";
import { hoyEnBogota, numeroDeDia, sumarDias } from "../src/utils/dateUtils.js";

const CLIENTE = Object.freeze({ _id: "65f1a2b3c4d5e6f7a8b9c0d1", activo: true });
const HOY = "2027-01-15";
const AHORA = new Date("2027-01-15T15:00:00.000Z"); // 10:00 a. m. del 15 de enero en Bogotá

let secuencia = 0;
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

const renovar = (membresias, entrada, ahora = AHORA) =>
  planificarRenovacion({ cliente: CLIENTE, membresias, ahora, ...entrada });

/** Espera un AppError con ese estado y código y devuelve sus detalles. */
function rechazo(fn, estado, codigo) {
  try {
    fn();
  } catch (err) {
    assert.ok(err instanceof AppError, `no es AppError: ${err}`);
    assert.equal(err.statusCode, estado);
    assert.equal(err.code, codigo);
    return err.details ?? [];
  }
  return assert.fail("debía lanzar un AppError");
}

describe("períodos y superposición", () => {
  const p = (fechaInicio, fechaVencimiento) => ({ fechaInicio, fechaVencimiento });

  it("dos períodos se superponen si comparten al menos un día (extremos incluidos)", () => {
    const tabla = [
      [p("2027-01-01", "2027-01-31"), p("2027-01-31", "2027-02-28"), true], // comparten el 31
      [p("2027-01-01", "2027-01-31"), p("2027-02-01", "2027-02-28"), false], // consecutivos
      [p("2027-01-01", "2027-01-31"), p("2027-01-01", "2027-01-31"), true], // idénticos
      [p("2027-01-01", "2027-03-31"), p("2027-02-01", "2027-02-28"), true], // uno dentro de otro
      [p("2027-02-01", "2027-02-28"), p("2027-01-01", "2027-03-31"), true],
      [p("2027-01-01", "2027-01-10"), p("2027-01-20", "2027-01-30"), false], // separados
      [p("2027-01-10", "2027-01-10"), p("2027-01-10", "2027-01-10"), true], // el mismo día
    ];
    for (const [x, y, esperado] of tabla) {
      assert.equal(
        periodosSeSuperponen(x, y),
        esperado,
        `${JSON.stringify(x)} / ${JSON.stringify(y)}`
      );
      assert.equal(periodosSeSuperponen(y, x), esperado, "es simétrica");
    }
  });

  it("buscarSuperposicion devuelve la mensualidad que choca, o null", () => {
    const enero = m("2027-01-01", "2027-01-31");
    const marzo = m("2027-03-01", "2027-03-31");
    assert.equal(
      buscarSuperposicion(p("2027-01-20", "2027-02-10"), [enero, marzo]),
      enero
    );
    assert.equal(
      buscarSuperposicion(p("2027-02-01", "2027-02-28"), [enero, marzo]),
      null
    );
  });

  it("al editar, ignorarId evita que una mensualidad choque consigo misma", () => {
    const enero = m("2027-01-01", "2027-01-31", { _id: "enero" });
    const periodo = p("2027-01-01", "2027-02-10");
    assert.equal(buscarSuperposicion(periodo, [enero]), enero);
    assert.equal(
      buscarSuperposicion(periodo, [enero], { ignorarId: "enero" }),
      null
    );
  });
});

describe("validarPeriodo", () => {
  const enero = m("2027-01-01", "2027-01-31", { _id: "enero" });
  const marzo = m("2027-03-01", "2027-03-31", { _id: "marzo" });

  it("devuelve el período si es coherente y no choca", () => {
    const periodo = { fechaInicio: "2027-02-01", fechaVencimiento: "2027-02-28" };
    assert.equal(validarPeriodo(periodo, [enero, marzo]), periodo);
  });

  it("el vencimiento anterior al inicio es un error de validación (422)", () => {
    const detalles = rechazo(
      () =>
        validarPeriodo(
          { fechaInicio: "2027-02-10", fechaVencimiento: "2027-02-09" },
          []
        ),
      422,
      "VALIDATION_ERROR"
    );
    assert.equal(detalles[0].campo, "fechaVencimiento");
    assert.match(detalles[0].mensaje, /2027-02-10/);
  });

  it("una superposición es un conflicto (409) e indica con qué período choca", () => {
    const detalles = rechazo(
      () =>
        validarPeriodo(
          { fechaInicio: "2027-01-31", fechaVencimiento: "2027-02-10" },
          [enero]
        ),
      409,
      "MEMBERSHIP_OVERLAP"
    );
    assert.match(detalles[0].mensaje, /2027-01-01 al 2027-01-31/);
  });

  it("al editar, se puede alargar una mensualidad hasta rozar la siguiente, pero no pisarla", () => {
    const antes = { fechaInicio: "2027-01-01", fechaVencimiento: "2027-02-28" };
    assert.doesNotThrow(() =>
      validarPeriodo(antes, [enero, marzo], { ignorarId: "enero" })
    );

    const pisando = { fechaInicio: "2027-01-01", fechaVencimiento: "2027-03-01" };
    rechazo(
      () => validarPeriodo(pisando, [enero, marzo], { ignorarId: "enero" }),
      409,
      "MEMBERSHIP_OVERLAP"
    );
  });
});

describe("calcularInicioDeRenovacion", () => {
  it("sin mensualidades: empieza hoy", () => {
    assert.deepEqual(calcularInicioDeRenovacion([], AHORA), {
      fechaInicio: HOY,
      situacionPrevia: SITUACIONES_PREVIAS.SIN_MENSUALIDADES,
    });
  });

  it("si la última sigue vigente: empieza el día siguiente a su vencimiento", () => {
    const { fechaInicio, situacionPrevia } = calcularInicioDeRenovacion(
      historial(m("2027-01-01", "2027-02-14")), // quedan 30 días
      AHORA
    );
    assert.equal(fechaInicio, "2027-02-15");
    assert.equal(situacionPrevia, "vigente");
  });

  it("si la última ya venció: empieza hoy, la fecha de renovación", () => {
    const { fechaInicio, situacionPrevia } = calcularInicioDeRenovacion(
      historial(m("2026-12-01", "2027-01-10")),
      AHORA
    );
    assert.equal(fechaInicio, HOY);
    assert.equal(situacionPrevia, "vencida");
  });

  it("el día del vencimiento todavía cuenta como vigente: la nueva empieza mañana", () => {
    const { fechaInicio, situacionPrevia } = calcularInicioDeRenovacion(
      historial(m("2026-12-16", HOY)),
      AHORA
    );
    assert.equal(fechaInicio, "2027-01-16");
    assert.equal(situacionPrevia, "por_vencer");
  });

  it("cambia en la medianoche de Bogotá: a las 11:59 p. m. del 31 empieza el 1; un minuto después, hoy", () => {
    const enero = historial(m("2027-01-01", "2027-01-31"));

    assert.equal(
      calcularInicioDeRenovacion(enero, new Date("2027-02-01T04:59:59.999Z"))
        .fechaInicio,
      "2027-02-01"
    );
    assert.equal(
      calcularInicioDeRenovacion(enero, new Date("2027-02-01T05:00:00.000Z"))
        .fechaInicio,
      "2027-02-01"
    );
    // Misma fecha por dos caminos distintos: antes porque «sigue vigente» (31 + 1), después porque «venció» (hoy = 1).
    assert.equal(
      calcularInicioDeRenovacion(enero, new Date("2027-02-03T15:00:00.000Z"))
        .fechaInicio,
      "2027-02-03"
    );
  });

  it("con renovaciones anticipadas ya registradas, empieza después de la última", () => {
    const h = historial(
      m("2027-01-01", "2027-01-31"),
      m("2027-02-01", "2027-02-28"),
      m("2027-03-01", "2027-03-31")
    );
    assert.equal(calcularInicioDeRenovacion(h, AHORA).fechaInicio, "2027-04-01");
  });
});

describe("planificarRenovacion: los cinco casos del cliente", () => {
  it("cliente sin mensualidades: la primera empieza hoy", () => {
    const plan = renovar([], { fechaVencimiento: "2027-02-13", valor: 80000 });

    assert.deepEqual(plan.datos, {
      clienteId: CLIENTE._id,
      fechaInicio: HOY,
      fechaVencimiento: "2027-02-13",
      valor: 80000,
      valorRenovacion: 80000,
    });
    assert.equal(plan.situacionPrevia, "sin_mensualidades");
    assert.equal(plan.inicioCalculado, true);
  });

  it("cliente con mensualidad vigente: la nueva empieza después de su vencimiento", () => {
    const anterior = m("2027-01-01", "2027-02-14"); // 30 días restantes
    const plan = renovar(historial(anterior), {
      fechaVencimiento: "2027-03-16",
      valor: 80000,
    });

    assert.equal(plan.datos.fechaInicio, "2027-02-15");
    assert.equal(plan.situacionPrevia, "vigente");
    assert.equal(periodosSeSuperponen(plan.datos, anterior), false);
  });

  it("cliente próximo a vencer: ídem", () => {
    const anterior = m("2026-12-19", "2027-01-18"); // 3 días restantes
    const plan = renovar(historial(anterior), {
      fechaVencimiento: "2027-02-17",
      valor: 80000,
    });

    assert.equal(plan.datos.fechaInicio, "2027-01-19");
    assert.equal(plan.situacionPrevia, "por_vencer");
  });

  it("cliente con mensualidad vencida: la nueva empieza hoy, no el día después del vencimiento anterior", () => {
    const plan = renovar(historial(m("2026-12-01", "2027-01-10")), {
      fechaVencimiento: "2027-02-13",
      valor: 80000,
    });

    assert.equal(plan.datos.fechaInicio, HOY);
    assert.equal(plan.situacionPrevia, "vencida");
  });

  it("cliente con varias mensualidades históricas: parte de la última", () => {
    const h = historial(
      m("2026-10-01", "2026-10-31"),
      m("2026-11-01", "2026-11-30"),
      m("2026-12-01", "2026-12-31")
    );
    const plan = renovar(h, { fechaVencimiento: "2027-02-13", valor: 80000 });

    assert.equal(plan.datos.fechaInicio, HOY); // la última venció el 31 de diciembre
    assert.equal(plan.situacionPrevia, "vencida");
    assert.equal(h.length, 3);
  });
});

describe("planificarRenovacion: historial, importes y duraciones", () => {
  it("reproduce el ejemplo del enunciado: tres mensualidades consecutivas, todas conservadas", () => {
    const guardadas = [];
    const guardar = (plan) =>
      guardadas.push({ _id: `g${guardadas.length + 1}`, ...plan.datos });
    const copia = () => JSON.parse(JSON.stringify(guardadas));

    // 1) Alta el 1 de enero.
    guardar(
      renovar(
        Object.freeze([...guardadas]),
        { fechaVencimiento: "2027-01-31", valor: 80000 },
        new Date("2027-01-01T15:00:00Z")
      )
    );

    // 2) Renueva el 30 de enero, con un día por vencer.
    const despuesDeLaPrimera = copia();
    const segunda = renovar(
      Object.freeze([...guardadas]),
      { fechaVencimiento: "2027-02-28", valor: 80000 },
      new Date("2027-01-30T15:00:00Z")
    );
    assert.equal(segunda.situacionPrevia, "por_vencer");
    guardar(segunda);
    assert.deepEqual(
      copia().slice(0, 1),
      despuesDeLaPrimera,
      "la primera no cambió"
    );

    // 3) Renueva el 27 de febrero con la tarifa nueva.
    const antesDeLaTercera = copia();
    const tercera = renovar(
      Object.freeze([...guardadas]),
      { fechaVencimiento: "2027-03-31", valor: 90000 },
      new Date("2027-02-27T15:00:00Z")
    );
    guardar(tercera);
    assert.deepEqual(
      copia().slice(0, 2),
      antesDeLaTercera,
      "las anteriores no cambiaron"
    );

    assert.deepEqual(
      guardadas.map(
        ({ fechaInicio, fechaVencimiento, valor, valorRenovacion }) => ({
          fechaInicio,
          fechaVencimiento,
          valor,
          valorRenovacion,
        })
      ),
      [
        {
          fechaInicio: "2027-01-01",
          fechaVencimiento: "2027-01-31",
          valor: 80000,
          valorRenovacion: 80000,
        },
        {
          fechaInicio: "2027-02-01",
          fechaVencimiento: "2027-02-28",
          valor: 80000,
          valorRenovacion: 80000,
        },
        {
          fechaInicio: "2027-03-01",
          fechaVencimiento: "2027-03-31",
          valor: 90000,
          valorRenovacion: 90000,
        },
      ]
    );
  });

  it("no modifica el historial recibido ni lo reutiliza en la salida", () => {
    const anterior = m("2027-01-01", "2027-02-14");
    const h = historial(anterior);
    const plan = renovar(h, { fechaVencimiento: "2027-03-16", valor: 90000 });

    assert.equal(h.length, 1);
    assert.equal(h[0], anterior);
    assert.equal(anterior.valor, 80000); // congelada: un cambio de tarifa no reescribe la historia
    assert.notEqual(plan.datos, anterior);
  });

  it("el valor de renovación, si no se indica, es el valor cobrado; si se indica, se respeta", () => {
    assert.equal(
      renovar([], { fechaVencimiento: "2027-02-13", valor: 80000 }).datos
        .valorRenovacion,
      80000
    );
    assert.equal(
      renovar([], {
        fechaVencimiento: "2027-02-13",
        valor: 80000,
        valorRenovacion: 95000,
      }).datos.valorRenovacion,
      95000
    );
    // Ya no hay mensualidades gratuitas (etapa 5): el valor 0 no se acepta.
    assert.throws(() => renovar([], { fechaVencimiento: "2027-02-13", valor: 0 }), {
      code: "VALIDATION_ERROR",
    });
  });

  it("no supone una duración fija: acepta 1 día, 1 semana, 30 días, 90 días y un año", () => {
    for (const dias of [1, 7, 30, 90, 365]) {
      const vencimiento = sumarDias(HOY, dias - 1);
      const plan = renovar([], { fechaVencimiento: vencimiento, valor: 10000 });
      assert.equal(plan.datos.fechaInicio, HOY);
      assert.equal(plan.datos.fechaVencimiento, vencimiento);
    }
  });

  it("sin clienteId en `datos` si no se conoce el cliente", () => {
    const plan = planificarRenovacion({
      fechaVencimiento: "2027-02-13",
      valor: 80000,
      ahora: AHORA,
    });
    assert.ok(!("clienteId" in plan.datos));
  });
});

describe("planificarRenovacion: fecha de inicio indicada", () => {
  it("se respeta si no se superpone (p. ej., una renovación registrada con retraso)", () => {
    const h = historial(m("2026-12-01", "2027-01-10")); // venció hace 5 días
    const plan = renovar(h, {
      fechaInicio: "2027-01-12",
      fechaVencimiento: "2027-02-10",
      valor: 80000,
    });

    assert.equal(plan.datos.fechaInicio, "2027-01-12");
    assert.equal(plan.inicioCalculado, false);
  });

  it("puede dejar un hueco: empezar más adelante de lo que correspondería", () => {
    const h = historial(m("2027-01-01", "2027-01-31"));
    const plan = renovar(h, {
      fechaInicio: "2027-02-10",
      fechaVencimiento: "2027-03-09",
      valor: 80000,
    });
    assert.equal(plan.datos.fechaInicio, "2027-02-10");
  });

  it("rechaza (409) un inicio que cae dentro de la mensualidad vigente", () => {
    const h = historial(m("2027-01-01", "2027-02-14"));
    const detalles = rechazo(
      () =>
        renovar(h, {
          fechaInicio: "2027-02-01",
          fechaVencimiento: "2027-03-02",
          valor: 80000,
        }),
      409,
      "MEMBERSHIP_OVERLAP"
    );
    assert.match(detalles[0].mensaje, /2027-01-01 al 2027-02-14/);
  });

  it("rechaza (409) un inicio igual al día del vencimiento anterior: ese día ya está pagado", () => {
    const h = historial(m("2027-01-01", "2027-02-14"));
    rechazo(
      () =>
        renovar(h, {
          fechaInicio: "2027-02-14",
          fechaVencimiento: "2027-03-15",
          valor: 80000,
        }),
      409,
      "MEMBERSHIP_OVERLAP"
    );
    assert.doesNotThrow(() =>
      renovar(h, {
        fechaInicio: "2027-02-15",
        fechaVencimiento: "2027-03-15",
        valor: 80000,
      })
    );
  });

  it("rechaza (409) un período que envuelve a uno ya registrado", () => {
    const h = historial(m("2027-02-01", "2027-02-28"));
    rechazo(
      () =>
        renovar(h, {
          fechaInicio: "2027-01-15",
          fechaVencimiento: "2027-03-15",
          valor: 80000,
        }),
      409,
      "MEMBERSHIP_OVERLAP"
    );
  });

  it("rechaza (409) una mensualidad idéntica a otra: un reintento no duplica", () => {
    const h = historial(m("2027-01-15", "2027-02-13"));
    rechazo(
      () =>
        renovar(h, {
          fechaInicio: "2027-01-15",
          fechaVencimiento: "2027-02-13",
          valor: 80000,
        }),
      409,
      "MEMBERSHIP_OVERLAP"
    );
  });

  it("rechaza (422) un vencimiento anterior al inicio, indicado o calculado", () => {
    rechazo(
      () =>
        renovar([], {
          fechaInicio: "2027-02-10",
          fechaVencimiento: "2027-02-09",
          valor: 80000,
        }),
      422,
      "VALIDATION_ERROR"
    );

    // Inicio calculado = 15 de febrero (la anterior vence el 14); un vencimiento del 10 es incoherente.
    const detalles = rechazo(
      () =>
        renovar(historial(m("2027-01-01", "2027-02-14")), {
          fechaVencimiento: "2027-02-10",
          valor: 80000,
        }),
      422,
      "VALIDATION_ERROR"
    );
    assert.match(detalles[0].mensaje, /2027-02-15/);
  });

  it("una mensualidad de un solo día (inicio = vencimiento) es válida", () => {
    const plan = renovar([], {
      fechaInicio: HOY,
      fechaVencimiento: HOY,
      valor: 5000,
    });
    assert.equal(plan.datos.fechaInicio, plan.datos.fechaVencimiento);
  });
});

describe("planificarRenovacion: validaciones", () => {
  it("exige fecha de vencimiento y valor, y los informa a la vez", () => {
    const detalles = rechazo(() => renovar([], {}), 422, "VALIDATION_ERROR");
    assert.deepEqual(detalles.map((d) => d.campo).sort(), [
      "fechaVencimiento",
      "valor",
    ]);
  });

  it("rechaza importes negativos, decimales, en texto o por encima del tope", () => {
    for (const valor of [-1, 80000.5, "80000", NaN, 100_000_001]) {
      rechazo(
        () => renovar([], { fechaVencimiento: "2027-02-13", valor }),
        422,
        "VALIDATION_ERROR"
      );
    }
  });

  it("rechaza fechas con formato incorrecto, horas o días inexistentes", () => {
    for (const fechaVencimiento of [
      "13/02/2027",
      "2027-02-30",
      "2027-02-13T00:00:00Z",
      new Date("2027-02-13"),
    ]) {
      rechazo(
        () => renovar([], { fechaVencimiento, valor: 80000 }),
        422,
        "VALIDATION_ERROR"
      );
    }
  });

  it("rechaza propiedades que no corresponden: el cliente va aparte y el estado no se guarda", () => {
    const detalles = rechazo(
      () =>
        renovar([], {
          fechaVencimiento: "2027-02-13",
          valor: 80000,
          clienteId: "65f1a2b3c4d5e6f7a8b9c0d1",
          estado: "vigente",
        }),
      422,
      "VALIDATION_ERROR"
    );
    assert.deepEqual(detalles.map((d) => d.campo).sort(), ["clienteId", "estado"]);
  });

  it("un cliente inactivo no puede renovar: primero se reactiva", () => {
    rechazo(
      () =>
        planificarRenovacion({
          cliente: { _id: "x", activo: false },
          fechaVencimiento: "2027-02-13",
          valor: 80000,
          ahora: AHORA,
        }),
      409,
      "CLIENT_INACTIVE"
    );
  });
});

/* Generador pseudoaleatorio con semilla fija (mulberry32): la prueba es
   aleatoria pero reproducible; si falla, falla siempre igual. */
function generador(semilla) {
  return () => {
    semilla = (semilla + 0x6d2b79f5) | 0;
    let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("ausencia de períodos superpuestos (prueba aleatoria con semilla fija)", () => {
  it("tras 600 renovaciones aleatorias, ninguna mensualidad comparte un solo día con otra", () => {
    const azar = generador(20270101);
    const entero = (minimo, maximo) =>
      minimo + Math.floor(azar() * (maximo - minimo + 1));

    const guardadas = [];
    let ahora = new Date("2027-01-01T15:00:00.000Z");
    let aceptadas = 0;
    let solapes = 0;
    let incoherentes = 0;

    for (let i = 0; i < 600; i++) {
      // Avanza entre 0 y 40 días y a cualquier hora del día.
      ahora = new Date(
        ahora.getTime() + entero(0, 40) * 86_400_000 + entero(0, 20) * 3_600_000
      );
      const hoy = hoyEnBogota(ahora);

      // Casi siempre el inicio se calcula; a veces se fuerza uno cualquiera, que a menudo chocará.
      const forzado = azar() < 0.3;
      const entrada = forzado
        ? {
            fechaInicio: sumarDias(hoy, entero(-60, 60)),
            valor: entero(0, 400) * 1000,
          }
        : { valor: entero(0, 400) * 1000 };
      entrada.fechaVencimiento = sumarDias(
        entrada.fechaInicio ?? hoy,
        entero(-3, 150)
      );

      const congelado = Object.freeze(
        guardadas.map((g) => Object.freeze({ ...g }))
      );
      try {
        const plan = planificarRenovacion({
          cliente: CLIENTE,
          membresias: congelado,
          ahora,
          ...entrada,
        });
        guardadas.push({ _id: `a${i}`, ...plan.datos });
        aceptadas += 1;
      } catch (err) {
        assert.ok(err instanceof AppError, `error inesperado: ${err.stack}`);
        if (err.code === "MEMBERSHIP_OVERLAP") solapes += 1;
        else if (err.code === "VALIDATION_ERROR") incoherentes += 1;
        else assert.fail(`código inesperado: ${err.code}`);
      }
    }

    // La prueba debe haber recorrido los dos caminos, o no prueba nada.
    assert.ok(aceptadas > 150, `solo ${aceptadas} aceptadas`);
    assert.ok(solapes > 10, `solo ${solapes} solapes detectados`);
    assert.ok(incoherentes > 5, `solo ${incoherentes} incoherentes`);

    // Oráculo independiente: cada día del calendario pertenece, como máximo, a UNA mensualidad.
    const ocupados = new Map();
    for (const g of guardadas) {
      assert.ok(
        g.fechaInicio <= g.fechaVencimiento,
        `${g.fechaInicio} > ${g.fechaVencimiento}`
      );
      for (
        let dia = numeroDeDia(g.fechaInicio);
        dia <= numeroDeDia(g.fechaVencimiento);
        dia++
      ) {
        assert.ok(
          !ocupados.has(dia),
          `el día ${dia} está en dos mensualidades (${ocupados.get(dia)} y ${g._id})`
        );
        ocupados.set(dia, g._id);
      }
    }
  });
});
