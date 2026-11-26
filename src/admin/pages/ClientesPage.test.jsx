import { act, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  clienteApi,
  errorApi,
  listaDeClientes,
  llamadasA,
  mensualidadApi,
  montarPanel,
  rutaActual,
} from "@/admin/testing/panel";
import { diferida } from "@/test/fakeApi";

const CLAVE = "GET /api/admin/clientes";

const ana = () =>
  clienteApi({
    nombre: "Ana Pérez",
    documento: "1012345678",
    codigoCliente: "FGK7M3P9XQ2R",
    telefono: "3001234567",
    ultimaMensualidad: mensualidadApi({
      estado: "por_vencer",
      diasRestantes: 3,
      fechaVencimiento: "2027-03-13",
    }),
  });
const beto = () =>
  clienteApi({
    nombre: "Beto Gómez",
    documento: "52001234",
    codigoCliente: "FGAAAAABBBBB",
    activo: false,
    ultimaMensualidad: null,
  });

const tabla = () => within(screen.getByRole("table", { name: "Clientes" }));
const tarjetas = () => within(screen.getByRole("list", { name: "Clientes" }));

// Esperan a que la tabla (o la lista de tarjetas) exista Y tenga la fila pedida.
async function esperarFila(nombre) {
  const t = await screen.findByRole("table", { name: "Clientes" });
  return within(t).findByRole("link", { name: nombre });
}
async function esperarTarjeta(nombre) {
  const l = await screen.findByRole("list", { name: "Clientes" });
  return within(l).findByRole("link", { name: nombre });
}

describe("Clientes: lista", () => {
  it("pide solo 20 filas al servidor y muestra nombre, documento, código, teléfono, estado y última mensualidad", async () => {
    const { llamadas } = montarPanel({
      entrada: "/admin/clientes",
      manejadores: { [CLAVE]: listaDeClientes([ana(), beto()]) },
    });

    await esperarFila("Ana Pérez");
    const [peticion] = llamadasA(llamadas, CLAVE);
    expect(peticion.query).toEqual({ limite: "20" }); // paginación en el servidor: nada de «traer todo»

    const filas = tabla().getAllByRole("row");
    expect(filas).toHaveLength(3); // cabecera + 2
    const celdasAna = within(filas[1])
      .getAllByRole("cell")
      .map((c) => c.textContent);
    expect(celdasAna[0]).toBe("Ana Pérez");
    expect(celdasAna[1]).toBe("1012345678");
    expect(celdasAna[2]).toBe("FG-K7M3P-9XQ2R");
    expect(celdasAna[3]).toBe("3001234567");
    expect(celdasAna[4]).toBe("Activo");
    expect(celdasAna[5]).toContain("Por vencer");
    expect(celdasAna[5]).toContain("Vence el 13 mar 2027");
    expect(celdasAna[5]).toContain("Vence en 3 días");

    const celdasBeto = within(filas[2])
      .getAllByRole("cell")
      .map((c) => c.textContent);
    expect(celdasBeto[3]).toBe("—"); // sin teléfono
    expect(celdasBeto[4]).toBe("Inactivo");
    expect(celdasBeto[5]).toBe("Sin mensualidad");
  });

  it("en pantallas estrechas la misma información sale como tarjetas, no como una tabla desbordada", async () => {
    montarPanel({
      entrada: "/admin/clientes",
      manejadores: { [CLAVE]: listaDeClientes([ana(), beto()]) },
    });
    await esperarTarjeta("Ana Pérez");

    const items = tarjetas().getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain("FG-K7M3P-9XQ2R");
    expect(items[0].textContent).toContain("1012345678");
    expect(items[0].textContent).toContain("Por vencer");
    expect(items[1].textContent).toContain("Inactivo");
    // La tabla va oculta en pantallas estrechas y la lista de tarjetas en las anchas (clases responsivas).
    expect(
      screen.getByRole("table", { name: "Clientes", hidden: true }).parentElement
        .className
    ).toMatch(/\bhidden\b.*xl:block/);
    expect(items[0].parentElement.className).toMatch(/xl:hidden/);
  });

  it("cada nombre lleva a la ficha del cliente", async () => {
    const cliente = ana();
    const { usuario } = montarPanel({
      entrada: "/admin/clientes",
      manejadores: {
        [CLAVE]: listaDeClientes([cliente]),
        [`GET /api/admin/clientes/${cliente.id}/mensualidades`]: new Response(
          null,
          { status: 500 }
        ),
      },
    });
    const enlace = await esperarFila("Ana Pérez");
    expect(enlace.getAttribute("href")).toBe(`/admin/clientes/${cliente.id}`);
    await usuario.click(enlace);
    expect(rutaActual(screen)).toBe(`/admin/clientes/${cliente.id}`);
  });

  it("ofrece «Nuevo cliente»", async () => {
    montarPanel({
      entrada: "/admin/clientes",
      manejadores: { [CLAVE]: listaDeClientes([ana()]) },
    });
    const enlace = await screen.findByRole("link", { name: /Nuevo cliente/ });
    expect(enlace.getAttribute("href")).toBe("/admin/clientes/nuevo");
  });

  it("muestra «Cargando…» al principio", async () => {
    const espera = diferida();
    montarPanel({
      entrada: "/admin/clientes",
      manejadores: { [CLAVE]: () => espera.promesa },
    });
    expect(await screen.findByText("Cargando clientes…")).toBeTruthy();
    await act(async () => {
      espera.resolver(listaDeClientes([ana()]));
    });
    expect(screen.queryByText("Cargando clientes…")).toBeNull();
  });
});

