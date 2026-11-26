import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  clienteApi,
  errorApi,
  llamadasA,
  mensualidadApi,
  montarPanel,
  ok,
} from "@/admin/testing/panel";
import { diferida } from "@/test/fakeApi";

/** Un cliente con dos mensualidades: la última (renovación anticipada) y la que está en curso. */
function fichaConHistorial(extra = {}) {
  const ultima = mensualidadApi({
    modalidad: "semestral",
    modalidadNombre: "Semestral",
    duracionMeses: 6,
    fechaInicio: "2027-04-10",
    fechaVencimiento: "2027-10-09",
    valor: 350000,
    estado: "vigente",
    diasRestantes: 213,
    esUltima: true,
    enCurso: false,
  });
  const anterior = mensualidadApi({
    fechaInicio: "2027-03-10",
    fechaVencimiento: "2027-04-09",
    valor: 70000,
    estado: "por_vencer",
    diasRestantes: 3,
    esUltima: false,
    enCurso: true,
  });
  const cliente = clienteApi({
    nombre: "Ana Pérez",
    documento: "1012345678",
    codigoCliente: "FGK7M3P9XQ2R",
    telefono: "3001234567",
    email: "ana@correo.com",
    ultimaMensualidad: ultima,
    ...extra,
  });
  return { cliente, items: [ultima, anterior] };
}

const claveFicha = (cliente) =>
  `GET /api/admin/clientes/${cliente.id}/mensualidades`;
const respuestaFicha = (ficha) => ok(ficha);

