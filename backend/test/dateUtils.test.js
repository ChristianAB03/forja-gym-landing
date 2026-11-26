import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { describe, it } from "node:test";
import {
  diasEntre,
  esFechaCalendario,
  exigirFechaCalendario,
  fechaDesdeNumeroDeDia,
  hoyEnBogota,
  numeroDeDia,
  sumarDias,
} from "../src/utils/dateUtils.js";

describe("esFechaCalendario", () => {
  it("acepta días reales, incluido el 29 de febrero de un año bisiesto", () => {
    for (const fecha of ["2027-01-31", "2028-02-29", "2000-01-01", "2100-12-31"]) {
      assert.equal(esFechaCalendario(fecha), true, fecha);
    }
  });

  it("rechaza días que no existen (Date los desbordaría al mes siguiente)", () => {
    const inexistentes = [
      "2027-02-29", // 2027 no es bisiesto
      "2100-02-29", // 2100 tampoco: los años de siglo solo si dividen entre 400
      "2027-02-30",
      "2027-04-31",
      "2027-13-01",
      "2027-00-10",
      "2027-01-00",
      "2027-01-32",
    ];
    for (const fecha of inexistentes)
      assert.equal(esFechaCalendario(fecha), false, fecha);
  });

  it("rechaza todo lo que no sea exactamente AAAA-MM-DD", () => {
    const mal = [
      "2027-1-5",
      "2027/01/05",
      "05-01-2027",
      "05/01/2027",
      " 2027-01-05",
      "2027-01-05 ",
      "2027-01-05T00:00:00Z",
      "2027-01-05T00:00:00-05:00",
      "20270105",
      "",
      "27-01-05",
    ];
    for (const fecha of mal)
      assert.equal(esFechaCalendario(fecha), false, JSON.stringify(fecha));
  });

  it("rechaza lo que no es texto, incluidos los objetos Date", () => {
    const noTexto = [
      null,
      undefined,
      20270105,
      new Date("2027-01-05"),
      ["2027-01-05"],
      {},
      true,
    ];
    for (const valor of noTexto)
      assert.equal(esFechaCalendario(valor), false, String(valor));
  });

  it("rechaza años fuera de 2000-2100 (erratas como 0227 o 2072 no pasan en silencio)", () => {
    for (const fecha of [
      "1999-12-31",
      "2101-01-01",
      "0227-05-01",
      "0000-01-01",
      "9999-12-31",
    ]) {
      assert.equal(esFechaCalendario(fecha), false, fecha);
    }
  });

  it("exigirFechaCalendario lanza TypeError sin volcar el valor completo", () => {
    assert.equal(exigirFechaCalendario("2027-01-31"), "2027-01-31");
    assert.throws(() => exigirFechaCalendario("mañana", "La entrega"), {
      name: "TypeError",
      message: /La entrega debe ser una fecha calendario/,
    });
    const larga = "x".repeat(5000);
    assert.throws(
      () => exigirFechaCalendario(larga),
      (err) => err.message.length < 200
    );
  });
});

describe("aritmética de días", () => {
  it("sumarDias cruza meses, años y años bisiestos", () => {
    const casos = [
      ["2027-01-31", 1, "2027-02-01"],
      ["2027-02-28", 1, "2027-03-01"], // 2027 no es bisiesto
      ["2028-02-28", 1, "2028-02-29"], // 2028 sí
      ["2028-02-29", 1, "2028-03-01"],
      ["2027-12-31", 1, "2028-01-01"],
      ["2027-03-01", -1, "2027-02-28"],
      ["2027-01-01", -1, "2026-12-31"],
      ["2027-01-15", 0, "2027-01-15"],
      ["2027-01-01", 30, "2027-01-31"],
      ["2027-01-01", 365, "2028-01-01"],
    ];
    for (const [fecha, dias, esperado] of casos) {
      assert.equal(sumarDias(fecha, dias), esperado, `${fecha} + ${dias}`);
    }
  });

  it("sumarDias exige un número entero de días", () => {
    for (const dias of [1.5, NaN, "1", null, undefined]) {
      assert.throws(() => sumarDias("2027-01-01", dias), TypeError, String(dias));
    }
  });

  it("diasEntre es exacto y antisimétrico", () => {
    const casos = [
      ["2027-01-01", "2027-01-31", 30],
      ["2027-01-31", "2027-01-01", -30],
      ["2027-01-31", "2027-01-31", 0],
      ["2027-12-31", "2028-01-01", 1],
      ["2027-02-28", "2027-03-01", 1],
      ["2028-02-28", "2028-03-01", 2],
      ["2027-01-01", "2028-01-01", 365],
      ["2028-01-01", "2029-01-01", 366],
    ];
    for (const [desde, hasta, esperado] of casos) {
      assert.equal(diasEntre(desde, hasta), esperado, `${desde} -> ${hasta}`);
      // `-0` y `0` no son iguales para el assert estricto: el opuesto de 0 se escribe 0.
      assert.equal(diasEntre(hasta, desde), esperado === 0 ? 0 : -esperado);
    }
  });

  it("recorre TODOS los días de 2000 a 2100 sin saltos ni repeticiones", () => {
    let anterior = numeroDeDia("2000-01-01");
    let fecha = "2000-01-01";
    let total = 1;

    while (fecha !== "2100-12-31") {
      const siguiente = sumarDias(fecha, 1);
      assert.equal(
        numeroDeDia(siguiente),
        anterior + 1,
        `${fecha} -> ${siguiente}`
      );
      assert.equal(esFechaCalendario(siguiente), true, siguiente);
      assert.equal(fechaDesdeNumeroDeDia(numeroDeDia(siguiente)), siguiente);
      anterior += 1;
      fecha = siguiente;
      total += 1;
    }
    assert.equal(total, 36890); // 101 años, con 25 bisiestos (2100 no lo es)
  });
});

