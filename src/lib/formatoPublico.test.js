import { describe, expect, it, vi } from "vitest";
import {
  ETIQUETAS_DE_ESTADO,
  formatearFechaLarga,
  formatearPesos,
  textoDeDiasRestantes,
} from "@/lib/formatoPublico";

describe("formatearFechaLarga", () => {
  it("«AAAA-MM-DD» -> «10 de marzo de 2027»", () => {
    expect(formatearFechaLarga("2027-03-10")).toBe("10 de marzo de 2027");
    expect(formatearFechaLarga("2027-01-01")).toBe("1 de enero de 2027");
    expect(formatearFechaLarga("2027-12-31")).toBe("31 de diciembre de 2027");
    expect(formatearFechaLarga("2028-02-29")).toBe("29 de febrero de 2028");
  });

  it("no usa Date: ninguna zona horaria puede desplazar el día", () => {
    // Si el formato tocara un Date, esto lanzaría. El global se restaura AQUÍ (el
    // `afterEach` global necesita un Date real para leer las cookies).
    vi.stubGlobal(
      "Date",
      class {
        constructor() {
          throw new Error("formatearFechaLarga no debe crear un Date");
        }
      }
    );
    try {
      expect(formatearFechaLarga("2027-03-01")).toBe("1 de marzo de 2027");
      expect(formatearFechaLarga("2027-03-31")).toBe("31 de marzo de 2027");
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
      "2027-13-01",
      "2027-00-10",
      20270310,
      {},
    ]) {
      expect(formatearFechaLarga(mala)).toBe("—");
    }
  });
});

describe("formatearPesos", () => {
  it("pesos colombianos con punto de miles y sin decimales: «$350.000 COP»", () => {
    expect(formatearPesos(70000)).toBe("$70.000 COP");
    expect(formatearPesos(350000)).toBe("$350.000 COP");
    expect(formatearPesos(700000)).toBe("$700.000 COP");
    expect(formatearPesos(1)).toBe("$1 COP");
  });

  it("sin un importe válido no se inventa nada: devuelve null", () => {
    for (const malo of [null, undefined, 0, -5, 1.5, NaN, Infinity, "70000", {}]) {
      expect(formatearPesos(malo)).toBeNull();
    }
  });
});

describe("textoDeDiasRestantes", () => {
  it("dice los días como una persona", () => {
    expect(textoDeDiasRestantes(30)).toBe("30 días");
    expect(textoDeDiasRestantes(2)).toBe("2 días");
    expect(textoDeDiasRestantes(1)).toBe("1 día");
    expect(textoDeDiasRestantes(0)).toBe("Vence hoy");
    expect(textoDeDiasRestantes(-1)).toBe("Venció ayer");
    expect(textoDeDiasRestantes(-3)).toBe("Venció hace 3 días");
    expect(textoDeDiasRestantes(1234)).toBe("1.234 días");
  });

  it("lo que no es un entero se deja vacío", () => {
    for (const malo of [null, undefined, "5", 1.5, NaN]) {
      expect(textoDeDiasRestantes(malo)).toBe("");
    }
  });
});

describe("ETIQUETAS_DE_ESTADO", () => {
  it("tiene los tres estados, con su texto", () => {
    expect(ETIQUETAS_DE_ESTADO).toEqual({
      vigente: "Vigente",
      por_vencer: "Por vencer",
      vencida: "Vencida",
    });
    expect(Object.isFrozen(ETIQUETAS_DE_ESTADO)).toBe(true);
  });
});