describe("Clientes: búsqueda y filtros (se resuelven en el servidor y viven en la URL)", () => {
  it("al escribir, espera a que dejes de teclear y busca con q (y la URL lo refleja)", async () => {
    const { usuario, llamadas } = montarPanel({
      entrada: "/admin/clientes",
      manejadores: { [CLAVE]: listaDeClientes([ana()]) },
    });
    await esperarFila("Ana Pérez");
    expect(llamadasA(llamadas, CLAVE)).toHaveLength(1);

    await usuario.type(screen.getByRole("searchbox", { name: "Buscar" }), "ana");
    // Tres teclas NO son tres consultas: se espera al final.
    expect(llamadasA(llamadas, CLAVE)).toHaveLength(1);

    await waitFor(() => expect(llamadasA(llamadas, CLAVE)).toHaveLength(2));
    expect(llamadasA(llamadas, CLAVE)[1].query).toEqual({ limite: "20", q: "ana" });
    expect(rutaActual(screen)).toBe("/admin/clientes?q=ana");
  });

  it("Intro aplica la búsqueda enseguida", async () => {
    const { usuario, llamadas } = montarPanel({
      entrada: "/admin/clientes",
      manejadores: { [CLAVE]: listaDeClientes([ana()]) },
    });
    await esperarFila("Ana Pérez");

    await usuario.type(
      screen.getByRole("searchbox", { name: "Buscar" }),
      "1012{Enter}"
    );
    expect(llamadasA(llamadas, CLAVE).at(-1).query.q).toBe("1012");
    expect(rutaActual(screen)).toBe("/admin/clientes?q=1012");
  });

  it("el filtro de estado pide activo=true / activo=false y «Todos» lo quita", async () => {
    const { usuario, llamadas } = montarPanel({
      entrada: "/admin/clientes",
      manejadores: { [CLAVE]: listaDeClientes([ana()]) },
    });
    await esperarFila("Ana Pérez");
    const filtro = screen.getByLabelText("Estado del cliente");

    await usuario.selectOptions(filtro, "Inactivos");
    await waitFor(() =>
      expect(llamadasA(llamadas, CLAVE).at(-1).query.activo).toBe("false")
    );
    expect(rutaActual(screen)).toBe("/admin/clientes?activo=false");

    await usuario.selectOptions(filtro, "Activos");
    await waitFor(() =>
      expect(llamadasA(llamadas, CLAVE).at(-1).query.activo).toBe("true")
    );

    await usuario.selectOptions(filtro, "Todos");
    await waitFor(() =>
      expect(llamadasA(llamadas, CLAVE).at(-1).query).toEqual({ limite: "20" })
    );
    expect(rutaActual(screen)).toBe("/admin/clientes");
  });

  it("entra con los filtros que trae la URL (enlace compartido, «atrás», recarga)", async () => {
    const { llamadas } = montarPanel({
      entrada: "/admin/clientes?q=ana&activo=true&pagina=2",
      manejadores: { [CLAVE]: listaDeClientes([ana()], { total: 45, pagina: 2 }) },
    });
    await esperarFila("Ana Pérez");
    expect(llamadasA(llamadas, CLAVE)[0].query).toEqual({
      limite: "20",
      q: "ana",
      activo: "true",
      pagina: "2",
    });
    expect(screen.getByRole("searchbox", { name: "Buscar" }).value).toBe("ana");
    expect(screen.getByLabelText("Estado del cliente").value).toBe("true");
  });

  it("los parámetros raros de la URL se descartan: a la API solo llega lo permitido", async () => {
    const { llamadas } = montarPanel({
      entrada: `/admin/clientes?pagina=abc&activo=quizas&q=${"x".repeat(200)}&orden=documento&documento=1012345678&__proto__=x`,
      manejadores: { [CLAVE]: listaDeClientes([ana()]) },
    });
    await esperarFila("Ana Pérez");
    const { query } = llamadasA(llamadas, CLAVE)[0];
    expect(Object.keys(query).sort()).toEqual(["limite", "q"]);
    expect(query.q).toHaveLength(60); // el máximo que admite la API
  });

  it("«Limpiar» quita todos los filtros y vuelve a pedir la lista completa", async () => {
    const { usuario, llamadas } = montarPanel({
      entrada: "/admin/clientes?q=ana&activo=false",
      manejadores: { [CLAVE]: listaDeClientes([ana()]) },
    });
    await esperarFila("Ana Pérez");

    await usuario.click(screen.getByRole("button", { name: "Limpiar" }));
    await waitFor(() =>
      expect(llamadasA(llamadas, CLAVE).at(-1).query).toEqual({ limite: "20" })
    );
    expect(rutaActual(screen)).toBe("/admin/clientes");
    expect(screen.getByRole("searchbox", { name: "Buscar" }).value).toBe("");
    expect(screen.queryByRole("button", { name: "Limpiar" })).toBeNull();
  });
});

