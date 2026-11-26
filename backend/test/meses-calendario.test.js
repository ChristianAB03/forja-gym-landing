import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MODALIDADES,
  duracionDeModalidad,
  esModalidadValida,
  listarTarifas,
  obtenerTarifa,
} from "../src/config/tarifas.js";
import {
  calcularVencimiento,
  diasEntre,
  esFechaCalendario,
  numeroDeDia,
  sumarDias,
  sumarMeses,
} from "../src/utils/dateUtils.js";
import {
  clasificarDiasRestantes,
  rangoDeVencimientoParaEstado,
} from "../src/utils/membershipStatus.js";

/* ---------------------------------------------------------------------- */
/* Referencia independiente: NO usa Date. Calendario escrito a mano.        */
/* ---------------------------------------------------------------------- */

const esBisiesto = (anio) =>
  (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;
const DIAS_DEL_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const diasDelMes = (anio, mes) =>
  mes === 2 && esBisiesto(anio) ? 29 : DIAS_DEL_MES[mes - 1];
const dos = (n) => String(n).padStart(2, "0");

/** Especificación: mismo día en el mes de llegada; si no existe, el último día de ese mes. */
function referenciaSumarMeses(fecha, meses) {
  let [anio, mes, dia] = fecha.split("-").map(Number);
  const indice = anio * 12 + (mes - 1) + meses;
  anio = Math.floor(indice / 12);
  mes = (indice % 12) + 1;
  dia = Math.min(dia, diasDelMes(anio, mes));
  return `${anio}-${dos(mes)}-${dos(dia)}`;
}

/** Todas las fechas de un rango, una por día. */
function* fechasDesde(inicio, cantidad) {
  for (let i = 0; i < cantidad; i++) yield sumarDias(inicio, i);
}

describe("tarifas: las tres modalidades y nada más", () => {
  it("son exactamente mensual, semestral y anual, en ese orden", () => {
    assert.deepEqual([...MODALIDADES], ["mensual", "semestral", "anual"]);
    assert.ok(Object.isFrozen(MODALIDADES));
  });

  it("los precios y las duraciones son los acordados: $70.000, $350.000 y $700.000", () => {
    assert.deepEqual(listarTarifas(), [
      { modalidad: "mensual", nombre: "Mensual", duracionMeses: 1, valor: 70_000 },
      {
        modalidad: "semestral",
        nombre: "Semestral",
        duracionMeses: 6,
        valor: 350_000,
      },
      { modalidad: "anual", nombre: "Anual", duracionMeses: 12, valor: 700_000 },
    ]);
  });

  it("el semestral cuesta 350.000 y NO 420.000 (corrección de tarifa)", () => {
    assert.equal(obtenerTarifa("semestral").valor, 350_000);
    for (const tarifa of listarTarifas()) assert.notEqual(tarifa.valor, 420_000);
  });

  it("todo valor es un número entero de pesos mayor que cero: no hay planes gratuitos", () => {
    for (const { valor } of listarTarifas()) {
      assert.ok(Number.isSafeInteger(valor) && valor >= 1, String(valor));
    }
  });

  it("solo acepta los nombres exactos del catálogo (nada heredado del prototipo)", () => {
    for (const mala of [
      "Mensual",
      "ANUAL",
      " anual",
      "trimestral",
      "",
      "__proto__",
      "constructor",
      "toString",
      "hasOwnProperty",
      null,
      undefined,
      1,
      ["anual"],
      { toString: () => "anual" },
    ]) {
      assert.equal(esModalidadValida(mala), false, String(mala));
      assert.throws(() => obtenerTarifa(mala), TypeError, String(mala));
    }
    for (const buena of MODALIDADES) assert.equal(esModalidadValida(buena), true);
  });

  it("la duración sale del catálogo", () => {
    assert.equal(duracionDeModalidad("mensual"), 1);
    assert.equal(duracionDeModalidad("semestral"), 6);
    assert.equal(duracionDeModalidad("anual"), 12);
  });

  it("el catálogo no se puede alterar desde fuera: obtenerTarifa devuelve una copia", () => {
    const tarifa = obtenerTarifa("mensual");
    tarifa.valor = 1;
    assert.equal(obtenerTarifa("mensual").valor, 70_000);
    assert.throws(() => {
      "use strict";
      MODALIDADES.push("gratis");
    }, TypeError);
  });
});

describe("sumarMeses", () => {
  it("fin de mes: el 31 de enero más un mes es el 28 de febrero, no el 3 de marzo", () => {
    assert.equal(sumarMeses("2027-01-31", 1), "2027-02-28");
    assert.equal(sumarMeses("2027-01-30", 1), "2027-02-28");
    assert.equal(sumarMeses("2027-01-29", 1), "2027-02-28");
  });

  it("en año bisiesto llega al 29 de febrero", () => {
    assert.equal(sumarMeses("2028-01-31", 1), "2028-02-29");
    assert.equal(sumarMeses("2028-01-29", 1), "2028-02-29");
    assert.equal(sumarMeses("2028-02-29", 12), "2029-02-28");
    assert.equal(sumarMeses("2028-02-29", 48), "2032-02-29");
  });

  it("cada suma parte de la fecha ORIGINAL: no arrastra el recorte de un mes corto", () => {
    // 31 de enero + 2 meses es el 31 de marzo (y no el 28, que saldría de encadenar).
    assert.equal(sumarMeses("2027-01-31", 2), "2027-03-31");
    assert.equal(sumarMeses("2027-08-31", 6), "2028-02-29");
    assert.equal(sumarMeses("2027-08-31", 7), "2028-03-31");
  });

  it("cruza el fin de año y suma varios años", () => {
    assert.equal(sumarMeses("2027-12-15", 1), "2028-01-15");
    assert.equal(sumarMeses("2027-11-30", 3), "2028-02-29");
    assert.equal(sumarMeses("2027-01-01", 12), "2028-01-01");
    assert.equal(sumarMeses("2027-01-01", 24), "2029-01-01");
  });

  it("cero no cambia nada y los meses negativos restan", () => {
    assert.equal(sumarMeses("2027-05-17", 0), "2027-05-17");
    assert.equal(sumarMeses("2027-03-31", -1), "2027-02-28");
    assert.equal(sumarMeses("2027-01-15", -1), "2026-12-15");
    assert.equal(sumarMeses("2028-03-31", -1), "2028-02-29");
  });

  it("rechaza meses que no son un entero", () => {
    for (const meses of [1.5, NaN, Infinity, "1", null, undefined, [1]]) {
      assert.throws(
        () => sumarMeses("2027-01-01", meses),
        TypeError,
        String(meses)
      );
    }
  });

  it("rechaza fechas que no existen, sin desbordarlas", () => {
    for (const fecha of [
      "2027-02-30",
      "2027-13-01",
      "2027-1-1",
      "",
      null,
      new Date(),
    ]) {
      assert.throws(() => sumarMeses(fecha, 1), TypeError, String(fecha));
    }
  });

  it("un resultado fuera de los años 2000-2100 se rechaza en vez de guardarse", () => {
    assert.throws(() => sumarMeses("2100-12-31", 1), TypeError);
    assert.throws(() => sumarMeses("2000-01-15", -1), TypeError);
    assert.equal(sumarMeses("2100-11-30", 1), "2100-12-30");
  });

  it("coincide con la especificación escrita a mano para TODOS los días de 2026 a 2029 y de 1 a 24 meses", () => {
    let comprobadas = 0;
    for (const fecha of fechasDesde("2026-01-01", 365 * 4 + 1)) {
      for (let meses = 1; meses <= 24; meses++) {
        assert.equal(
          sumarMeses(fecha, meses),
          referenciaSumarMeses(fecha, meses),
          `${fecha} + ${meses}`
        );
        comprobadas++;
      }
    }
    assert.ok(comprobadas > 35_000);
  });

  it("nunca desborda: el día del resultado nunca es menor que el recorte y el mes es el esperado", () => {
    for (const fecha of fechasDesde("2027-01-01", 366)) {
      for (const meses of [1, 6, 12]) {
        const resultado = sumarMeses(fecha, meses);
        assert.ok(esFechaCalendario(resultado), resultado);

        const [a, m] = fecha.split("-").map(Number);
        const indice = a * 12 + (m - 1) + meses;
        const [ra, rm] = resultado.split("-").map(Number);
        assert.equal(
          ra * 12 + (rm - 1),
          indice,
          `${fecha} + ${meses} cae en otro mes`
        );
      }
    }
  });
});

describe("calcularVencimiento (vence el día anterior al «aniversario» y es INCLUSIVO)", () => {
  it("ejemplos del negocio: del 1 al 31 de enero, del 1 al 28 de febrero…", () => {
    assert.equal(calcularVencimiento("2027-01-01", 1), "2027-01-31");
    assert.equal(calcularVencimiento("2027-02-01", 1), "2027-02-28");
    assert.equal(calcularVencimiento("2028-02-01", 1), "2028-02-29");
    assert.equal(calcularVencimiento("2027-03-01", 1), "2027-03-31");
    assert.equal(calcularVencimiento("2027-04-01", 1), "2027-04-30");
  });

  it("un día intermedio vence el día anterior del mes siguiente", () => {
    assert.equal(calcularVencimiento("2027-01-15", 1), "2027-02-14");
    assert.equal(calcularVencimiento("2027-12-15", 1), "2028-01-14");
    assert.equal(calcularVencimiento("2027-01-15", 6), "2027-07-14");
    assert.equal(calcularVencimiento("2027-01-15", 12), "2028-01-14");
  });

  it("semestral y anual desde el día 1", () => {
    assert.equal(calcularVencimiento("2027-01-01", 6), "2027-06-30");
    assert.equal(calcularVencimiento("2027-07-01", 6), "2027-12-31");
    assert.equal(calcularVencimiento("2027-01-01", 12), "2027-12-31");
    assert.equal(calcularVencimiento("2028-01-01", 12), "2028-12-31"); // bisiesto
  });

  it("empezar el 31 de enero un mensual llega al 28 de febrero (un mes válido, sin pasar a marzo)", () => {
    assert.equal(calcularVencimiento("2027-01-31", 1), "2027-02-28");
    assert.equal(calcularVencimiento("2028-01-31", 1), "2028-02-29");
    assert.equal(calcularVencimiento("2027-01-30", 1), "2027-02-28");
    assert.equal(calcularVencimiento("2027-03-31", 1), "2027-04-30");
  });

  it("empezar el 31 de agosto un semestral llega al último día de febrero", () => {
    assert.equal(calcularVencimiento("2027-08-31", 6), "2028-02-29");
    assert.equal(calcularVencimiento("2026-08-31", 6), "2027-02-28");
  });

  it("rechaza duraciones que no son un entero de al menos 1 mes", () => {
    for (const meses of [0, -1, 1.5, NaN, "1", null, undefined]) {
      assert.throws(
        () => calcularVencimiento("2027-01-01", meses),
        TypeError,
        String(meses)
      );
    }
  });

  it("jamás cuenta 30, 180 ni 365 días: el vencimiento depende del calendario", () => {
    // Enero tiene 31 días y febrero 28: «30 días» daría un resultado distinto.
    assert.notEqual(
      calcularVencimiento("2027-01-01", 1),
      sumarDias("2027-01-01", 29)
    );
    assert.notEqual(
      calcularVencimiento("2027-01-01", 6),
      sumarDias("2027-01-01", 179)
    );
    // En año bisiesto el anual dura 366 días, no 365.
    assert.equal(
      diasEntre("2028-01-01", calcularVencimiento("2028-01-01", 12)),
      365
    );
    assert.equal(
      diasEntre("2027-01-01", calcularVencimiento("2027-01-01", 12)),
      364
    );
  });

  it("la duración en días de cada mensualidad se mantiene dentro de lo razonable", () => {
    const limites = { 1: [28, 31], 6: [181, 184], 12: [365, 366] };
    for (const fecha of fechasDesde("2027-01-01", 366)) {
      for (const [meses, [minimo, maximo]] of Object.entries(limites)) {
        const dias =
          diasEntre(fecha, calcularVencimiento(fecha, Number(meses))) + 1; // inclusivo
        assert.ok(
          dias >= minimo && dias <= maximo,
          `${fecha} +${meses}m dura ${dias} días`
        );
      }
    }
  });

  it("la fecha de vencimiento nunca es anterior al inicio y siempre es una fecha real", () => {
    for (const fecha of fechasDesde("2027-01-01", 730)) {
      for (const meses of [1, 6, 12]) {
        const vencimiento = calcularVencimiento(fecha, meses);
        assert.ok(esFechaCalendario(vencimiento), vencimiento);
        assert.ok(vencimiento >= fecha, `${fecha} -> ${vencimiento}`);
      }
    }
  });
});

describe("renovaciones encadenadas: sin huecos, sin superposiciones y sin que el día de corte se desplace", () => {
  /** Encadena `veces` mensualidades, cada una el día siguiente al vencimiento de la anterior. */
  function encadenar(inicio, duraciones) {
    const periodos = [];
    let siguiente = inicio;
    for (const meses of duraciones) {
      const vencimiento = calcularVencimiento(siguiente, meses);
      periodos.push({
        fechaInicio: siguiente,
        fechaVencimiento: vencimiento,
        meses,
      });
      siguiente = sumarDias(vencimiento, 1);
    }
    return periodos;
  }

  it("para cualquier día de inicio y cualquier mezcla de planes, cada período empieza justo el día después del anterior", () => {
    const mezclas = [
      [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      [6, 6, 6, 6],
      [12, 12, 12],
      [1, 6, 12, 1, 6, 12],
      [12, 1, 1, 6, 1],
    ];
    for (const inicio of fechasDesde("2027-01-01", 366)) {
      for (const mezcla of mezclas) {
        const periodos = encadenar(inicio, mezcla);
        for (let i = 1; i < periodos.length; i++) {
          assert.equal(
            diasEntre(periodos[i - 1].fechaVencimiento, periodos[i].fechaInicio),
            1,
            `${inicio} ${mezcla.join(",")} #${i}`
          );
          assert.ok(
            periodos[i].fechaInicio > periodos[i - 1].fechaVencimiento,
            "superposición"
          );
        }
      }
    }
  });

  it("los inicios del día 1 al 28 conservan su día de corte indefinidamente (12 mensuales seguidos = 1 anual)", () => {
    for (let dia = 1; dia <= 28; dia++) {
      const inicio = `2027-03-${dos(dia)}`;
      const doceMensuales = encadenar(inicio, Array(12).fill(1));
      const unAnual = encadenar(inicio, [12]);

      // Doce meses calendario seguidos terminan exactamente donde termina un año.
      assert.equal(
        doceMensuales.at(-1).fechaVencimiento,
        unAnual[0].fechaVencimiento,
        `día ${dia}`
      );
      for (const periodo of doceMensuales) {
        assert.equal(Number(periodo.fechaInicio.slice(8)), dia, `día ${dia}`);
      }
    }
  });

  it("un inicio en día 29, 30 o 31 se recorta una vez en el mes corto y desde ahí empieza el día 1 (documentado)", () => {
    const periodos = encadenar("2027-01-31", [1, 1, 1]);
    assert.deepEqual(
      periodos.map((p) => [p.fechaInicio, p.fechaVencimiento]),
      [
        ["2027-01-31", "2027-02-28"], // el 31 no existe en febrero: llega al 28
        ["2027-03-01", "2027-03-31"], // y desde ahí vuelve al calendario normal
        ["2027-04-01", "2027-04-30"],
      ]
    );
  });

  it("la suma de los días de los períodos encadenados es exactamente la distancia entre el primer inicio y el último vencimiento", () => {
    for (const inicio of fechasDesde("2027-01-01", 120)) {
      const periodos = encadenar(inicio, [1, 6, 12, 1]);
      const dias = periodos.reduce(
        (total, p) => total + diasEntre(p.fechaInicio, p.fechaVencimiento) + 1,
        0
      );
      assert.equal(
        dias,
        diasEntre(inicio, periodos.at(-1).fechaVencimiento) + 1,
        inicio
      );
    }
  });
});

describe("rangoDeVencimientoParaEstado coincide con la clasificación por días restantes", () => {
  /** Un instante a media mañana en Bogotá del día indicado (UTC-5, sin horario de verano). */
  const ahoraDe = (fecha, hora = "15:00:00") => new Date(`${fecha}T${hora}Z`);

  it("para cada día alrededor de los límites, el rango y las reglas de la etapa 3 dan el mismo estado", () => {
    const hoy = "2027-02-10";
    const ahora = ahoraDe(hoy);
    const rangos = {
      vencida: rangoDeVencimientoParaEstado("vencida", ahora),
      por_vencer: rangoDeVencimientoParaEstado("por_vencer", ahora),
      vigente: rangoDeVencimientoParaEstado("vigente", ahora),
    };
    const dentro = (fecha, { desde, hasta }) =>
      (desde === undefined || fecha >= desde) &&
      (hasta === undefined || fecha <= hasta);

    for (let delta = -40; delta <= 60; delta++) {
      const vencimiento = sumarDias(hoy, delta);
      const esperado = clasificarDiasRestantes(delta);
      const estados = Object.keys(rangos).filter((e) =>
        dentro(vencimiento, rangos[e])
      );

      assert.deepEqual(
        estados,
        [esperado],
        `vence en ${delta} días (${vencimiento})`
      );
    }
  });

  it("los rangos particionan el tiempo: cada fecha cae en uno y solo uno", () => {
    const ahora = ahoraDe("2027-12-28");
    const rangos = ["vencida", "por_vencer", "vigente"].map((e) =>
      rangoDeVencimientoParaEstado(e, ahora)
    );
    assert.deepEqual(rangos, [
      { hasta: "2027-12-27" },
      { desde: "2027-12-28", hasta: "2028-01-02" },
      { desde: "2028-01-03" },
    ]);
  });

  it("usa el día de Bogotá, no el de UTC: a las 21:00 en Bogotá ya es de noche en UTC pero sigue siendo el mismo día", () => {
    // 2027-02-11T02:00Z son las 21:00 del 10 de febrero en Bogotá.
    const rango = rangoDeVencimientoParaEstado(
      "por_vencer",
      new Date("2027-02-11T02:00:00Z")
    );
    assert.deepEqual(rango, { desde: "2027-02-10", hasta: "2027-02-15" });
  });

  it("rechaza un estado que no existe", () => {
    for (const estado of ["activa", "VIGENTE", "", undefined, null]) {
      assert.throws(() => rangoDeVencimientoParaEstado(estado), TypeError);
    }
  });

  it("los días restantes usan el mismo calendario que las fechas", () => {
    assert.equal(numeroDeDia("2027-01-02") - numeroDeDia("2027-01-01"), 1);
  });
});