/* Instantes (UTC) y el día calendario que corresponde en Bogotá (UTC-5).
   Cada fila elige un momento delicado: la medianoche de Bogotá, un milisegundo
   antes, y los cambios de mes, año y año bisiesto. */
const INSTANTES = [
  ["2027-01-31T05:00:00.000Z", "2027-01-31"], // 00:00:00 en Bogotá
  ["2027-02-01T04:59:59.999Z", "2027-01-31"], // 23:59:59.999 en Bogotá
  ["2027-02-01T05:00:00.000Z", "2027-02-01"], // medianoche: cambia el día
  ["2027-02-01T03:00:00.000Z", "2027-01-31"], // en UTC ya es 1 de febrero; en Bogotá no
  ["2027-02-01T00:00:00.000Z", "2027-01-31"], // medianoche UTC
  ["2027-01-01T04:59:59.999Z", "2026-12-31"], // cambio de año
  ["2027-01-01T05:00:00.000Z", "2027-01-01"],
  ["2028-03-01T04:59:59.999Z", "2028-02-29"], // año bisiesto
  ["2028-03-01T05:00:00.000Z", "2028-03-01"],
  ["2027-06-15T17:00:00.000Z", "2027-06-15"], // mediodía
];

describe("hoyEnBogota", () => {
  it("devuelve el día calendario de Bogotá, no el de UTC", () => {
    for (const [instante, esperado] of INSTANTES) {
      assert.equal(hoyEnBogota(new Date(instante)), esperado, instante);
    }
  });

  it("cambia de día exactamente a la medianoche de Bogotá", () => {
    assert.equal(hoyEnBogota(new Date("2027-02-01T04:59:59.999Z")), "2027-01-31");
    assert.equal(hoyEnBogota(new Date("2027-02-01T05:00:00.000Z")), "2027-02-01");
  });

  it("rechaza argumentos que no son un Date válido", () => {
    for (const valor of [
      new Date("no es una fecha"),
      "2027-01-01",
      1798675200000,
      null,
    ]) {
      assert.throws(() => hoyEnBogota(valor), TypeError, String(valor));
    }
  });

  it("usa la hora actual si no se indica ninguna", () => {
    assert.match(hoyEnBogota(), /^\d{4}-\d{2}-\d{2}$/);
  });

  it("no depende de la zona horaria del proceso (Render corre en UTC, tu equipo en Bogotá)", () => {
    const modulo = new URL("../src/utils/dateUtils.js", import.meta.url).href;
    const script = `
      import { hoyEnBogota } from ${JSON.stringify(modulo)};
      const instantes = ${JSON.stringify(INSTANTES.map(([i]) => i))};
      console.log(JSON.stringify({
        desfase: new Date().getTimezoneOffset(),
        dias: instantes.map((i) => hoyEnBogota(new Date(i))),
      }));
    `;
    const esperado = INSTANTES.map(([, dia]) => dia);
    const desfases = new Set();

    for (const zona of [
      "UTC",
      "America/Bogota",
      "Asia/Tokyo", // UTC+9
      "America/Los_Angeles", // UTC-8 / -7 con horario de verano
      "Pacific/Kiritimati", // UTC+14: el día local va adelantado casi un día
    ]) {
      const salida = execFileSync(
        process.execPath,
        ["--input-type=module", "-e", script],
        {
          env: { ...process.env, TZ: zona },
          encoding: "utf8",
        }
      );
      const { desfase, dias } = JSON.parse(salida);
      desfases.add(desfase);
      assert.deepEqual(dias, esperado, `TZ=${zona}`);
    }

    // Comprobación de la propia prueba: si TZ no hubiera cambiado nada, no estaríamos probando lo que creemos.
    assert.ok(desfases.size >= 4, `TZ no surtió efecto: desfases ${[...desfases]}`);
  });
});
