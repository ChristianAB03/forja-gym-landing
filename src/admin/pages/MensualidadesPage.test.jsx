import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  errorApi,
  filaDeMensualidad,
  listaDeMensualidades,
  llamadasA,
  montarPanel,
  rutaActual,
} from "@/admin/testing/panel";

const CLAVE = "GET /api/admin/mensualidades";

const ana = () =>
  filaDeMensualidad({
    cliente: { nombre: "Ana Pérez", codigoCliente: "FGK7M3P9XQ2R" },
    modalidad: "semestral",
    modalidadNombre: "Semestral",
    valor: 350000,
    fechaInicio: "2027-03-10",
    fechaVencimiento: "2027-09-09",
    estado: "vigente",
    diasRestantes: 183,
  });
const beto = () =>
  filaDeMensualidad({
    cliente: { nombre: "Beto Gómez", codigoCliente: "FGAAAAABBBBB" },
    fechaInicio: "2027-02-14",
    fechaVencimiento: "2027-03-13",
    valor: 70000,
    estado: "por_vencer",
    diasRestantes: 3,
  });

const tabla = () => within(screen.getByRole("table", { name: "Mensualidades" }));
async function esperarFila(nombre) {
  const t = await screen.findByRole("table", { name: "Mensualidades" });
  return within(t).findByRole("link", { name: nombre });
}

describe("Mensualidades: lista", () => {
  it("muestra cliente, código, plan, valor, inicio, vencimiento y estado de la última mensualidad de cada cliente", async () => {
    const filas = [ana(), beto()];
    const { llamadas } = montarPanel({
      entrada: "/admin/mensualidades",
      manejadores: { [CLAVE]: listaDeMensualidades(filas) },
    });
    await esperarFila("Ana Pérez");

    expect(llamadasA(llamadas, CLAVE)[0].query).toEqual({ limite: "20" });
    const filasHtml = tabla().getAllByRole("row");
    expect(filasHtml).toHaveLength(3);

    const celdas = within(filasHtml[1])
      .getAllByRole("cell")
      .map((c) => c.textContent);
    expect(celdas[0]).toBe("Ana Pérez");
    expect(celdas[1]).toBe("FG-K7M3P-9XQ2R");
    expect(celdas[2]).toBe("Semestral");
    expect(celdas[3]).toBe("$350.000");
    expect(celdas[4]).toBe("10 mar 2027");
    expect(celdas[5]).toContain("9 sep 2027");
    expect(celdas[5]).toContain("Vence en 183 días");
    expect(celdas[6]).toBe("Vigente");

    const celdasBeto = within(filasHtml[2])
      .getAllByRole("cell")
      .map((c) => c.textContent);
    expect(celdasBeto[2]).toBe("Mensual");
    expect(celdasBeto[3]).toBe("$70.000");
    expect(celdasBeto[6]).toBe("Por vencer");
  });

  it("explica qué muestra: la última mensualidad de cada cliente ACTIVO", async () => {
    montarPanel({
      entrada: "/admin/mensualidades",
      manejadores: { [CLAVE]: listaDeMensualidades([ana()]) },
    });
    expect(
      await screen.findByText(/La última mensualidad de cada cliente activo/)
    ).toBeTruthy();
  });

  it("en pantallas estrechas sale como tarjetas con lo esencial y la acción de renovar", async () => {
    montarPanel({
      entrada: "/admin/mensualidades",
      manejadores: { [CLAVE]: listaDeMensualidades([ana(), beto()]) },
    });
    const lista = await screen.findByRole("list", { name: "Mensualidades" });
    const tarjetas = within(lista).getAllByRole("listitem");
    expect(tarjetas).toHaveLength(2);
    expect(tarjetas[0].textContent).toContain("Ana Pérez");
    expect(tarjetas[0].textContent).toContain("FG-K7M3P-9XQ2R");
    expect(tarjetas[0].textContent).toContain("Semestral · $350.000");
    expect(tarjetas[0].textContent).toContain("10 mar 2027 → 9 sep 2027");
    expect(within(tarjetas[0]).getByRole("link", { name: /Renovar/ })).toBeTruthy();
    expect(lista.className).toMatch(/xl:hidden/);
  });

  it("cada fila lleva a la ficha del cliente y ofrece «Renovar» con el cliente ya elegido", async () => {
    const fila = ana();
    montarPanel({
      entrada: "/admin/mensualidades",
      manejadores: { [CLAVE]: listaDeMensualidades([fila]) },
    });
    await esperarFila("Ana Pérez");

    expect(
      tabla().getByRole("link", { name: "Ana Pérez" }).getAttribute("href")
    ).toBe(`/admin/clientes/${fila.cliente.id}`);
    expect(
      tabla()
        .getByRole("link", { name: "Renovar la mensualidad de Ana Pérez" })
        .getAttribute("href")
    ).toBe(`/admin/mensualidades/nueva?cliente=${fila.cliente.id}&tipo=renovacion`);
  });

  it("una mensualidad anterior a la etapa 5 se muestra como «Anterior (sin modalidad)»", async () => {
    montarPanel({
      entrada: "/admin/mensualidades",
      manejadores: {
        [CLAVE]: listaDeMensualidades([
          filaDeMensualidad({
            cliente: { nombre: "Hugo Antiguo" },
            modalidad: null,
            modalidadNombre: null,
            duracionMeses: null,
          }),
        ]),
      },
    });
    await esperarFila("Hugo Antiguo");
    expect(tabla().getAllByRole("row")[1].textContent).toContain(
      "Anterior (sin modalidad)"
    );
  });

  it("no hay ninguna acción para modificar o borrar una mensualidad", async () => {
    montarPanel({
      entrada: "/admin/mensualidades",
      manejadores: { [CLAVE]: listaDeMensualidades([ana()]) },
    });
    await esperarFila("Ana Pérez");
    expect(
      screen.queryByRole("button", { name: /editar|eliminar|borrar|anular/i })
    ).toBeNull();
    expect(
      screen.queryByRole("link", { name: /editar|eliminar|borrar|anular/i })
    ).toBeNull();
  });
});

