import { describe, expect, it } from "vitest";
import { RUTA_LOGIN, RUTA_PANEL, destinoTrasLogin, esRutaAdmin } from "./rutas";

describe("esRutaAdmin", () => {
  it("reconoce /admin y todo lo que cuelga de /admin/", () => {
    for (const ruta of [
      "/admin",
      "/admin/",
      "/admin/login",
      "/admin/clientes/42",
      "/admin/a/b/c",
    ]) {
      expect(esRutaAdmin(ruta), ruta).toBe(true);
    }
  });

  it("no confunde rutas del sitio público ni parecidas", () => {
    for (const ruta of [
      "/",
      "",
      "/administrador",
      "/adminx",
      "/admin-panel",
      "/Admin",
      "/ADMIN/login",
      "/x/admin",
      "/assets/admin-abc123.js",
      "/src/admin/main.jsx",
      "//admin",
    ]) {
      expect(esRutaAdmin(ruta), ruta).toBe(false);
    }
  });

  it("lo que no es texto no es una ruta del panel", () => {
    for (const valor of [undefined, null, 123, {}, ["/admin"]]) {
      expect(esRutaAdmin(valor)).toBe(false);
    }
  });
});

describe("destinoTrasLogin", () => {
  it("por defecto lleva al panel", () => {
    expect(destinoTrasLogin(undefined)).toBe(RUTA_PANEL);
    expect(destinoTrasLogin(null)).toBe(RUTA_PANEL);
    expect(destinoTrasLogin({})).toBe(RUTA_PANEL);
  });

  it("vuelve a la ruta privada que se quería abrir", () => {
    expect(destinoTrasLogin({ pathname: "/admin" })).toBe("/admin");
    expect(destinoTrasLogin({ pathname: "/admin/clientes" })).toBe(
      "/admin/clientes"
    );
    expect(destinoTrasLogin({ pathname: "/admin/clientes/42" })).toBe(
      "/admin/clientes/42"
    );
  });

  it("nunca vuelve a la pantalla de acceso (bucle) ni a sus hijas", () => {
    expect(destinoTrasLogin({ pathname: RUTA_LOGIN })).toBe(RUTA_PANEL);
    expect(destinoTrasLogin({ pathname: `${RUTA_LOGIN}/algo` })).toBe(RUTA_PANEL);
  });

  it("trata el estado de navegación como NO confiable: rutas externas o raras se descartan", () => {
    const hostiles = [
      "//evil.example.com",
      "//evil.example.com/admin",
      "https://evil.example.com",
      "http://evil.example.com/admin",
      "javascript:alert(1)",
      "/",
      "/otra-cosa",
      "/administrador",
      "/admin//evil.example.com",
      "/admin/\\evil.example.com",
      "\\\\evil.example.com",
      "",
      42,
      null,
      {},
      ["/admin/x"],
    ];
    for (const pathname of hostiles) {
      expect(destinoTrasLogin({ pathname }), JSON.stringify(pathname)).toBe(
        RUTA_PANEL
      );
    }
  });

  it("solo usa `pathname`: ignora cualquier otra propiedad del estado", () => {
    expect(
      destinoTrasLogin({
        pathname: "/admin/x",
        search: "?token=abc",
        hash: "#h",
        href: "//evil.example.com",
      })
    ).toBe("/admin/x");
  });
});