describe("Ficha del cliente: datos e historial", () => {
  it("avisa de que sin teléfono el cliente no puede consultar su mensualidad en la web", async () => {
    for (const [telefono, avisa] of [
      [null, true],
      ["3001234567", false],
    ]) {
      const ficha = fichaConHistorial({ telefono });
      const { unmount } = montarPanel({
        entrada: `/admin/clientes/${ficha.cliente.id}`,
        manejadores: { [claveFicha(ficha.cliente)]: respuestaFicha(ficha) },
      });
      await screen.findByRole("heading", { name: "Ana Pérez", level: 1 });

      const aviso = screen.queryByText(
        /Sin teléfono no puede consultar su mensualidad en la web/
      );
      expect(Boolean(aviso)).toBe(avisa);
      unmount();
    }
  });

  it("muestra los datos, el código, el estado y el historial de la más reciente a la más antigua", async () => {
    const ficha = fichaConHistorial();
    montarPanel({
      entrada: `/admin/clientes/${ficha.cliente.id}`,
      manejadores: { [claveFicha(ficha.cliente)]: respuestaFicha(ficha) },
    });

    expect(
      await screen.findByRole("heading", { name: "Ana Pérez", level: 1 })
    ).toBeTruthy();
    expect(screen.getByText("FG-K7M3P-9XQ2R")).toBeTruthy();

    const datos = screen
      .getByRole("heading", { name: "Datos del cliente" })
      .closest("section");
    for (const texto of [
      "Ana Pérez",
      "1012345678",
      "3001234567",
      "ana@correo.com",
    ]) {
      expect(datos.textContent, texto).toContain(texto);
    }

    const tabla = within(
      screen.getByRole("table", { name: "Historial de mensualidades" })
    );
    const filas = tabla.getAllByRole("row");
    expect(filas).toHaveLength(3);
    const primera = within(filas[1])
      .getAllByRole("cell")
      .map((c) => c.textContent);
    expect(primera[0]).toBe("Semestral");
    expect(primera[1]).toBe("10 abr 2027");
    expect(primera[2]).toBe("9 oct 2027");
    expect(primera[3]).toBe("$350.000");
    expect(primera[4]).toContain("Vigente");
    expect(primera[5]).toBe("Última");
    const segunda = within(filas[2])
      .getAllByRole("cell")
      .map((c) => c.textContent);
    expect(segunda[0]).toBe("Mensual");
    expect(segunda[3]).toBe("$70.000");
    expect(segunda[4]).toContain("Por vencer");
    expect(segunda[5]).toBe("En curso");
  });

  it("pide una sola vez la ficha y su historial (una renovación anticipada se ve como «Última» y la actual «En curso»)", async () => {
    const ficha = fichaConHistorial();
    const { llamadas } = montarPanel({
      entrada: `/admin/clientes/${ficha.cliente.id}`,
      manejadores: { [claveFicha(ficha.cliente)]: respuestaFicha(ficha) },
    });
    await screen.findByRole("heading", { name: "Ana Pérez", level: 1 });
    expect(llamadasA(llamadas, claveFicha(ficha.cliente))).toHaveLength(1);
    expect(llamadas.filter((l) => l.method !== "GET")).toHaveLength(0);
  });

  it("una mensualidad anterior a la etapa 5 (sin modalidad) se muestra como tal, sin inventar un plan", async () => {
    const antigua = mensualidadApi({
      modalidad: null,
      modalidadNombre: null,
      duracionMeses: null,
      valor: 80000,
    });
    const cliente = clienteApi({ ultimaMensualidad: antigua });
    montarPanel({
      entrada: `/admin/clientes/${cliente.id}`,
      manejadores: {
        [claveFicha(cliente)]: respuestaFicha({ cliente, items: [antigua] }),
      },
    });
    await screen.findByRole("heading", { name: "Ana Pérez", level: 1 });
    const tabla = within(
      screen.getByRole("table", { name: "Historial de mensualidades" })
    );
    expect(tabla.getAllByRole("row")[1].textContent).toContain(
      "Anterior (sin modalidad)"
    );
    expect(tabla.getAllByRole("row")[1].textContent).toContain("$80.000");
  });

  it("deja claro que las mensualidades registradas no se modifican ni se borran", async () => {
    const ficha = fichaConHistorial();
    montarPanel({
      entrada: `/admin/clientes/${ficha.cliente.id}`,
      manejadores: { [claveFicha(ficha.cliente)]: respuestaFicha(ficha) },
    });
    await screen.findByRole("heading", { name: "Ana Pérez", level: 1 });
    expect(screen.getByText(/no se modifican ni se borran/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /eliminar|borrar/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /eliminar|borrar/i })).toBeNull();
  });

  it("un cliente sin mensualidades lo dice y ofrece registrar la primera", async () => {
    const cliente = clienteApi({ ultimaMensualidad: null });
    montarPanel({
      entrada: `/admin/clientes/${cliente.id}`,
      manejadores: {
        [claveFicha(cliente)]: respuestaFicha({ cliente, items: [] }),
      },
    });
    expect(await screen.findByText("Todavía no tiene mensualidades")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Registrar la primera" })
        .getAttribute("href")
    ).toBe(`/admin/mensualidades/nueva?cliente=${cliente.id}`);
    expect(screen.queryByRole("link", { name: /Renovar/ })).toBeNull();
  });

  it("las acciones llevan al flujo de registrar o renovar con este cliente ya elegido", async () => {
    const ficha = fichaConHistorial();
    montarPanel({
      entrada: `/admin/clientes/${ficha.cliente.id}`,
      manejadores: { [claveFicha(ficha.cliente)]: respuestaFicha(ficha) },
    });
    await screen.findByRole("heading", { name: "Ana Pérez", level: 1 });

    expect(
      screen
        .getByRole("link", { name: /Registrar mensualidad/ })
        .getAttribute("href")
    ).toBe(`/admin/mensualidades/nueva?cliente=${ficha.cliente.id}`);
    expect(screen.getByRole("link", { name: /Renovar/ }).getAttribute("href")).toBe(
      `/admin/mensualidades/nueva?cliente=${ficha.cliente.id}&tipo=renovacion`
    );
  });

  it("si el cliente no existe, lo dice, con la forma de volver a la lista", async () => {
    const id = "a".repeat(24);
    montarPanel({
      entrada: `/admin/clientes/${id}`,
      manejadores: {
        [`GET /api/admin/clientes/${id}/mensualidades`]: errorApi(
          404,
          "CLIENT_NOT_FOUND",
          "Cliente no encontrado."
        ),
      },
    });
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("Cliente no encontrado.");
    const principal = within(screen.getByRole("main"));
    expect(
      principal.getByRole("link", { name: /Clientes/ }).getAttribute("href")
    ).toBe("/admin/clientes");
  });

  it("un identificador mal formado en la URL se muestra como error de la API, sin romper la pantalla", async () => {
    montarPanel({
      entrada: "/admin/clientes/no-es-un-id",
      manejadores: {
        "GET /api/admin/clientes/no-es-un-id/mensualidades": errorApi(
          400,
          "INVALID_ID",
          "El identificador no es válido."
        ),
      },
    });
    expect((await screen.findByRole("alert")).textContent).toContain(
      "El identificador no es válido."
    );
  });

  it("mientras carga muestra «Cargando…»", async () => {
    const espera = diferida();
    const ficha = fichaConHistorial();
    montarPanel({
      entrada: `/admin/clientes/${ficha.cliente.id}`,
      manejadores: { [claveFicha(ficha.cliente)]: () => espera.promesa },
    });
    expect(await screen.findByText("Cargando el cliente…")).toBeTruthy();
    await act(async () => {
      espera.resolver(respuestaFicha(ficha));
    });
    expect(
      await screen.findByRole("heading", { name: "Ana Pérez", level: 1 })
    ).toBeTruthy();
  });
});