describe("Mensualidades: filtros, orden y búsqueda (en el servidor y en la URL)", () => {
  it("el filtro por estado pide estado=… y «Todas» lo quita; el botón activo se marca", async () => {
    const { usuario, llamadas } = montarPanel({
      entrada: "/admin/mensualidades",
      manejadores: { [CLAVE]: listaDeMensualidades([ana()]) },
    });
    await esperarFila("Ana Pérez");
    expect(
      screen.getByRole("button", { name: "Todas", pressed: true })
    ).toBeTruthy();

    await usuario.click(screen.getByRole("button", { name: "Por vencer" }));
    await waitFor(() =>
      expect(llamadasA(llamadas, CLAVE).at(-1).query.estado).toBe("por_vencer")
    );
    expect(rutaActual(screen)).toBe("/admin/mensualidades?estado=por_vencer");
    expect(
      screen.getByRole("button", { name: "Por vencer", pressed: true })
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Todas", pressed: false })
    ).toBeTruthy();

    await usuario.click(screen.getByRole("button", { name: "Vencida" }));
    await waitFor(() =>
      expect(llamadasA(llamadas, CLAVE).at(-1).query.estado).toBe("vencida")
    );
    await usuario.click(screen.getByRole("button", { name: "Vigente" }));
    await waitFor(() =>
      expect(llamadasA(llamadas, CLAVE).at(-1).query.estado).toBe("vigente")
    );

    await usuario.click(screen.getByRole("button", { name: "Todas" }));
    await waitFor(() =>
      expect(llamadasA(llamadas, CLAVE).at(-1).query).toEqual({ limite: "20" })
    );
    expect(rutaActual(screen)).toBe("/admin/mensualidades");
  });

  it("los filtros de modalidad y de orden se envían al servidor", async () => {
    const { usuario, llamadas } = montarPanel({
      entrada: "/admin/mensualidades",
      manejadores: { [CLAVE]: listaDeMensualidades([ana()]) },
    });
    await esperarFila("Ana Pérez");

    await usuario.selectOptions(screen.getByLabelText("Modalidad"), "Anual");
    await waitFor(() =>
      expect(llamadasA(llamadas, CLAVE).at(-1).query.modalidad).toBe("anual")
    );

    await usuario.selectOptions(
      screen.getByLabelText("Ordenar por"),
      "Nombre del cliente (A–Z)"
    );
    await waitFor(() =>
      expect(llamadasA(llamadas, CLAVE).at(-1).query.orden).toBe("nombre_asc")
    );
    expect(llamadasA(llamadas, CLAVE).at(-1).query).toEqual({
      limite: "20",
      modalidad: "anual",
      orden: "nombre_asc",
    });
  });

  it("la búsqueda por cliente o código espera a que dejes de teclear", async () => {
    const { usuario, llamadas } = montarPanel({
      entrada: "/admin/mensualidades",
      manejadores: { [CLAVE]: listaDeMensualidades([ana()]) },
    });
    await esperarFila("Ana Pérez");

    await usuario.type(
      screen.getByRole("searchbox", { name: "Buscar por cliente o código" }),
      "fg-k7m"
    );
    expect(llamadasA(llamadas, CLAVE)).toHaveLength(1);
    await waitFor(() => expect(llamadasA(llamadas, CLAVE)).toHaveLength(2));
    expect(llamadasA(llamadas, CLAVE)[1].query.q).toBe("fg-k7m");
  });

  it("entra con los filtros de la URL y descarta los que no son de la lista permitida", async () => {
    const { llamadas } = montarPanel({
      entrada:
        "/admin/mensualidades?estado=por_vencer&modalidad=anual&orden=nombre_asc&pagina=2",
      manejadores: {
        [CLAVE]: listaDeMensualidades([ana()], { total: 45, pagina: 2 }),
      },
    });
    await esperarFila("Ana Pérez");
    expect(llamadasA(llamadas, CLAVE)[0].query).toEqual({
      limite: "20",
      estado: "por_vencer",
      modalidad: "anual",
      orden: "nombre_asc",
      pagina: "2",
    });

    const otro = montarPanel({
      entrada:
        "/admin/mensualidades?estado=activa&modalidad=gratis&orden=valor&pagina=0&valor=0",
      manejadores: { [CLAVE]: listaDeMensualidades([ana()]) },
    });
    await waitFor(() => expect(llamadasA(otro.llamadas, CLAVE)).toHaveLength(1));
    expect(llamadasA(otro.llamadas, CLAVE)[0].query).toEqual({ limite: "20" });
  });

  it("«Limpiar» y «Limpiar filtros» vuelven a la lista completa", async () => {
    const { usuario, llamadas } = montarPanel({
      entrada: "/admin/mensualidades?estado=vencida",
      manejadores: { [CLAVE]: listaDeMensualidades([ana()]) },
    });
    await esperarFila("Ana Pérez");
    await usuario.click(screen.getByRole("button", { name: "Limpiar" }));
    await waitFor(() =>
      expect(llamadasA(llamadas, CLAVE).at(-1).query).toEqual({ limite: "20" })
    );
    expect(rutaActual(screen)).toBe("/admin/mensualidades");
  });
});

