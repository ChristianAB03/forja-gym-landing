import { act, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  clienteApi,
  errorApi,
  listaDeClientes,
  llamadasA,
  mensualidadApi,
  montarPanel,
  ok,
  respuestaTarifas,
  rutaActual,
  TARIFAS,
} from "@/admin/testing/panel";
import { diferida } from "@/test/fakeApi";

const PREVIA = "POST /api/admin/mensualidades/previsualizar";
const REGISTRAR = "POST /api/admin/mensualidades";
const RENOVAR = "POST /api/admin/mensualidades/renovar";

/** Un cliente con una mensualidad vigente (puede renovar) y su ficha tal como la da la API. */
function conHistorial(extra = {}) {
  const vigente = mensualidadApi({
    fechaInicio: "2027-03-10",
    fechaVencimiento: "2027-04-09",
    estado: "vigente",
    diasRestantes: 30,
  });
  const cliente = clienteApi({
    nombre: "Ana Pérez",
    ultimaMensualidad: vigente,
    ...extra,
  });
  return { cliente, items: [vigente] };
}
const sinHistorial = (extra = {}) => {
  const cliente = clienteApi({
    nombre: "Ana Pérez",
    ultimaMensualidad: null,
    ...extra,
  });
  return { cliente, items: [] };
};
const claveFicha = (cliente) =>
  `GET /api/admin/clientes/${cliente.id}/mensualidades`;

/** La vista previa que calcularía el backend para lo que pida el cuerpo. */
function vistaPrevia(cliente, cuerpo, extra = {}) {
  const tarifa = TARIFAS.find((t) => t.modalidad === cuerpo.modalidad);
  const renovacion = cuerpo.tipo === "renovacion";
  return {
    tipo: cuerpo.tipo,
    cliente: {
      id: cliente.id,
      nombre: cliente.nombre,
      codigoCliente: cliente.codigoCliente,
      activo: cliente.activo,
    },
    tarifa,
    periodo: {
      fechaInicio: cuerpo.fechaInicio ?? (renovacion ? "2027-04-10" : "2027-03-10"),
      fechaVencimiento: renovacion ? "2027-10-09" : "2027-09-09",
      duracionMeses: tarifa.duracionMeses,
    },
    valor: tarifa.valor,
    inicioCalculado: cuerpo.fechaInicio === undefined,
    inicioEnElFuturo: renovacion,
    situacionPrevia: renovacion ? "vigente" : "sin_mensualidades",
    estadoResultante: "vigente",
    mensualidadPrevia: renovacion
      ? mensualidadApi({ fechaVencimiento: "2027-04-09", diasRestantes: 30 })
      : null,
    ...extra,
  };
}

const respuestaPrevia = (cliente, extra) => (llamada) =>
  ok({ vistaPrevia: vistaPrevia(cliente, llamada.body, extra) });

const resultado = (cliente, tipo, cuerpo, extra = {}) =>
  ok(
    {
      tipo,
      cliente: {
        id: cliente.id,
        nombre: cliente.nombre,
        codigoCliente: cliente.codigoCliente,
        activo: true,
      },
      situacionPrevia: tipo === "renovacion" ? "vigente" : "sin_mensualidades",
      mensualidad: mensualidadApi({
        clienteId: cliente.id,
        modalidad: cuerpo.modalidad,
        modalidadNombre: TARIFAS.find((t) => t.modalidad === cuerpo.modalidad)
          .nombre,
        fechaInicio: cuerpo.fechaInicio,
        fechaVencimiento: "2027-10-09",
        valor: TARIFAS.find((t) => t.modalidad === cuerpo.modalidad).valor,
        ...extra,
      }),
    },
    { status: 201 }
  );

const plan = (nombre) => screen.getByRole("radio", { name: new RegExp(nombre) });

