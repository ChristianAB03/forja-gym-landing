import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EstadoCliente, EstadoMensualidad } from "@/admin/components/EstadoPill";
import {
  listaDeClientes,
  listaDeMensualidades,
  montarPanel,
  respuestaDashboard,
} from "@/admin/testing/panel";
import { render } from "@testing-library/react";

const manejadores = {
  "GET /api/admin/dashboard": respuestaDashboard(),
  "GET /api/admin/clientes": listaDeClientes([]),
  "GET /api/admin/mensualidades": listaDeMensualidades([]),
};

describe("armazón del panel", () => {
  it("tiene navegación propia con los tres módulos, en la barra lateral y en las pestañas de abajo", async () => {
    montarPanel({ manejadores });
    await screen.findByRole("heading", { name: "Hola, Ana" });

    const navegaciones = screen.getAllByRole("navigation", {
      name: "Secciones del panel",
    });
    expect(navegaciones).toHaveLength(2);
    for (const nav of navegaciones) {
      const enlaces = within(nav).getAllByRole("link");
      expect(enlaces.map((a) => a.textContent.trim())).toEqual([
        "Resumen",
        "Clientes",
        "Mensualidades",
      ]);
      expect(enlaces.map((a) => a.getAttribute("href"))).toEqual([
        "/admin",
        "/admin/clientes",
        "/admin/mensualidades",
      ]);
    }
  });

  it("marca la sección actual con aria-current (y «Resumen» solo en /admin exacto)", async () => {
    montarPanel({ entrada: "/admin/clientes", manejadores });
    await screen.findByRole("heading", { name: "Clientes", level: 1 });

    for (const nav of screen.getAllByRole("navigation", {
      name: "Secciones del panel",
    })) {
      const actual = within(nav)
        .getAllByRole("link")
        .filter((a) => a.getAttribute("aria-current") === "page");
      expect(actual.map((a) => a.textContent.trim())).toEqual(["Clientes"]);
    }
  });

  it("una pantalla interna (ficha, alta…) deja marcada su sección", async () => {
    montarPanel({
      entrada: "/admin/clientes/nuevo",
      manejadores,
    });
    await screen.findByRole("heading", { name: "Nuevo cliente", level: 1 });
    const nav = screen.getAllByRole("navigation", {
      name: "Secciones del panel",
    })[0];
    expect(
      within(nav)
        .getByRole("link", { name: "Clientes" })
        .getAttribute("aria-current")
    ).toBe("page");
  });

  it("la cabecera muestra quién tiene la sesión y «Cerrar sesión» la cierra", async () => {
    const { usuario, logout } = montarPanel({ manejadores });
    await screen.findByRole("heading", { name: "Hola, Ana" });

    const cabecera = screen.getByRole("banner");
    expect(within(cabecera).getByText("Ana Prueba")).toBeTruthy();
    await usuario.click(
      within(cabecera).getByRole("button", { name: "Cerrar sesión" })
    );
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("ofrece «Saltar al contenido» y el contenido principal es un destino enfocable", async () => {
    montarPanel({ manejadores });
    await screen.findByRole("heading", { name: "Hola, Ana" });

    const salto = screen.getByRole("link", { name: "Saltar al contenido" });
    expect(salto.getAttribute("href")).toBe("#contenido");
    const principal = screen.getByRole("main");
    expect(principal.id).toBe("contenido");
    expect(principal.getAttribute("tabindex")).toBe("-1");
  });

  it("al cambiar de pantalla el foco pasa al contenido principal", async () => {
    const { usuario } = montarPanel({ manejadores });
    await screen.findByRole("heading", { name: "Hola, Ana" });

    const nav = screen.getAllByRole("navigation", {
      name: "Secciones del panel",
    })[0];
    await usuario.click(within(nav).getByRole("link", { name: "Clientes" }));
    await screen.findByRole("heading", { name: "Clientes", level: 1 });

    expect(document.activeElement).toBe(screen.getByRole("main"));
  });

  it("el logotipo no es un enlace al sitio público (salir recargaría la página y cerraría la sesión)", async () => {
    montarPanel({ manejadores });
    await screen.findByRole("heading", { name: "Hola, Ana" });
    for (const enlace of screen.getAllByRole("link")) {
      expect(enlace.getAttribute("href"), enlace.textContent).toMatch(
        /^(#|\/admin)/
      );
    }
  });
});

describe("etiquetas de estado", () => {
  it("cada estado de mensualidad lleva SU TEXTO (el color nunca es la única señal)", () => {
    render(
      <div>
        <EstadoMensualidad estado="vigente" />
        <EstadoMensualidad estado="por_vencer" />
        <EstadoMensualidad estado="vencida" />
        <EstadoMensualidad estado={null} />
        <EstadoCliente activo />
        <EstadoCliente activo={false} />
      </div>
    );
    for (const texto of [
      "Vigente",
      "Por vencer",
      "Vencida",
      "Sin mensualidad",
      "Activo",
      "Inactivo",
    ]) {
      expect(screen.getByText(texto), texto).toBeTruthy();
    }
  });

  it("los tres estados se distinguen también visualmente entre sí", () => {
    render(
      <div>
        <EstadoMensualidad estado="vigente" />
        <EstadoMensualidad estado="por_vencer" />
        <EstadoMensualidad estado="vencida" />
      </div>
    );
    const clases = ["Vigente", "Por vencer", "Vencida"].map(
      (t) => screen.getByText(t).className
    );
    expect(new Set(clases).size).toBe(3);
  });

  it("un estado desconocido no se pinta como si fuera uno válido", () => {
    render(<EstadoMensualidad estado="inventado" />);
    expect(screen.getByText("Sin mensualidad")).toBeTruthy();
    expect(screen.queryByText("Vigente")).toBeNull();
  });
});