describe("Ficha del cliente: editar", () => {
  it("envía SOLO lo que cambió (el código no se puede cambiar) y avisa al terminar", async () => {
    const ficha = fichaConHistorial();
    let guardado = false;
    const { usuario, llamadas } = montarPanel({
      entrada: `/admin/clientes/${ficha.cliente.id}`,
      manejadores: {
        [claveFicha(ficha.cliente)]: () =>
          respuestaFicha(
            guardado
              ? {
                  ...ficha,
                  cliente: {
                    ...ficha.cliente,
                    nombre: "Ana María Pérez",
                    telefono: null,
                  },
                }
              : ficha
          ),
        [`PATCH /api/admin/clientes/${ficha.cliente.id}`]: () => {
          guardado = true;
          return ok({ cliente: ficha.cliente });
        },
      },
    });
    await screen.findByRole("heading", { name: "Ana Pérez", level: 1 });

    await usuario.click(screen.getByRole("button", { name: "Editar" }));
    expect(
      screen.getByText(/El código del cliente no se puede cambiar/)
    ).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: /código/i })).toBeNull();

    const nombre = screen.getByLabelText(/^Nombre completo/);
    expect(nombre.value).toBe("Ana Pérez");
    await usuario.clear(nombre);
    await usuario.type(nombre, "Ana María Pérez");
    await usuario.clear(screen.getByLabelText(/^Teléfono/));
    await usuario.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("Datos actualizados.")).toBeTruthy();
    const [patch] = llamadasA(
      llamadas,
      `PATCH /api/admin/clientes/${ficha.cliente.id}`
    );
    expect(patch.body).toEqual({ nombre: "Ana María Pérez", telefono: "" });
    // Vuelve a pedir la ficha: lo que se ve es lo que hay guardado.
    expect(
      await screen.findByRole("heading", { name: "Ana María Pérez", level: 1 })
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Guardar cambios" })).toBeNull();
  });

  it("sin cambios no envía nada y lo dice", async () => {
    const ficha = fichaConHistorial();
    const { usuario, llamadas } = montarPanel({
      entrada: `/admin/clientes/${ficha.cliente.id}`,
      manejadores: { [claveFicha(ficha.cliente)]: respuestaFicha(ficha) },
    });
    await screen.findByRole("heading", { name: "Ana Pérez", level: 1 });
    await usuario.click(screen.getByRole("button", { name: "Editar" }));
    await usuario.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("No hay cambios que guardar.")).toBeTruthy();
    expect(llamadas.filter((l) => l.method === "PATCH")).toHaveLength(0);
  });

  it("muestra los errores del servidor junto a su campo (documento repetido) y conserva lo escrito", async () => {
    const ficha = fichaConHistorial();
    const { usuario } = montarPanel({
      entrada: `/admin/clientes/${ficha.cliente.id}`,
      manejadores: {
        [claveFicha(ficha.cliente)]: respuestaFicha(ficha),
        [`PATCH /api/admin/clientes/${ficha.cliente.id}`]: errorApi(
          409,
          "DUPLICATE_KEY",
          "Ya existe un cliente con ese documento.",
          [
            {
              campo: "documento",
              mensaje: "Ya existe un cliente con ese documento.",
            },
          ]
        ),
      },
    });
    await screen.findByRole("heading", { name: "Ana Pérez", level: 1 });
    await usuario.click(screen.getByRole("button", { name: "Editar" }));
    const documento = screen.getByLabelText(/^Documento/);
    await usuario.clear(documento);
    await usuario.type(documento, "52001234");
    await usuario.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("Revisa los campos marcados.")).toBeTruthy();
    expect(
      screen.getByText("Ya existe un cliente con ese documento.", {
        selector: "p[id]",
      })
    ).toBeTruthy();
    expect(documento.getAttribute("aria-invalid")).toBe("true");
    expect(documento.value).toBe("52001234");
  });

  it("«Cancelar» descarta lo escrito sin enviar nada", async () => {
    const ficha = fichaConHistorial();
    const { usuario, llamadas } = montarPanel({
      entrada: `/admin/clientes/${ficha.cliente.id}`,
      manejadores: { [claveFicha(ficha.cliente)]: respuestaFicha(ficha) },
    });
    await screen.findByRole("heading", { name: "Ana Pérez", level: 1 });
    await usuario.click(screen.getByRole("button", { name: "Editar" }));
    await usuario.type(screen.getByLabelText(/^Nombre completo/), " Extra");
    await usuario.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("button", { name: "Guardar cambios" })).toBeNull();
    expect(screen.getAllByText("Ana Pérez").length).toBeGreaterThan(0);
    expect(llamadas.filter((l) => l.method === "PATCH")).toHaveLength(0);
  });
});