describe("Registrar o renovar: elegir el plan", () => {
  it("con el cliente ya elegido muestra las tres tarifas que da el BACKEND (ninguna escrita en la pantalla)", async () => {
    const ficha = conHistorial();
    montarPanel({
      entrada: `/admin/mensualidades/nueva?cliente=${ficha.cliente.id}&tipo=renovacion`,
      manejadores: {
        "GET /api/admin/tarifas": respuestaTarifas(),
        [claveFicha(ficha.cliente)]: ok(ficha),
      },
    });

    expect(
      await screen.findByRole("heading", { name: "Renovar mensualidad", level: 1 })
    ).toBeTruthy();
    await screen.findByText("Ana Pérez", { selector: "p" });
    await screen.findByRole("radio", { name: /Mensual/ });

    const grupo = screen.getByRole("group", { name: "Modalidad" });
    expect(within(grupo).getAllByRole("radio")).toHaveLength(3);
    expect(plan("Mensual").closest("label").textContent).toContain("$70.000");
    expect(plan("Semestral").closest("label").textContent).toContain("6 meses");
    expect(plan("Semestral").closest("label").textContent).toContain("$350.000");
    expect(plan("Anual").closest("label").textContent).toContain("$700.000");
    expect(plan("Semestral").closest("label").textContent).not.toContain("420");
  });

  it("no calcula nada hasta que se elige un plan: no hay vista previa ni botón de confirmar", async () => {
    const ficha = conHistorial();
    const { llamadas } = montarPanel({
      entrada: `/admin/mensualidades/nueva?cliente=${ficha.cliente.id}`,
      manejadores: {
        "GET /api/admin/tarifas": respuestaTarifas(),
        [claveFicha(ficha.cliente)]: ok(ficha),
      },
    });
    await screen.findByRole("radio", { name: /Mensual/ });

    expect(screen.queryByRole("button", { name: /Confirmar/ })).toBeNull();
    expect(llamadasA(llamadas, PREVIA)).toHaveLength(0);
  });

  it("un cliente CON historial puede registrar o renovar (renovar por defecto); sin historial solo registrar", async () => {
    const con = conHistorial();
    montarPanel({
      entrada: `/admin/mensualidades/nueva?cliente=${con.cliente.id}`,
      manejadores: {
        "GET /api/admin/tarifas": respuestaTarifas(),
        [claveFicha(con.cliente)]: ok(con),
      },
    });
    await screen.findByRole("radio", { name: /Mensual/ });
    expect(screen.getByRole("radio", { name: /Renovar/ }).checked).toBe(true);
    expect(screen.getByRole("radio", { name: /Registrar/ })).toBeTruthy();
    expect(screen.queryByLabelText("Fecha de inicio (opcional)")).toBeNull(); // al renovar la fecha la fija el sistema
  });

  it("un cliente SIN historial solo puede registrar: no se ofrece renovar", async () => {
    const sin = sinHistorial();
    montarPanel({
      entrada: `/admin/mensualidades/nueva?cliente=${sin.cliente.id}&tipo=renovacion`,
      manejadores: {
        "GET /api/admin/tarifas": respuestaTarifas(),
        [claveFicha(sin.cliente)]: ok(sin),
      },
    });
    expect(
      await screen.findByRole("heading", {
        name: "Registrar mensualidad",
        level: 1,
      })
    ).toBeTruthy();
    await screen.findByRole("radio", { name: /Mensual/ });
    expect(screen.queryByRole("radio", { name: /Renovar/ })).toBeNull();
    expect(screen.getByLabelText("Fecha de inicio (opcional)")).toBeTruthy();
  });

  it("un cliente inactivo no puede recibir mensualidades: avisa y no ofrece planes", async () => {
    const inactivo = conHistorial({ activo: false });
    montarPanel({
      entrada: `/admin/mensualidades/nueva?cliente=${inactivo.cliente.id}`,
      manejadores: {
        "GET /api/admin/tarifas": respuestaTarifas(),
        [claveFicha(inactivo.cliente)]: ok(inactivo),
      },
    });
    const aviso = await screen.findByText(
      /está inactivo y no puede recibir mensualidades/
    );
    expect(
      within(aviso)
        .getByRole("link", { name: /Reactívalo desde su ficha/ })
        .getAttribute("href")
    ).toBe(`/admin/clientes/${inactivo.cliente.id}`);
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("button", { name: /Confirmar/ })).toBeNull();
  });

  it("si no se pueden cargar las tarifas lo dice y permite reintentar", async () => {
    const ficha = conHistorial();
    let intento = 0;
    const { usuario } = montarPanel({
      entrada: `/admin/mensualidades/nueva?cliente=${ficha.cliente.id}`,
      manejadores: {
        "GET /api/admin/tarifas": () =>
          ++intento === 1
            ? errorApi(500, "INTERNAL_ERROR", "Error interno del servidor.")
            : respuestaTarifas(),
        [claveFicha(ficha.cliente)]: ok(ficha),
      },
    });
    expect(
      (await screen.findByText("No se pudieron cargar las tarifas")).closest(
        "[role=alert]"
      )
    ).toBeTruthy();
    await usuario.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByRole("radio", { name: /Anual/ })).toBeTruthy();
  });
});

