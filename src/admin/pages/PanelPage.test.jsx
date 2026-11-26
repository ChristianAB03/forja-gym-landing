import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  cuerpoDashboard,
  errorApi,
  filaDeMensualidad,
  montarPanel,
  ok,
  respuestaDashboard,
  respuestaTarifas,
  rutaActual,
} from "@/admin/testing/panel";
import { diferida } from "@/test/fakeApi";

const href = (elemento) => elemento.getAttribute("href");

describe("Resumen: datos reales de la API", () => {
  it("muestra cada indicador con su número y lleva a la lista ya filtrada", async () => {
    montarPanel({
      manejadores: {
        "GET /api/admin/dashboard": respuestaDashboard({
          clientes: { total: 120, activos: 98, inactivos: 22 },
          mensualidades: {
            vigentes: 70,
            porVencer: 12,
            vencidas: 9,
            sinMensualidad: 7,
          },
        }),
      },
    });

    await screen.findByRole("heading", { name: "Hola, Ana" });
    const activos = await screen.findByRole("link", { name: /^Clientes activos/ });
    expect(activos.textContent).toContain("98");
    expect(activos.textContent).toContain("120 en total");
    expect(activos.textContent).toContain("22 inactivos");
    expect(href(activos)).toBe("/admin/clientes?activo=true");

    const esperados = [
      [/Vigentes/, "70", "/admin/mensualidades?estado=vigente"],
      [/Por vencer/, "12", "/admin/mensualidades?estado=por_vencer"],
      [/Vencidas/, "9", "/admin/mensualidades?estado=vencida"],
      [/Sin mensualidad/, "7", "/admin/clientes?activo=true"],
    ];
    for (const [nombre, numero, destino] of esperados) {
      const enlace = screen.getByRole("link", { name: nombre });
      expect(enlace.textContent, String(nombre)).toContain(numero);
      expect(href(enlace), String(nombre)).toBe(destino);
    }
  });

  it("un cero real se muestra como 0 (no como un hueco ni un valor de relleno)", async () => {
    montarPanel({
      manejadores: {
        "GET /api/admin/dashboard": respuestaDashboard({
          clientes: { total: 0, activos: 0, inactivos: 0 },
          mensualidades: {
            vigentes: 0,
            porVencer: 0,
            vencidas: 0,
            sinMensualidad: 0,
          },
        }),
      },
    });
    await screen.findByText(/Hoy es/); // los datos ya llegaron
    for (const nombre of [
      /^Clientes activos/,
      /^Vigentes/,
      /^Por vencer/,
      /^Vencidas/,
      /^Sin mensualidad/,
    ]) {
      const indicador = screen.getByRole("link", { name: nombre });
      expect(indicador.textContent, String(nombre)).toContain("0");
      expect(indicador.textContent, String(nombre)).not.toContain("—");
    }
  });

  it("mientras carga no inventa cifras: muestra «—» y un aviso de carga", async () => {
    const espera = diferida();
    montarPanel({
      manejadores: { "GET /api/admin/dashboard": () => espera.promesa },
    });

    expect(await screen.findByText("Cargando el resumen…")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Vigentes/ }).textContent).toContain(
      "—"
    );

    await act(async () => {
      espera.resolver(respuestaDashboard());
    });
    expect(screen.queryByText("Cargando el resumen…")).toBeNull();
  });

  it("dice qué día es HOY según el backend (zona de Bogotá), no según el navegador", async () => {
    montarPanel({
      manejadores: {
        "GET /api/admin/dashboard": respuestaDashboard({ hoy: "2027-03-10" }),
      },
    });
    expect(await screen.findByText(/Hoy es 10 de marzo de 2027/)).toBeTruthy();
  });

  it("lista los próximos vencimientos con su cliente, plan, fecha, días y estado", async () => {
    const pronto = filaDeMensualidad({
      cliente: { nombre: "Beto Pronto" },
      fechaVencimiento: "2027-03-13",
      diasRestantes: 3,
      estado: "por_vencer",
    });
    const lejos = filaDeMensualidad({
      cliente: { nombre: "Ana Vigente" },
      modalidad: "anual",
      modalidadNombre: "Anual",
      fechaVencimiento: "2028-03-09",
      diasRestantes: 365,
      estado: "vigente",
    });
    montarPanel({
      manejadores: {
        "GET /api/admin/dashboard": respuestaDashboard({
          proximosVencimientos: [pronto, lejos],
        }),
      },
    });

    const seccion = (
      await screen.findByRole("heading", { name: "Próximos vencimientos" })
    ).closest("section");
    const filas = within(seccion).getAllByRole("listitem");
    expect(filas).toHaveLength(2);
    expect(filas[0].textContent).toContain("Beto Pronto");
    expect(filas[0].textContent).toContain("13 mar 2027");
    expect(filas[0].textContent).toContain("Vence en 3 días");
    expect(filas[0].textContent).toContain("Por vencer");
    expect(filas[1].textContent).toContain("Anual");
    expect(filas[1].textContent).toContain("Vigente");
    expect(href(within(filas[0]).getByRole("link", { name: "Beto Pronto" }))).toBe(
      `/admin/clientes/${pronto.cliente.id}`
    );
  });

  it("sin vencimientos próximos lo dice, en vez de mostrar una lista vacía", async () => {
    montarPanel({
      manejadores: {
        "GET /api/admin/dashboard": respuestaDashboard({
          proximosVencimientos: [],
        }),
      },
    });
    expect(await screen.findByText("No hay vencimientos próximos")).toBeTruthy();
  });

  it("si la API falla, avisa y deja reintentar; al reintentar muestra los datos", async () => {
    let intento = 0;
    const { usuario, llamadas } = montarPanel({
      manejadores: {
        "GET /api/admin/dashboard": () =>
          ++intento === 1
            ? errorApi(500, "INTERNAL_ERROR", "Error interno del servidor.")
            : ok(
                cuerpoDashboard({
                  clientes: { total: 3, activos: 3, inactivos: 0 },
                })
              ),
      },
    });

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("No se pudo cargar el resumen");
    expect(alerta.textContent).toContain("Error interno del servidor.");
    expect(screen.queryByRole("link", { name: /^Clientes activos/ })).toBeNull();

    await usuario.click(screen.getByRole("button", { name: /Reintentar/ }));

    const activos = await screen.findByRole("link", { name: /^Clientes activos/ });
    expect(activos.textContent).toContain("3");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      llamadas.filter((l) => l.clave === "GET /api/admin/dashboard")
    ).toHaveLength(2);
  });

  it("un fallo de red se explica sin datos técnicos", async () => {
    montarPanel({
      manejadores: {
        "GET /api/admin/dashboard": () => {
          throw new TypeError("Failed to fetch");
        },
      },
    });
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("No se pudo conectar con el servidor");
    expect(alerta.textContent).not.toMatch(/TypeError|fetch|stack/i);
  });

  it("ofrece las dos acciones principales", async () => {
    const { usuario } = montarPanel({
      manejadores: {
        "GET /api/admin/dashboard": respuestaDashboard(),
        "GET /api/admin/tarifas": respuestaTarifas(),
      },
    });
    await screen.findByRole("heading", { name: "Hola, Ana" });

    const nuevo = screen.getByRole("link", { name: /Nuevo cliente/ });
    const registrar = screen.getByRole("link", { name: /Registrar mensualidad/ });
    expect(href(nuevo)).toBe("/admin/clientes/nuevo");
    expect(href(registrar)).toBe("/admin/mensualidades/nueva");

    await usuario.click(registrar);
    expect(rutaActual(screen)).toBe("/admin/mensualidades/nueva");
    expect(
      await screen.findByRole("heading", { name: "Registrar mensualidad" })
    ).toBeTruthy();
  });
});