describe("Clientes: paginación", () => {
  it("dice qué filas se ven y pasa de página pidiendo la siguiente al servidor", async () => {
    const { usuario, llamadas } = montarPanel({
      entrada: "/admin/clientes",
      manejadores: {
        [CLAVE]: (llamada) =>
          listaDeClientes([ana()], {
            total: 45,
            pagina: Number(new URLSearchParams(llamada.search).get("pagina") ?? 1),
          }),
      },
    });
    await esperarFila("Ana Pérez");

    expect(screen.getByText("Mostrando 1–20 de 45")).toBeTruthy();
    expect(screen.getByText("Página 1 de 3")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Anterior/ }).hasAttribute("disabled")
    ).toBe(true);

    await usuario.click(screen.getByRole("button", { name: /Siguiente/ }));
    await screen.findByText("Mostrando 21–40 de 45");
    expect(llamadasA(llamadas, CLAVE).at(-1).query.pagina).toBe("2");
    expect(rutaActual(screen)).toBe("/admin/clientes?pagina=2");

    await usuario.click(screen.getByRole("button", { name: /Siguiente/ }));
    await screen.findByText("Mostrando 41–45 de 45");
    expect(
      screen.getByRole("button", { name: /Siguiente/ }).hasAttribute("disabled")
    ).toBe(true);

    await usuario.click(screen.getByRole("button", { name: /Anterior/ }));
    await screen.findByText("Mostrando 21–40 de 45");
  });

  it("al cambiar de página no se vacía la pantalla: se ven las filas anteriores (atenuadas) hasta que llegan las nuevas", async () => {
    const segunda = diferida();
    let llamadaNumero = 0;
    const { usuario } = montarPanel({
      entrada: "/admin/clientes",
      manejadores: {
        [CLAVE]: () =>
          ++llamadaNumero === 1
            ? listaDeClientes([ana()], { total: 45 })
            : segunda.promesa,
      },
    });
    await esperarFila("Ana Pérez");

    await usuario.click(screen.getByRole("button", { name: /Siguiente/ }));

    // La segunda página aún no llegó: siguen las filas de la primera, marcadas como ocupadas.
    expect(tabla().getByRole("link", { name: "Ana Pérez" })).toBeTruthy();
    expect(
      screen
        .getByRole("table", { name: "Clientes" })
        .closest("[aria-busy]")
        .getAttribute("aria-busy")
    ).toBe("true");

    await act(async () => {
      segunda.resolver(listaDeClientes([beto()], { total: 45, pagina: 2 }));
    });
    expect(await esperarFila("Beto Gómez")).toBeTruthy();
    expect(tabla().queryByRole("link", { name: "Ana Pérez" })).toBeNull();
  });
});

describe("Clientes: estados vacío y de error", () => {
  it("sin ningún cliente invita a registrar el primero", async () => {
    montarPanel({
      entrada: "/admin/clientes",
      manejadores: { [CLAVE]: listaDeClientes([]) },
    });
    expect(await screen.findByText("Aún no hay clientes")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(
      screen
        .getByRole("link", { name: "Registrar el primer cliente" })
        .getAttribute("href")
    ).toBe("/admin/clientes/nuevo");
  });

  it("si la búsqueda no encuentra a nadie lo dice y ofrece limpiar los filtros", async () => {
    const { usuario, llamadas } = montarPanel({
      entrada: "/admin/clientes?q=zzz",
      manejadores: {
        [CLAVE]: (llamada) =>
          new URLSearchParams(llamada.search).get("q")
            ? listaDeClientes([])
            : listaDeClientes([ana()]),
      },
    });
    expect(await screen.findByText("Ningún cliente coincide")).toBeTruthy();

    await usuario.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    await esperarFila("Ana Pérez");
    expect(llamadasA(llamadas, CLAVE).at(-1).query).toEqual({ limite: "20" });
  });

  it("si la API falla avisa (sin detalles técnicos) y deja reintentar", async () => {
    let intento = 0;
    const { usuario } = montarPanel({
      entrada: "/admin/clientes",
      manejadores: {
        [CLAVE]: () =>
          ++intento === 1
            ? errorApi(500, "INTERNAL_ERROR", "Error interno del servidor.")
            : listaDeClientes([ana()]),
      },
    });
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("No se pudo cargar la lista de clientes");
    expect(alerta.textContent).toContain("Error interno del servidor.");

    await usuario.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await esperarFila("Ana Pérez")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