describe("Registrar o renovar: vista previa y confirmación", () => {
  it("RENOVAR: pide la vista previa SIN valor ni fechas de vencimiento, la muestra y, al confirmar, envía solo clienteId, modalidad y la fecha de inicio vista", async () => {
    const ficha = conHistorial();
    const { usuario, llamadas } = montarPanel({
      entrada: `/admin/mensualidades/nueva?cliente=${ficha.cliente.id}&tipo=renovacion`,
      manejadores: {
        "GET /api/admin/tarifas": respuestaTarifas(),
        [claveFicha(ficha.cliente)]: ok(ficha),
        [PREVIA]: respuestaPrevia(ficha.cliente),
        [RENOVAR]: (llamada) =>
          resultado(ficha.cliente, "renovacion", llamada.body),
      },
    });
    await screen.findByRole("radio", { name: /Semestral/ });

    await usuario.click(plan("Semestral"));

    // 1) La vista previa que se pide: el cliente, el plan y el tipo. NADA de precio.
    const pregunta = await screen.findByText("Revisa antes de confirmar");
    expect(pregunta).toBeTruthy();
    const [previa] = llamadasA(llamadas, PREVIA);
    expect(previa.body).toEqual({
      clienteId: ficha.cliente.id,
      modalidad: "semestral",
      tipo: "renovacion",
    });

    // 2) Lo que se muestra lo calculó el backend.
    const panel = pregunta.closest("div");
    expect(panel.textContent).toContain("Semestral · 6 meses");
    expect(panel.textContent).toContain("$350.000");
    expect(panel.textContent).toContain("10 abr 2027");
    expect(panel.textContent).toContain("9 oct 2027");
    expect(panel.textContent).toContain(
      "La anterior sigue en curso: la nueva empieza el día siguiente a su vencimiento."
    );
    expect(panel.textContent).toContain("Todavía no ha empezado.");
    expect(panel.textContent).toContain("Con una mensualidad vigente");

    // 3) Al confirmar solo viajan tres datos; el precio y el vencimiento NO.
    await usuario.click(
      screen.getByRole("button", { name: "Confirmar y renovar la mensualidad" })
    );
    expect(
      await screen.findByRole("heading", { name: "Mensualidad renovada", level: 1 })
    ).toBeTruthy();
    const [envio] = llamadasA(llamadas, RENOVAR);
    expect(envio.body).toEqual({
      clienteId: ficha.cliente.id,
      modalidad: "semestral",
      fechaInicio: "2027-04-10",
    });
    expect(Object.keys(envio.body).sort()).toEqual([
      "clienteId",
      "fechaInicio",
      "modalidad",
    ]);
    expect(JSON.stringify(envio.body)).not.toMatch(
      /valor|vencimiento|350000|duracion|secuencia|estado/i
    );
    expect(llamadasA(llamadas, REGISTRAR)).toHaveLength(0);
  });

  it("al terminar muestra el resumen de lo registrado y los siguientes pasos", async () => {
    const ficha = conHistorial();
    const { usuario } = montarPanel({
      entrada: `/admin/mensualidades/nueva?cliente=${ficha.cliente.id}&tipo=renovacion`,
      manejadores: {
        "GET /api/admin/tarifas": respuestaTarifas(),
        [claveFicha(ficha.cliente)]: ok(ficha),
        [PREVIA]: respuestaPrevia(ficha.cliente),
        [RENOVAR]: (llamada) =>
          resultado(ficha.cliente, "renovacion", llamada.body),
      },
    });
    await screen.findByRole("radio", { name: /Anual/ });
    await usuario.click(plan("Anual"));
    await usuario.click(
      await screen.findByRole("button", {
        name: "Confirmar y renovar la mensualidad",
      })
    );

    const resumen = (
      await screen.findByText(/Mensualidad renovada para Ana Pérez/)
    ).closest("section");
    expect(resumen.textContent).toContain("Anual");
    expect(resumen.textContent).toContain("$700.000");
    expect(resumen.textContent).toContain("10 abr 2027 → 9 oct 2027");
    expect(
      within(resumen)
        .getByRole("link", { name: "Ver cliente" })
        .getAttribute("href")
    ).toBe(`/admin/clientes/${ficha.cliente.id}`);
    expect(
      within(resumen)
        .getByRole("link", { name: "Ver mensualidades" })
        .getAttribute("href")
    ).toBe("/admin/mensualidades");
    expect(
      within(resumen).getByRole("button", { name: "Registrar otra" })
    ).toBeTruthy();
  });

  it("REGISTRAR con fecha de inicio propia: la incluye en la vista previa y la confirma por /mensualidades", async () => {
    const sin = sinHistorial();
    const { usuario, llamadas } = montarPanel({
      entrada: `/admin/mensualidades/nueva?cliente=${sin.cliente.id}`,
      manejadores: {
        "GET /api/admin/tarifas": respuestaTarifas(),
        [claveFicha(sin.cliente)]: ok(sin),
        [PREVIA]: respuestaPrevia(sin.cliente),
        [REGISTRAR]: (llamada) => resultado(sin.cliente, "registro", llamada.body),
      },
    });
    await screen.findByRole("radio", { name: /Mensual/ });

    await usuario.click(plan("Mensual"));
    await screen.findByText("Revisa antes de confirmar");
    expect(llamadasA(llamadas, PREVIA)[0].body).toEqual({
      clienteId: sin.cliente.id,
      modalidad: "mensual",
      tipo: "registro",
    });

    await usuario.type(
      screen.getByLabelText("Fecha de inicio (opcional)"),
      "2027-05-15"
    );
    await waitFor(() => expect(llamadasA(llamadas, PREVIA)).toHaveLength(2));
    expect(llamadasA(llamadas, PREVIA)[1].body).toEqual({
      clienteId: sin.cliente.id,
      modalidad: "mensual",
      tipo: "registro",
      fechaInicio: "2027-05-15",
    });
    expect(await screen.findByText("Fecha de inicio elegida por ti.")).toBeTruthy();

    await usuario.click(
      screen.getByRole("button", { name: "Confirmar y registrar la mensualidad" })
    );
    expect(
      await screen.findByRole("heading", {
        name: "Mensualidad registrada",
        level: 1,
      })
    ).toBeTruthy();
    const [envio] = llamadasA(llamadas, REGISTRAR);
    expect(envio.body).toEqual({
      clienteId: sin.cliente.id,
      modalidad: "mensual",
      fechaInicio: "2027-05-15",
    });
    expect(llamadasA(llamadas, RENOVAR)).toHaveLength(0);
  });

  it("cambiar de plan recalcula la vista previa con el plan nuevo", async () => {
    const ficha = conHistorial();
    const { usuario, llamadas } = montarPanel({
      entrada: `/admin/mensualidades/nueva?cliente=${ficha.cliente.id}&tipo=renovacion`,
      manejadores: {
        "GET /api/admin/tarifas": respuestaTarifas(),
        [claveFicha(ficha.cliente)]: ok(ficha),
        [PREVIA]: respuestaPrevia(ficha.cliente),
      },
    });
    await screen.findByRole("radio", { name: /Mensual/ });
    await usuario.click(plan("Mensual"));
    await screen.findByText("$70.000", { selector: "dd" });

    await usuario.click(plan("Anual"));
    await screen.findByText("$700.000", { selector: "dd" });
    expect(screen.queryByText("$70.000", { selector: "dd" })).toBeNull();
    expect(llamadasA(llamadas, PREVIA).map((l) => l.body.modalidad)).toEqual([
      "mensual",
      "anual",
    ]);
  });

  it("cambiar entre registrar y renovar pide otra vista previa del otro tipo", async () => {
    const ficha = conHistorial();
    const { usuario, llamadas } = montarPanel({
      entrada: `/admin/mensualidades/nueva?cliente=${ficha.cliente.id}&tipo=renovacion`,
      manejadores: {
        "GET /api/admin/tarifas": respuestaTarifas(),
        [claveFicha(ficha.cliente)]: ok(ficha),
        [PREVIA]: respuestaPrevia(ficha.cliente),
      },
    });
    await screen.findByRole("radio", { name: /Mensual/ });
    await usuario.click(plan("Mensual"));
    await screen.findByText("Revisa antes de confirmar");

    await usuario.click(screen.getByRole("radio", { name: /Registrar/ }));
    await waitFor(() => expect(llamadasA(llamadas, PREVIA)).toHaveLength(2));
    expect(llamadasA(llamadas, PREVIA)[1].body.tipo).toBe("registro");
    expect(screen.getByLabelText("Fecha de inicio (opcional)")).toBeTruthy();
  });

  it("mientras se calcula la vista previa no se puede confirmar", async () => {
    const ficha = conHistorial();
    const espera = diferida();
    const { usuario } = montarPanel({
      entrada: `/admin/mensualidades/nueva?cliente=${ficha.cliente.id}&tipo=renovacion`,
      manejadores: {
        "GET /api/admin/tarifas": respuestaTarifas(),
        [claveFicha(ficha.cliente)]: ok(ficha),
        [PREVIA]: () => espera.promesa,
      },
    });
    await screen.findByRole("radio", { name: /Mensual/ });
    await usuario.click(plan("Mensual"));

    expect(
      await screen.findByText("Calculando el período y el valor…")
    ).toBeTruthy();
    expect(
      screen
        .getByRole("button", { name: "Confirmar y renovar la mensualidad" })
        .hasAttribute("disabled")
    ).toBe(true);

    await act(async () => {
      espera.resolver(
        ok({
          vistaPrevia: vistaPrevia(ficha.cliente, {
            modalidad: "mensual",
            tipo: "renovacion",
          }),
        })
      );
    });
    expect(
      screen
        .getByRole("button", { name: "Confirmar y renovar la mensualidad" })
        .hasAttribute("disabled")
    ).toBe(false);
  });

  it("un error de la vista previa (p. ej. períodos superpuestos) se muestra y no deja confirmar", async () => {
    const sin = sinHistorial();
    const { usuario } = montarPanel({
      entrada: `/admin/mensualidades/nueva?cliente=${sin.cliente.id}`,
      manejadores: {
        "GET /api/admin/tarifas": respuestaTarifas(),
        [claveFicha(sin.cliente)]: ok(sin),
        [PREVIA]: errorApi(
          409,
          "MEMBERSHIP_OVERLAP",
          "El período se superpone con otra mensualidad del cliente."
        ),
      },
    });
    await screen.findByRole("radio", { name: /Mensual/ });
    await usuario.click(plan("Mensual"));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("No se pudo calcular la mensualidad");
    expect(alerta.textContent).toContain(
      "El período se superpone con otra mensualidad del cliente."
    );
    expect(
      screen
        .getByRole("button", { name: "Confirmar y registrar la mensualidad" })
        .hasAttribute("disabled")
    ).toBe(true);
  });
});

