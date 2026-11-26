import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  clienteApi,
  errorApi,
  llamadasA,
  montarPanel,
  ok,
  rutaActual,
} from "@/admin/testing/panel";
import { diferida } from "@/test/fakeApi";

const CREAR = "POST /api/admin/clientes";
const lista = {
  "GET /api/admin/clientes": ok({
    items: [],
    paginacion: { pagina: 1, limite: 20, total: 0, totalPaginas: 1 },
  }),
};

const campo = (nombre) => screen.getByLabelText(new RegExp(`^${nombre}`));

async function rellenar(usuario, { nombre, documento, telefono, email } = {}) {
  if (nombre) await usuario.type(campo("Nombre completo"), nombre);
  if (documento) await usuario.type(campo("Documento"), documento);
  if (telefono) await usuario.type(campo("Teléfono"), telefono);
  if (email) await usuario.type(campo("Correo electrónico"), email);
}

describe("Nuevo cliente: formulario", () => {
  it("no tiene ningún campo para el código: lo genera el sistema", async () => {
    montarPanel({ entrada: "/admin/clientes/nuevo" });
    await screen.findByRole("heading", { name: "Nuevo cliente", level: 1 });

    expect(screen.queryByLabelText(/código/i)).toBeNull();
    const nombres = screen
      .getAllByRole("textbox")
      .map((c) => c.getAttribute("name"));
    expect(nombres).not.toContain("codigoCliente");
    expect(nombres).not.toContain("codigo");
    expect(screen.getByText(/El sistema genera su código/)).toBeTruthy();
  });

  it("sin nombre ni documento no envía nada: marca los dos campos y lleva el foco al primero", async () => {
    const { usuario, llamadas } = montarPanel({ entrada: "/admin/clientes/nuevo" });
    await screen.findByRole("heading", { name: "Nuevo cliente", level: 1 });

    await usuario.click(screen.getByRole("button", { name: "Registrar cliente" }));

    expect(await screen.findByText("Escribe el nombre del cliente.")).toBeTruthy();
    expect(screen.getByText("Escribe el documento del cliente.")).toBeTruthy();
    expect(campo("Nombre completo").getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(campo("Nombre completo"));
    expect(llamadasA(llamadas, CREAR)).toHaveLength(0);
  });

  it("un campo con error queda enlazado a su mensaje (accesible)", async () => {
    const { usuario } = montarPanel({ entrada: "/admin/clientes/nuevo" });
    await screen.findByRole("heading", { name: "Nuevo cliente", level: 1 });
    await usuario.click(screen.getByRole("button", { name: "Registrar cliente" }));

    const nombre = campo("Nombre completo");
    const idError = nombre.getAttribute("aria-describedby");
    expect(document.getElementById(idError).textContent).toBe(
      "Escribe el nombre del cliente."
    );
  });
});

describe("Nuevo cliente: envío", () => {
  it("envía solo lo escrito (sin espacios sobrantes ni opcionales vacíos) y muestra el código generado por el backend", async () => {
    const creado = clienteApi({
      nombre: "María Pérez",
      documento: "1012345678",
      codigoCliente: "FGK7M3P9XQ2R",
    });
    const { usuario, llamadas } = montarPanel({
      entrada: "/admin/clientes/nuevo",
      manejadores: { [CREAR]: ok({ cliente: creado }, { status: 201 }) },
    });
    await screen.findByRole("heading", { name: "Nuevo cliente", level: 1 });

    await rellenar(usuario, {
      nombre: "  María Pérez ",
      documento: " 1012345678 ",
    });
    await usuario.click(screen.getByRole("button", { name: "Registrar cliente" }));

    expect(
      await screen.findByRole("heading", { name: "Cliente registrado", level: 1 })
    ).toBeTruthy();
    const [llamada] = llamadasA(llamadas, CREAR);
    expect(llamada.body).toEqual({
      nombre: "María Pérez",
      documento: "1012345678",
    });
    expect(Object.keys(llamada.body)).not.toContain("codigoCliente");
    expect(Object.keys(llamada.body)).not.toContain("activo");

    // El código es el que devolvió el backend, con guiones, para copiar.
    expect(screen.getByText("FG-K7M3P-9XQ2R")).toBeTruthy();
    expect(screen.getByText(/María Pérez ya es cliente del gimnasio/)).toBeTruthy();
  });

  it("incluye el teléfono y el correo cuando se escriben", async () => {
    const { usuario, llamadas } = montarPanel({
      entrada: "/admin/clientes/nuevo",
      manejadores: { [CREAR]: ok({ cliente: clienteApi() }, { status: 201 }) },
    });
    await screen.findByRole("heading", { name: "Nuevo cliente", level: 1 });

    await rellenar(usuario, {
      nombre: "Ana Pérez",
      documento: "1012345678",
      telefono: "300 123 4567",
      email: "ana@correo.com",
    });
    await usuario.click(screen.getByRole("button", { name: "Registrar cliente" }));

    await screen.findByRole("heading", { name: "Cliente registrado", level: 1 });
    expect(llamadasA(llamadas, CREAR)[0].body).toEqual({
      nombre: "Ana Pérez",
      documento: "1012345678",
      telefono: "300 123 4567",
      email: "ana@correo.com",
    });
  });

  it("explica cómo consultará su mensualidad, o que sin teléfono no podrá", async () => {
    for (const [telefono, esperado] of [
      ["3001234567", /los últimos 4 dígitos de su teléfono/],
      [null, /No registraste su teléfono: agrégalo en su ficha/],
    ]) {
      const { usuario, unmount } = montarPanel({
        entrada: "/admin/clientes/nuevo",
        manejadores: {
          [CREAR]: ok({ cliente: clienteApi({ telefono }) }, { status: 201 }),
        },
      });
      await screen.findByRole("heading", { name: "Nuevo cliente", level: 1 });
      await rellenar(usuario, {
        nombre: "Ana Pérez",
        documento: "1012345678",
      });
      await usuario.click(
        screen.getByRole("button", { name: "Registrar cliente" })
      );

      await screen.findByRole("heading", { name: "Cliente registrado", level: 1 });
      expect(document.body.textContent).toMatch(esperado);
      unmount();
    }
  });

  it("el código se puede copiar con un botón", async () => {
    const { usuario } = montarPanel({
      entrada: "/admin/clientes/nuevo",
      manejadores: {
        [CREAR]: ok(
          { cliente: clienteApi({ codigoCliente: "FGK7M3P9XQ2R" }) },
          { status: 201 }
        ),
      },
    });
    await screen.findByRole("heading", { name: "Nuevo cliente", level: 1 });
    await rellenar(usuario, { nombre: "Ana Pérez", documento: "1012345678" });
    await usuario.click(screen.getByRole("button", { name: "Registrar cliente" }));
    await screen.findByRole("heading", { name: "Cliente registrado", level: 1 });

    await usuario.click(
      screen.getByRole("button", { name: /Copiar el código FG-K7M3P-9XQ2R/ })
    );
    expect(await navigator.clipboard.readText()).toBe("FG-K7M3P-9XQ2R");
    expect(screen.getByText("Copiado")).toBeTruthy();
  });

  it("tras registrar ofrece registrar su mensualidad, ver su ficha o registrar otro", async () => {
    const creado = clienteApi();
    const { usuario } = montarPanel({
      entrada: "/admin/clientes/nuevo",
      manejadores: { [CREAR]: ok({ cliente: creado }, { status: 201 }) },
    });
    await screen.findByRole("heading", { name: "Nuevo cliente", level: 1 });
    await rellenar(usuario, { nombre: "Ana Pérez", documento: "1012345678" });
    await usuario.click(screen.getByRole("button", { name: "Registrar cliente" }));
    await screen.findByRole("heading", { name: "Cliente registrado", level: 1 });

    expect(
      screen
        .getByRole("link", { name: /Registrar su mensualidad/ })
        .getAttribute("href")
    ).toBe(`/admin/mensualidades/nueva?cliente=${creado.id}`);
    expect(
      screen.getByRole("link", { name: "Ver cliente" }).getAttribute("href")
    ).toBe(`/admin/clientes/${creado.id}`);

    await usuario.click(
      screen.getByRole("button", { name: "Registrar otro cliente" })
    );
    expect(
      await screen.findByRole("heading", { name: "Nuevo cliente", level: 1 })
    ).toBeTruthy();
    expect(campo("Nombre completo").value).toBe("");
    expect(campo("Documento").value).toBe("");
  });

  it("un doble clic (o dos Intro) envía UNA sola solicitud", async () => {
    const espera = diferida();
    const { usuario, llamadas } = montarPanel({
      entrada: "/admin/clientes/nuevo",
      manejadores: { [CREAR]: () => espera.promesa },
    });
    await screen.findByRole("heading", { name: "Nuevo cliente", level: 1 });
    await rellenar(usuario, { nombre: "Ana Pérez", documento: "1012345678" });

    const boton = screen.getByRole("button", { name: "Registrar cliente" });
    await usuario.dblClick(boton);
    await usuario.type(campo("Documento"), "{Enter}{Enter}");

    expect(llamadasA(llamadas, CREAR)).toHaveLength(1);
    const ocupado = screen.getByRole("button", { name: /Registrando…/ });
    expect(ocupado.hasAttribute("disabled")).toBe(true);
    expect(ocupado.closest("form").getAttribute("aria-busy")).toBe("true");
    expect(screen.getByText("Registrando el cliente…")).toBeTruthy();

    await act(async () => {
      espera.resolver(ok({ cliente: clienteApi() }, { status: 201 }));
    });
    await screen.findByRole("heading", { name: "Cliente registrado", level: 1 });
    expect(llamadasA(llamadas, CREAR)).toHaveLength(1);
  });
});

describe("Nuevo cliente: errores del servidor", () => {
  it("muestra cada problema junto a su campo y no pierde lo escrito", async () => {
    const { usuario } = montarPanel({
      entrada: "/admin/clientes/nuevo",
      manejadores: {
        [CREAR]: errorApi(
          422,
          "VALIDATION_ERROR",
          "Los datos enviados no son válidos.",
          [
            {
              campo: "documento",
              mensaje:
                "El documento debe tener entre 5 y 20 caracteres y contener solo letras y números.",
            },
            { campo: "email", mensaje: "El correo electrónico no es válido." },
          ]
        ),
      },
    });
    await screen.findByRole("heading", { name: "Nuevo cliente", level: 1 });
    await rellenar(usuario, {
      nombre: "Ana Pérez",
      documento: "12",
      email: "no-es-un-correo",
    });
    await usuario.click(screen.getByRole("button", { name: "Registrar cliente" }));

    expect(await screen.findByText("Revisa los campos marcados.")).toBeTruthy();
    expect(screen.getByText(/entre 5 y 20 caracteres/)).toBeTruthy();
    expect(screen.getByText("El correo electrónico no es válido.")).toBeTruthy();
    expect(campo("Documento").getAttribute("aria-invalid")).toBe("true");
    expect(campo("Nombre completo").value).toBe("Ana Pérez"); // lo escrito se conserva
    expect(
      screen.queryByRole("heading", { name: "Cliente registrado" })
    ).toBeNull();
  });

  it("un documento repetido (409) muestra el mensaje del servidor y no registra nada", async () => {
    const { usuario } = montarPanel({
      entrada: "/admin/clientes/nuevo",
      manejadores: {
        [CREAR]: errorApi(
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
    await screen.findByRole("heading", { name: "Nuevo cliente", level: 1 });
    await rellenar(usuario, { nombre: "Ana Pérez", documento: "1012345678" });
    await usuario.click(screen.getByRole("button", { name: "Registrar cliente" }));

    expect(
      await screen.findByText("Ya existe un cliente con ese documento.", {
        selector: "p[id]",
      })
    ).toBeTruthy();
    expect(
      screen
        .getByRole("button", { name: "Registrar cliente" })
        .hasAttribute("disabled")
    ).toBe(false);
  });

  it("un fallo de red se explica y deja volver a intentarlo", async () => {
    let intento = 0;
    const { usuario } = montarPanel({
      entrada: "/admin/clientes/nuevo",
      manejadores: {
        [CREAR]: () => {
          if (++intento === 1) throw new TypeError("Failed to fetch");
          return ok({ cliente: clienteApi() }, { status: 201 });
        },
      },
    });
    await screen.findByRole("heading", { name: "Nuevo cliente", level: 1 });
    await rellenar(usuario, { nombre: "Ana Pérez", documento: "1012345678" });
    await usuario.click(screen.getByRole("button", { name: "Registrar cliente" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("No se pudo conectar con el servidor");
    expect(alerta.textContent).not.toMatch(/TypeError|fetch/i);

    await usuario.click(screen.getByRole("button", { name: "Registrar cliente" }));
    expect(
      await screen.findByRole("heading", { name: "Cliente registrado", level: 1 })
    ).toBeTruthy();
  });

  it("«Cancelar» vuelve a la lista de clientes", async () => {
    const { usuario } = montarPanel({
      entrada: "/admin/clientes/nuevo",
      manejadores: lista,
    });
    await screen.findByRole("heading", { name: "Nuevo cliente", level: 1 });
    await usuario.click(screen.getByRole("link", { name: "Cancelar" }));
    expect(rutaActual(screen)).toBe("/admin/clientes");
    expect(
      within(await screen.findByRole("main")).getByRole("heading", {
        name: "Clientes",
        level: 1,
      })
    ).toBeTruthy();
  });
});
