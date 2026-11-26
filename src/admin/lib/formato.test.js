import { describe, expect, it, vi } from "vitest";
import {
  formatearCodigo,
  formatearEntero,
  formatearFecha,
  formatearFechaLarga,
  formatearPesos,
  nombreDeModalidad,
  textoDeDias,
  textoDeDuracion,
} from "@/admin/lib/formato";

describe("formatearFecha / formatearFechaLarga", () => {
  it("da forma a una fecha AAAA-MM-DD SIN crear un Date (no hay desfase de un día)", () => {
    expect(formatearFecha("2027-03-10")).toBe("10 mar 2027");
    expect(formatearFecha("2027-01-01")).toBe("1 ene 2027");
    expect(formatearFecha("2028-02-29")).toBe("29 feb 2028");
    expect(formatearFecha("2027-12-31")).toBe("31 dic 2027");
    expect(formatearFechaLarga("2027-03-10")).toBe("10 de marzo de 2027");
    expect(formatearFechaLarga("2027-09-01")).toBe("1 de septiembre de 2027");
  });

  it("no usa Date en absoluto, así que ninguna zona horaria puede desplazar el día", () => {
    // Si el formato tocara un Date, esto lanzaría. El global se restaura AQUÍ
    // (no basta con `unstubGlobals`: eso actúa antes de la prueba siguiente, y el
    // `afterEach` global de setup.js ya necesita un Date real para leer las cookies).
    vi.stubGlobal(
      "Date",
      class {
        constructor() {
          throw new Error("formatearFecha no debe crear un Date");
        }
      }
    );
    try {
      expect(formatearFecha("2027-03-01")).toBe("1 mar 2027");
      expect(formatearFecha("2027-03-31")).toBe("31 mar 2027");
      expect(formatearFechaLarga("2027-12-31")).toBe("31 de diciembre de 2027");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("lo que no es una fecha AAAA-MM-DD se muestra como «—», nunca como «Invalid Date»", () => {
    for (const mala of [
      null,
      undefined,
      "",
      "2027-3-1",
      "10/03/2027",
      20270310,
      new Date(),
      {},
    ]) {
      expect(formatearFecha(mala)).toBe("—");
      expect(formatearFechaLarga(mala)).toBe("—");
    }
  });
});

describe("formatearPesos / formatearEntero", () => {
  it("muestra pesos colombianos enteros con punto de miles: las tres tarifas", () => {
    expect(formatearPesos(70000)).toBe("$70.000");
    expect(formatearPesos(350000)).toBe("$350.000");
    expect(formatearPesos(700000)).toBe("$700.000");
    expect(formatearPesos(1)).toBe("$1");
    expect(formatearPesos(1234567)).toBe("$1.234.567");
  });

  it("lo que no es un número finito se muestra como «—»", () => {
    for (const malo of [null, undefined, NaN, Infinity, "70000"]) {
      expect(formatearPesos(malo)).toBe("—");
      expect(formatearEntero(malo)).toBe("—");
    }
    expect(formatearEntero(1250)).toBe("1.250");
    expect(formatearEntero(0)).toBe("0");
  });
});

describe("formatearCodigo", () => {
  it("separa el código en la forma que se imprime en el carné", () => {
    expect(formatearCodigo("FGK7M3P9XQ2R")).toBe("FG-K7M3P-9XQ2R");
  });

  it("un valor que no es un código de 12 caracteres se deja como está (no se inventa nada)", () => {
    expect(formatearCodigo("FG-K7M3P-9XQ2R")).toBe("FG-K7M3P-9XQ2R");
    expect(formatearCodigo("abc")).toBe("abc");
    expect(formatearCodigo(undefined)).toBe("—");
    expect(formatearCodigo(null)).toBe("—");
  });
});

describe("textoDeDias (los días los calcula el backend; aquí solo se redactan)", () => {
  it("redacta cada caso", () => {
    expect(textoDeDias(0)).toBe("Vence hoy");
    expect(textoDeDias(1)).toBe("Vence mañana");
    expect(textoDeDias(5)).toBe("Vence en 5 días");
    expect(textoDeDias(365)).toBe("Vence en 365 días");
    expect(textoDeDias(1250)).toBe("Vence en 1.250 días");
    expect(textoDeDias(-1)).toBe("Venció ayer");
    expect(textoDeDias(-4)).toBe("Venció hace 4 días");
  });

  it("sin un número entero no dice nada", () => {
    for (const malo of [null, undefined, NaN, 1.5, "3"])
      expect(textoDeDias(malo)).toBe("");
  });
});

describe("nombreDeModalidad / textoDeDuracion", () => {
  it("usa el nombre que dio la API y, si falta, la clave", () => {
    expect(nombreDeModalidad("mensual", "Mensual")).toBe("Mensual");
    expect(nombreDeModalidad("anual")).toBe("anual");
  });

  it("una mensualidad anterior a la etapa 5 (sin modalidad) lo dice tal cual, sin inventar una", () => {
    expect(nombreDeModalidad(null, null)).toBe("Anterior (sin modalidad)");
    expect(nombreDeModalidad(undefined)).toBe("Anterior (sin modalidad)");
  });

  it("redacta la duración en meses", () => {
    expect(textoDeDuracion(1)).toBe("1 mes");
    expect(textoDeDuracion(6)).toBe("6 meses");
    expect(textoDeDuracion(12)).toBe("12 meses");
    expect(textoDeDuracion(null)).toBe("");
  });
});