describe("Registrar o renovar: protecciones al confirmar", () => {
  async function prepararRenovacion(manejadoresExtra = {}) {
    const ficha = conHistorial();
    const montaje = montarPanel({
      entrada: `/admin/mensualidades/nueva?cliente=${ficha.cliente.id}&tipo=renovacion`,
      manejadores: {
        "GET /api/admin/tarifas": respuestaTarifas(),
        [claveFicha(ficha.cliente)]: ok(ficha),
        [PREVIA]: respuestaPrevia(ficha.cliente),
        ...manejadoresExtra,
      },
    });
    await screen.findByRole("radio", { name: /Mensual/ });
    await montaje.usuario.click(plan("Mensual"));
    await screen.findByRole("button", {
      name: "Confirmar y renovar la mensualidad",
    });
    await screen.findByText("Revisa antes de confirmar");
    return { ficha, ...montaje };
  }

  it("un doble clic en «Confirmar» envía UNA sola renovación (no cobra dos veces)", async () => {
    const espera = diferida();
    const { ficha, usuario, llamadas } = await prepararRenovacion({
      [RENOVAR]: () => espera.promesa,
    });

    await usuario.dblClick(
      screen.getByRole("button", { name: "Confirmar y renovar la mensualidad" })
    );

    expect(llamadasA(llamadas, RENOVAR)).toHaveLength(1);
    const ocupado = screen.getByRole("button", { name: /Guardando…/ });
    expect(ocupado.hasAttribute("disabled")).toBe(true);
    expect(screen.getByText("Guardando la mensualidad…")).toBeTruthy();

    await act(async () => {
      espera.resolver(
        resultado(ficha.cliente, "renovacion", {
          modalidad: "mensual",
          fechaInicio: "2027-04-10",
        })
      );
    });
    await screen.findByRole("heading", { name: "Mensualidad renovada", level: 1 });
    expect(llamadasA(llamadas, RENOVAR)).toHaveLength(1);
  });

  it("si otra persona renovó mientras tanto (409), avisa, no registra nada y ofrece actualizar la vista previa", async () => {
    const { usuario, llamadas } = await prepararRenovacion({
      [RENOVAR]: errorApi(
        409,
        "RENEWAL_OUTDATED",
        "La situación del cliente cambió desde que revisaste la renovación. Revisa el nuevo período y confirma de nuevo.",
        [
          {
            campo: "fechaInicio",
            mensaje: "Ahora la renovación empezaría el 2027-05-10.",
          },
        ]
      ),
    });

    await usuario.click(
      screen.getByRole("button", { name: "Confirmar y renovar la mensualidad" })
    );
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("La situación del cliente cambió");
    expect(
      screen.queryByRole("heading", { name: "Mensualidad renovada" })
    ).toBeNull();

    await usuario.click(
      screen.getByRole("button", { name: "Actualizar la vista previa" })
    );
    await waitFor(() => expect(llamadasA(llamadas, PREVIA)).toHaveLength(2));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("un conflicto de concurrencia (409) sugiere revisar el historial y tampoco registra nada", async () => {
    const { usuario } = await prepararRenovacion({
      [RENOVAR]: errorApi(
        409,
        "MEMBERSHIP_CONFLICT",
        "Otra operación registró una mensualidad de este cliente al mismo tiempo. Revisa su historial antes de volver a intentarlo."
      ),
    });
    await usuario.click(
      screen.getByRole("button", { name: "Confirmar y renovar la mensualidad" })
    );

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("Revisa su historial");
    expect(
      screen.getByRole("button", { name: "Actualizar la vista previa" })
    ).toBeTruthy();
  });

  it("otros errores (p. ej. el servidor) se muestran sin detalles técnicos y sin ofrecer «actualizar»", async () => {
    const { usuario } = await prepararRenovacion({
      [RENOVAR]: errorApi(500, "INTERNAL_ERROR", "Error interno del servidor."),
    });
    await usuario.click(
      screen.getByRole("button", { name: "Confirmar y renovar la mensualidad" })
    );

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toBe("Error interno del servidor.");
    expect(
      screen.queryByRole("button", { name: "Actualizar la vista previa" })
    ).toBeNull();
    // El botón vuelve a estar disponible para reintentar.
    expect(
      screen
        .getByRole("button", { name: "Confirmar y renovar la mensualidad" })
        .hasAttribute("disabled")
    ).toBe(false);
  });

  it("un error de red al confirmar se explica y no marca la mensualidad como registrada", async () => {
    const { usuario } = await prepararRenovacion({
      [RENOVAR]: () => {
        throw new TypeError("Failed to fetch");
      },
    });
    await usuario.click(
      screen.getByRole("button", { name: "Confirmar y renovar la mensualidad" })
    );

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("No se pudo conectar con el servidor");
    expect(
      screen.queryByRole("heading", { name: "Mensualidad renovada" })
    ).toBeNull();
  });
});

describe("Registrar o renovar: buscar al cliente", () => {
  const CLIENTES = "GET /api/admin/clientes";

  it("sin cliente elegido ofrece buscarlo (solo activos) y no consulta con menos de 2 caracteres", async () => {
    const { usuario, llamadas } = montarPanel({
      entrada: "/admin/mensualidades/nueva",
      manejadores: {
        "GET /api/admin/tarifas": respuestaTarifas(),
        [CLIENTES]: listaDeClientes([]),
      },
    });
    const buscador = await screen.findByRole("searchbox", {
      name: "Buscar cliente",
    });

    await usuario.type(buscador, "a");
    await new Promise((resolver) => setTimeout(resolver, 500));
    expect(llamadasA(llamadas, CLIENTES)).toHaveLength(0);

    await usuario.type(buscador, "na");
    await waitFor(() => expect(llamadasA(llamadas, CLIENTES)).toHaveLength(1));
    expect(llamadasA(llamadas, CLIENTES)[0].query).toEqual({
      q: "ana",
      activo: "true",
      limite: "6",
    });
  });

  it("dice cuando nadie coincide", async () => {
    const { usuario } = montarPanel({
      entrada: "/admin/mensualidades/nueva",
      manejadores: {
        "GET /api/admin/tarifas": respuestaTarifas(),
        [CLIENTES]: listaDeClientes([]),
      },
    });
    await usuario.type(
      await screen.findByRole("searchbox", { name: "Buscar cliente" }),
      "zzz{Enter}"
    );
    expect(
      await screen.findByText("Ningún cliente activo coincide con «zzz».")
    ).toBeTruthy();
  });

  it("al elegir a un cliente carga su ficha y ofrece los planes; «Cambiar cliente» vuelve al buscador", async () => {
    const ficha = conHistorial();
    const { usuario, llamadas } = montarPanel({
      entrada: "/admin/mensualidades/nueva",
      manejadores: {
        "GET /api/admin/tarifas": respuestaTarifas(),
        [CLIENTES]: listaDeClientes([ficha.cliente]),
        [claveFicha(ficha.cliente)]: ok(ficha),
      },
    });
    await usuario.type(
      await screen.findByRole("searchbox", { name: "Buscar cliente" }),
      "ana{Enter}"
    );
    const resultado = await screen.findByRole("button", { name: /Ana Pérez/ });
    expect(resultado.textContent).toContain("FG-K7M3P-9XQ2R");

    await usuario.click(resultado);
    expect(await screen.findByRole("radio", { name: /Semestral/ })).toBeTruthy();
    expect(llamadasA(llamadas, claveFicha(ficha.cliente))).toHaveLength(1);
    expect(screen.queryByRole("searchbox", { name: "Buscar cliente" })).toBeNull();

    await usuario.click(screen.getByRole("button", { name: "Cambiar cliente" }));
    expect(
      await screen.findByRole("searchbox", { name: "Buscar cliente" })
    ).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("un cliente de la URL con formato inválido se ignora (no se consulta nada con él)", async () => {
    const { llamadas } = montarPanel({
      entrada:
        "/admin/mensualidades/nueva?cliente=../../etc/passwd&tipo=renovacion",
      manejadores: { "GET /api/admin/tarifas": respuestaTarifas() },
    });
    expect(
      await screen.findByRole("searchbox", { name: "Buscar cliente" })
    ).toBeTruthy();
    expect(llamadas.filter((l) => l.pathname.includes("passwd"))).toHaveLength(0);
    expect(rutaActual(screen)).toContain("/admin/mensualidades/nueva");
  });

  it("lleva un enlace para registrar al cliente si todavía no existe", async () => {
    montarPanel({
      entrada: "/admin/mensualidades/nueva",
      manejadores: { "GET /api/admin/tarifas": respuestaTarifas() },
    });
    const enlace = await screen.findByRole("link", { name: "Regístralo primero" });
    expect(enlace.getAttribute("href")).toBe("/admin/clientes/nuevo");
  });
});
