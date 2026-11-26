import { describe, expect, it } from "vitest";
import {
  LONGITUD_MAXIMA_BUSQUEDA,
  conCambios,
  leerBusqueda,
  leerOpcion,
  leerPagina,
} from "@/admin/lib/parametros";

describe("leerPagina", () => {
  it("acepta enteros desde 1; todo lo demás es la primera página", () => {
    expect(leerPagina("1")).toBe(1);
    expect(leerPagina("7")).toBe(7);
    for (const mala of [
      null,
      undefined,
      "",
      "0",
      "-1",
      "1.5",
      "abc",
      "1e3",
      " 2",
      "2 ",
      "9999999",
      "NaN",
    ]) {
      expect(leerPagina(mala)).toBe(1);
    }
  });
});

describe("leerBusqueda", () => {
  it("recorta espacios y el largo máximo que admite la API", () => {
    expect(leerBusqueda("  ana  ")).toBe("ana");
    expect(leerBusqueda("a".repeat(500))).toHaveLength(LONGITUD_MAXIMA_BUSQUEDA);
    expect(leerBusqueda(null)).toBe("");
    expect(leerBusqueda(undefined)).toBe("");
  });
});

describe("leerOpcion (lista blanca)", () => {
  it("solo devuelve valores permitidos", () => {
    expect(leerOpcion("true", ["true", "false"])).toBe("true");
    for (const malo of [
      "TRUE",
      "si",
      "",
      null,
      undefined,
      "true ",
      "__proto__",
      "constructor",
    ]) {
      expect(leerOpcion(malo, ["true", "false"])).toBeUndefined();
    }
  });
});

describe("conCambios", () => {
  it("aplica los cambios y vuelve a la primera página al cambiar un filtro", () => {
    const base = new URLSearchParams("q=ana&activo=true&pagina=4");
    expect(conCambios(base, { activo: "false" }).toString()).toBe(
      "q=ana&activo=false"
    );
  });

  it("un valor vacío, nulo o indefinido borra el parámetro", () => {
    const base = new URLSearchParams("q=ana&estado=vencida");
    expect(conCambios(base, { q: "" }).toString()).toBe("estado=vencida");
    expect(conCambios(base, { estado: undefined }).toString()).toBe("q=ana");
    expect(conCambios(base, { estado: null }).toString()).toBe("q=ana");
  });

  it("si se indica la página, se conserva (y la primera no ensucia la URL)", () => {
    const base = new URLSearchParams("q=ana");
    expect(conCambios(base, { pagina: 3 }).toString()).toBe("q=ana&pagina=3");
    expect(conCambios(base, { pagina: 1 }).toString()).toBe("q=ana");
  });

  it("no modifica los parámetros originales", () => {
    const base = new URLSearchParams("q=ana");
    conCambios(base, { q: "otro" });
    expect(base.toString()).toBe("q=ana");
  });
});