describe("Ficha del cliente: desactivar y reactivar (nunca borrar)", () => {
  it("desactivar pide confirmación: cancelar no envía nada; confirmar envía activo=false y recarga la ficha", async () => {
    const ficha = fichaConHistorial();
    let inactivo = false;
    const { usuario, llamadas } = montarPanel({
      entrada: `/admin/clientes/${ficha.cliente.id}`,
      manejadores: {
        [claveFicha(ficha.cliente)]: () =>
          respuestaFicha({
            ...ficha,
            cliente: { ...ficha.cliente, activo: !inactivo },
          }),
        [`PATCH /api/admin/clientes/${ficha.cliente.id}/estado`]: () => {
          inactivo = true;
          return ok({ cliente: { ...ficha.cliente, activo: false } });
        },
      },
    });
    await screen.findByRole("heading", { name: "Ana Pérez", level: 1 });

    await usuario.click(screen.getByRole("button", { name: "Desactivar cliente" }));
    const dialogo = screen.getByRole("alertdialog", {
      name: /¿Desactivar a Ana Pérez\?/,
    });
    expect(dialogo.textContent).toContain("Podrás reactivarlo cuando quieras");

    // Cancelar: no pasa nada.
    await usuario.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(llamadas.filter((l) => l.method === "PATCH")).toHaveLength(0);

    // Confirmar.
    await usuario.click(screen.getByRole("button", { name: "Desactivar cliente" }));
    await usuario.click(screen.getByRole("button", { name: "Sí, desactivar" }));

    expect(
      await screen.findByText("Cliente desactivado. Su historial se conserva.")
    ).toBeTruthy();
    const [patch] = llamadasA(
      llamadas,
      `PATCH /api/admin/clientes/${ficha.cliente.id}/estado`
    );
    expect(patch.body).toEqual({ activo: false });

    // La ficha recargada: inactivo, con su historial intacto y sin acciones de mensualidad.
    expect(
      await screen.findByRole("button", { name: "Reactivar cliente" })
    ).toBeTruthy();
    expect(
      screen.getByRole("table", { name: "Historial de mensualidades" })
    ).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: /Registrar mensualidad/ })
    ).toBeNull();
    expect(screen.queryByRole("link", { name: /Renovar/ })).toBeNull();
  });

  it("reactivar envía activo=true", async () => {
    const ficha = fichaConHistorial({ activo: false });
    const { usuario, llamadas } = montarPanel({
      entrada: `/admin/clientes/${ficha.cliente.id}`,
      manejadores: {
        [claveFicha(ficha.cliente)]: respuestaFicha(ficha),
        [`PATCH /api/admin/clientes/${ficha.cliente.id}/estado`]: ok({
          cliente: ficha.cliente,
        }),
      },
    });
    await screen.findByRole("heading", { name: "Ana Pérez", level: 1 });
    expect(
      screen.getByText(/está inactivo: no puede recibir mensualidades/)
    ).toBeTruthy();

    await usuario.click(screen.getByRole("button", { name: "Reactivar cliente" }));
    expect(await screen.findByText("Cliente reactivado.")).toBeTruthy();
    expect(
      llamadasA(llamadas, `PATCH /api/admin/clientes/${ficha.cliente.id}/estado`)[0]
        .body
    ).toEqual({
      activo: true,
    });
  });

  it("un doble clic en «Sí, desactivar» envía UNA sola solicitud", async () => {
    const ficha = fichaConHistorial();
    const espera = diferida();
    const { usuario, llamadas } = montarPanel({
      entrada: `/admin/clientes/${ficha.cliente.id}`,
      manejadores: {
        [claveFicha(ficha.cliente)]: respuestaFicha(ficha),
        [`PATCH /api/admin/clientes/${ficha.cliente.id}/estado`]: () =>
          espera.promesa,
      },
    });
    await screen.findByRole("heading", { name: "Ana Pérez", level: 1 });
    await usuario.click(screen.getByRole("button", { name: "Desactivar cliente" }));

    await usuario.dblClick(screen.getByRole("button", { name: "Sí, desactivar" }));
    expect(llamadas.filter((l) => l.method === "PATCH")).toHaveLength(1);

    await act(async () => {
      espera.resolver(ok({ cliente: ficha.cliente }));
    });
  });

  it("si falla, lo dice y no cambia nada", async () => {
    const ficha = fichaConHistorial();
    const { usuario } = montarPanel({
      entrada: `/admin/clientes/${ficha.cliente.id}`,
      manejadores: {
        [claveFicha(ficha.cliente)]: respuestaFicha(ficha),
        [`PATCH /api/admin/clientes/${ficha.cliente.id}/estado`]: errorApi(
          500,
          "INTERNAL_ERROR",
          "Error interno del servidor."
        ),
      },
    });
    await screen.findByRole("heading", { name: "Ana Pérez", level: 1 });
    await usuario.click(screen.getByRole("button", { name: "Desactivar cliente" }));
    await usuario.click(screen.getByRole("button", { name: "Sí, desactivar" }));

    const alertas = await screen.findAllByRole("alert");
    expect(
      alertas.some((a) => a.textContent.includes("Error interno del servidor."))
    ).toBe(true);
    expect(screen.getByRole("button", { name: "Desactivar cliente" })).toBeTruthy();
  });
});