describe("Mensualidades: paginación y estados", () => {
  it("pagina en el servidor", async () => {
    const { usuario, llamadas } = montarPanel({
      entrada: "/admin/mensualidades",
      manejadores: {
        [CLAVE]: (llamada) =>
          listaDeMensualidades([ana()], {
            total: 30,
            pagina: Number(new URLSearchParams(llamada.search).get("pagina") ?? 1),
          }),
      },
    });
    await esperarFila("Ana Pérez");
    expect(screen.getByText("Mostrando 1–20 de 30")).toBeTruthy();

    await usuario.click(screen.getByRole("button", { name: /Siguiente/ }));
    await screen.findByText("Mostrando 21–30 de 30");
    expect(llamadasA(llamadas, CLAVE).at(-1).query.pagina).toBe("2");
  });

  it("sin mensualidades invita a registrar la primera", async () => {
    montarPanel({
      entrada: "/admin/mensualidades",
      manejadores: { [CLAVE]: listaDeMensualidades([]) },
    });
    expect(await screen.findByText("Aún no hay mensualidades")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Registrar la primera" })
        .getAttribute("href")
    ).toBe("/admin/mensualidades/nueva");
  });

  it("si los filtros no dejan nada lo dice, sin mezclarlo con «no hay ninguna»", async () => {
    montarPanel({
      entrada: "/admin/mensualidades?estado=vencida",
      manejadores: { [CLAVE]: listaDeMensualidades([]) },
    });
    expect(await screen.findByText("Ninguna mensualidad coincide")).toBeTruthy();
    expect(screen.queryByText("Aún no hay mensualidades")).toBeNull();
  });

  it("si la API falla avisa y deja reintentar", async () => {
    let intento = 0;
    const { usuario } = montarPanel({
      entrada: "/admin/mensualidades",
      manejadores: {
        [CLAVE]: () =>
          ++intento === 1
            ? errorApi(
                503,
                "DATABASE_UNAVAILABLE",
                "El servicio no está disponible en este momento."
              )
            : listaDeMensualidades([ana()]),
      },
    });
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain(
      "No se pudo cargar la lista de mensualidades"
    );
    expect(alerta.textContent).toContain(
      "El servicio no está disponible en este momento."
    );

    await usuario.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await esperarFila("Ana Pérez")).toBeTruthy();
  });
});
