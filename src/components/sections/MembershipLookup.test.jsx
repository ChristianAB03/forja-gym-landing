import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MembershipLookup } from "@/components/sections/MembershipLookup";
import { brand, whatsappLink } from "@/data/site";
import { ApiError } from "@/lib/api";
import { diferida } from "@/test/fakeApi";

/*
 * La consulta pública de mensualidad por documento + últimos 4 dígitos del
 * teléfono: el componente real, con una función de consulta FALSA (sin red ni
 * backend) y datos INVENTADOS. Lo que se comprueba es lo que ve y puede hacer el
 * visitante; la comprobación de identidad y el cálculo de estado, días y valor se
 * prueban en el backend.
 */

const CEDULA = "9135792468";
const CON_PUNTOS = "9.135.792.468";
const DIGITOS = "4567";
const DATOS_ENVIADOS = { cedula: CEDULA, ultimosDigitosTelefono: DIGITOS };

const respuesta = (mensualidad = {}, nombre = "Juan P.") => ({
  cliente: { nombre },
  mensualidad: {
    estado: "vigente",
    fechaVencimiento: "2027-04-09",
    diasRestantes: 30,
    modalidad: "mensual",
    modalidadNombre: "Mensual",
    valorRenovacion: 70000,
    ...mensualidad,
  },
});

const errorApi = (status, code, extra = {}) =>
  new ApiError({ status, code, message: "mensaje del servidor", ...extra });

const usuario = () => userEvent.setup({ delay: null });
const campo = () =>
  screen.getByRole("textbox", { name: "Cédula o número de documento" });
const campoDigitos = () =>
  screen.getByRole("textbox", { name: "Últimos 4 dígitos de tu teléfono" });
const boton = () => screen.getByRole("button", { name: /consult/i });

async function rellenar(user, texto = CEDULA, digitos = DIGITOS) {
  await user.clear(campo());
  if (texto) await user.type(campo(), texto);
  await user.clear(campoDigitos());
  if (digitos) await user.type(campoDigitos(), digitos);
}

async function consultar(user, texto = CEDULA, digitos = DIGITOS) {
  await rellenar(user, texto, digitos);
  await user.click(boton());
}

function montar(consultar = vi.fn().mockResolvedValue(respuesta())) {
  const vista = render(<MembershipLookup consultar={consultar} />);
  return { ...vista, consultar };
}

// jsdom no trae IntersectionObserver y `Reveal` (framer-motion) lo usa para revelar
// la sección al entrar en pantalla. Este falso la da por visible al instante.
// (`unstubGlobals` lo restaura antes de la prueba siguiente.)
class IntersectionObserverVisible {
  constructor(alCambiar) {
    this.alCambiar = alCambiar;
  }
  observe(elemento) {
    this.alCambiar(
      [{ isIntersecting: true, intersectionRatio: 1, target: elemento }],
      this
    );
  }
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", IntersectionObserverVisible);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("MembershipLookup: el formulario", () => {
  it("al cargar no consulta nada y anticipa lo que se verá, sin datos inventados", () => {
    const { consultar } = montar();

    expect(consultar).not.toHaveBeenCalled();
    expect(screen.getByText("Lo que verás")).toBeTruthy();
    expect(screen.getByText("Estado de la mensualidad")).toBeTruthy();
    expect(screen.getByText("Valor de renovación")).toBeTruthy();
    expect(screen.queryByText(/demostración de portafolio/i)).toBeNull();
    expect(screen.queryByText(/sin conexión aún/i)).toBeNull();
  });

  it("pide el documento y los 4 últimos dígitos: ni código, ni usuario, ni contraseña", () => {
    montar();
    expect(screen.getAllByRole("textbox")).toHaveLength(2);
    expect(screen.getByText("Cédula o número de documento")).toBeTruthy();
    expect(screen.getByText("Últimos 4 dígitos de tu teléfono")).toBeTruthy();
    expect(campo().getAttribute("placeholder")).toBe("Tu número de documento");
    expect(campoDigitos().getAttribute("inputmode")).toBe("numeric");
    expect(campo().getAttribute("inputmode")).toBe("text"); // hay pasaportes
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(screen.queryByText(/código del cliente/i)).toBeNull();
    expect(document.body.textContent).toMatch(/con tu documento/i);
    expect(screen.getByText(/solo usamos estos datos/i)).toBeTruthy();
  });

  it("los campos no se autocompletan, no tienen nombre (no van a la URL) y su ayuda está enlazada", () => {
    montar();
    for (const [elemento, ayuda] of [
      [campo(), /con o sin puntos/i],
      [campoDigitos(), /registraste en el gimnasio/i],
    ]) {
      expect(elemento.getAttribute("autocomplete")).toBe("off");
      expect(elemento.getAttribute("name")).toBeNull();
      const descripcion = document.getElementById(
        elemento.getAttribute("aria-describedby")
      );
      expect(descripcion.textContent).toMatch(ayuda);
    }
    expect(campo().getAttribute("maxlength")).toBe("32");
    // Sin maxlength 4: al pegar el teléfono entero no se recorta en silencio.
    expect(campoDigitos().getAttribute("maxlength")).toBe("20");
  });

  it("rechaza lo que no tiene forma de cédula SIN consultar", async () => {
    const { consultar: espia } = montar();
    const user = usuario();

    for (const mal of [
      "",
      "1234",
      "9".repeat(21),
      "10*12345678",
      "1012345678$",
      "10,123,456",
    ]) {
      await consultar(user, mal);
      const alerta = screen.getByRole("alert");
      expect(alerta.textContent).toMatch(/revisa tu número de documento/i);
      expect(campo().getAttribute("aria-invalid")).toBe("true");
      expect(campo().getAttribute("aria-describedby")).toBe(
        "cedula-ayuda cedula-error"
      );
    }
    expect(espia).not.toHaveBeenCalled();
  });

  it("rechaza unos dígitos que no sean exactamente 4 SIN consultar (tampoco un teléfono entero)", async () => {
    const { consultar: espia } = montar();
    const user = usuario();

    for (const mal of ["", "123", "12345", "3001234567", "45a7", "45 7"]) {
      await consultar(user, CEDULA, mal);
      const alerta = screen.getByRole("alert");
      expect(alerta.textContent).toMatch(/los últimos 4 dígitos/i);
      expect(campoDigitos().getAttribute("aria-invalid")).toBe("true");
      expect(campo().getAttribute("aria-invalid")).toBe("false");
    }
    expect(espia).not.toHaveBeenCalled();
  });

  it("sin ningún dato marca los dos campos a la vez", async () => {
    montar();
    await consultar(usuario(), "", "");
    expect(screen.getAllByRole("alert")).toHaveLength(2);
  });

  it("el aviso de formato desaparece al volver a escribir", async () => {
    montar();
    const user = usuario();
    await consultar(user, "12");
    expect(screen.getByRole("alert")).toBeTruthy();

    await user.type(campo(), "3");

    expect(screen.queryByRole("alert")).toBeNull();
    expect(campo().getAttribute("aria-invalid")).toBe("false");
  });

  it("envía la cédula como la guarda el sistema, venga con puntos, guiones o espacios", async () => {
    const { consultar: espia } = montar();
    const user = usuario();

    for (const escrita of [
      CON_PUNTOS,
      "9-135-792-468",
      "  9 135 792 468  ",
      CEDULA,
    ]) {
      await consultar(user, escrita);
      await screen.findByText(/Hola, Juan P\./);
    }

    expect(espia).toHaveBeenCalledTimes(4);
    for (const llamada of espia.mock.calls) {
      expect(llamada[0]).toEqual(DATOS_ENVIADOS); // los dos datos y nada más
    }
  });

  it("admite un documento con letras (pasaporte) y unos dígitos con ceros iniciales", async () => {
    const { consultar: espia } = montar();
    await consultar(usuario(), "ab123456", " 0007 ");
    await screen.findByText(/Hola, Juan P\./);
    expect(espia.mock.calls[0][0]).toEqual({
      cedula: "AB123456",
      ultimosDigitosTelefono: "0007",
    });
  });

  it("también se consulta pulsando Intro", async () => {
    const { consultar: espia } = montar();
    const user = usuario();

    await user.type(campo(), CEDULA);
    await user.type(campoDigitos(), `${DIGITOS}{Enter}`);

    expect(await screen.findByText(/Hola, Juan P\./)).toBeTruthy();
    expect(espia).toHaveBeenCalledTimes(1);
  });
});

describe("MembershipLookup: una consulta con resultado", () => {
  it("muestra el nombre abreviado, el estado, el vencimiento, los días, el plan y el valor", async () => {
    montar();
    await consultar(usuario());

    expect(await screen.findByText("Hola, Juan P.")).toBeTruthy();
    const resultado = screen.getByTestId("resultado-de-consulta");
    expect(within(resultado).getByText("Vigente")).toBeTruthy();
    expect(within(resultado).getByText("9 de abril de 2027")).toBeTruthy();
    expect(within(resultado).getByText("30 días")).toBeTruthy();
    expect(within(resultado).getByText("Mensual")).toBeTruthy();
    expect(within(resultado).getByText("$70.000 COP")).toBeTruthy();
  });

  it("el valor de renovación se muestra tal cual lo manda la API: $70.000, $350.000 y $700.000", async () => {
    const casos = [
      ["mensual", "Mensual", 70000, "$70.000 COP"],
      ["semestral", "Semestral", 350000, "$350.000 COP"],
      ["anual", "Anual", 700000, "$700.000 COP"],
    ];
    for (const [modalidad, nombre, valor, texto] of casos) {
      const { unmount } = montar(
        vi.fn().mockResolvedValue(
          respuesta({
            modalidad,
            modalidadNombre: nombre,
            valorRenovacion: valor,
          })
        )
      );
      await consultar(usuario());

      expect(await screen.findByText(texto)).toBeTruthy();
      expect(screen.getByText(nombre)).toBeTruthy();
      unmount();
    }
  });

  it("distingue los tres estados con su texto (no solo con el color) y avisa cuando conviene", async () => {
    const casos = [
      ["vigente", "Vigente", null],
      ["por_vencer", "Por vencer", /vence pronto/i],
      ["vencida", "Vencida", /est[áa] vencida/i],
    ];
    for (const [estado, etiqueta, aviso] of casos) {
      const { unmount } = montar(vi.fn().mockResolvedValue(respuesta({ estado })));
      await consultar(usuario());

      const resultado = await screen.findByTestId("resultado-de-consulta");
      expect(within(resultado).getByText(etiqueta)).toBeTruthy();
      if (aviso) expect(within(resultado).getByText(aviso)).toBeTruthy();
      else
        expect(
          within(resultado).queryByText(/vence pronto|est[áa] vencida/i)
        ).toBeNull();
      unmount();
    }
  });

  it("los días restantes se dicen como una persona", async () => {
    const casos = [
      [30, "30 días"],
      [1, "1 día"],
      [0, "Vence hoy"],
      [-1, "Venció ayer"],
      [-3, "Venció hace 3 días"],
    ];
    for (const [dias, texto] of casos) {
      const { unmount } = montar(
        vi.fn().mockResolvedValue(respuesta({ diasRestantes: dias }))
      );
      await consultar(usuario());
      expect(await screen.findByText(texto)).toBeTruthy();
      unmount();
    }
  });

  it("una mensualidad anterior a los planes no inventa plan ni precio", async () => {
    montar(
      vi.fn().mockResolvedValue(
        respuesta({
          modalidad: null,
          modalidadNombre: null,
          valorRenovacion: null,
        })
      )
    );
    await consultar(usuario());

    const resultado = await screen.findByTestId("resultado-de-consulta");
    expect(within(resultado).queryByText("Plan contratado")).toBeNull();
    expect(within(resultado).getByText(/consúltalo con el gimnasio/i)).toBeTruthy();
    expect(within(resultado).queryByText(/\$/)).toBeNull();
  });

  it("con un valor guardado de una mensualidad anterior lo muestra", async () => {
    montar(
      vi.fn().mockResolvedValue(
        respuesta({
          modalidad: null,
          modalidadNombre: null,
          valorRenovacion: 85000,
        })
      )
    );
    await consultar(usuario());

    expect(await screen.findByText("$85.000 COP")).toBeTruthy();
    expect(screen.queryByText("Plan contratado")).toBeNull();
  });

  it("ofrece contactar al gimnasio con los datos de la configuración central, sin pagos ni «renovar»", async () => {
    montar();
    await consultar(usuario());

    const resultado = await screen.findByTestId("resultado-de-consulta");
    const whatsapp = within(resultado).getByRole("link", { name: /whatsapp/i });
    expect(whatsapp.getAttribute("href")).toBe(
      whatsappLink(`Hola ${brand.name}, necesito ayuda con mi mensualidad.`)
    );
    expect(whatsapp.getAttribute("target")).toBe("_blank");
    expect(whatsapp.getAttribute("rel")).toContain("noreferrer");
    const correo = within(resultado).getByRole("link", { name: brand.email });
    expect(correo.getAttribute("href")).toBe(`mailto:${brand.email}`);

    // El mensaje de WhatsApp no lleva la cédula ni el nombre.
    expect(decodeURIComponent(whatsapp.getAttribute("href"))).not.toContain(CEDULA);
    expect(decodeURIComponent(whatsapp.getAttribute("href"))).not.toContain("Juan");
    // Nada de pagos ni de renovaciones automáticas.
    expect(within(resultado).queryByRole("button")).toBeNull();
    expect(
      within(resultado).queryByText(
        /pagar|pago en línea|renovar ahora|renovación automática/i
      )
    ).toBeNull();
  });

  it("no repite la cédula en el resultado y no la guarda en el navegador ni en la URL", async () => {
    const urlAntes = window.location.href;
    const { container } = montar();
    await consultar(usuario(), CON_PUNTOS);
    await screen.findByText("Hola, Juan P.");

    // La cédula solo está en el campo que escribió la persona (su valor no es texto de la página).
    expect(container.textContent).not.toContain(CEDULA);
    expect(container.textContent).not.toContain(CON_PUNTOS);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(document.cookie).toBe("");
    expect(window.location.href).toBe(urlAntes);
  });
});

describe("MembershipLookup: carga y consultas repetidas", () => {
  it("mientras consulta: el botón se bloquea, se indica que está cargando y no hay resultado", async () => {
    const espera = diferida();
    montar(vi.fn().mockReturnValue(espera.promesa));
    const user = usuario();

    await consultar(user);

    const b = screen.getByRole("button", { name: /consultando/i });
    expect(b.disabled).toBe(true);
    expect(b.getAttribute("aria-busy")).toBe("true");
    expect(screen.getByText("Buscando tu mensualidad")).toBeTruthy();
    expect(screen.queryByTestId("resultado-de-consulta")).toBeNull();

    await act(async () => {
      espera.resolver(respuesta());
    });
    expect(await screen.findByText("Hola, Juan P.")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /consultar mensualidad/i }).disabled
    ).toBe(false);
  });

  it("un doble clic o dos Intro envían UNA sola consulta", async () => {
    const espera = diferida();
    const { consultar: espia } = montar(vi.fn().mockReturnValue(espera.promesa));
    const user = usuario();

    await rellenar(user);
    await user.dblClick(boton());
    await user.type(campo(), "{Enter}{Enter}");
    // Forzar el envío del formulario dos veces seguidas, aunque el botón ya esté bloqueado.
    const formulario = campo().closest("form");
    await act(async () => {
      formulario.requestSubmit();
      formulario.requestSubmit();
    });

    expect(espia).toHaveBeenCalledTimes(1);
    await act(async () => {
      espera.resolver(respuesta());
    });
    await screen.findByText("Hola, Juan P.");
    expect(espia).toHaveBeenCalledTimes(1);
  });

  it("una consulta nueva BORRA el resultado anterior mientras se procesa", async () => {
    const segunda = diferida();
    const espia = vi
      .fn()
      .mockResolvedValueOnce(respuesta({}, "Ana R."))
      .mockReturnValueOnce(segunda.promesa);
    montar(espia);
    const user = usuario();

    await consultar(user);
    expect(await screen.findByText("Hola, Ana R.")).toBeTruthy();

    await user.click(boton());

    expect(screen.queryByText("Hola, Ana R.")).toBeNull();
    expect(screen.queryByTestId("resultado-de-consulta")).toBeNull();
    expect(screen.getByRole("button", { name: /consultando/i })).toBeTruthy();

    await act(async () => {
      segunda.resolver(respuesta({}, "Beto L."));
    });
    expect(await screen.findByText("Hola, Beto L.")).toBeTruthy();
    expect(screen.queryByText("Hola, Ana R.")).toBeNull();
  });

  it("editar cualquiera de los dos datos descarta el resultado: no se queda junto a los de otra persona", async () => {
    for (const elegir of [campo, campoDigitos]) {
      const { unmount } = montar();
      const user = usuario();
      await consultar(user);
      await screen.findByText("Hola, Juan P.");

      await user.type(elegir(), "1");

      expect(screen.queryByText("Hola, Juan P.")).toBeNull();
      expect(screen.getByText("Lo que verás")).toBeTruthy();
      unmount();
    }
  });

  it("editar la cédula con una consulta en vuelo la cancela y su respuesta tardía no se pinta", async () => {
    const espera = diferida();
    let senal;
    const espia = vi.fn((_, { signal }) => {
      senal = signal;
      return espera.promesa;
    });
    montar(espia);
    const user = usuario();

    await consultar(user);
    expect(senal.aborted).toBe(false);
    await user.type(campo(), "1");
    expect(senal.aborted).toBe(true);
    expect(
      screen.getByRole("button", { name: /consultar mensualidad/i }).disabled
    ).toBe(false);

    await act(async () => {
      espera.resolver(respuesta());
    });
    expect(screen.queryByText("Hola, Juan P.")).toBeNull();
  });

  it("al desmontar cancela la consulta y la respuesta tardía no provoca errores", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const espera = diferida();
    let senal;
    const { unmount } = montar(
      vi.fn((_, { signal }) => {
        senal = signal;
        return espera.promesa;
      })
    );
    await consultar(usuario());

    unmount();
    expect(senal.aborted).toBe(true);
    await act(async () => {
      espera.resolver(respuesta());
    });

    expect(error).not.toHaveBeenCalled();
  });

  it("si la espera se alarga avisa de que el servicio puede estar despertando", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const espera = diferida();
    montar(vi.fn().mockReturnValue(espera.promesa));
    const user = userEvent.setup({
      delay: null,
      advanceTimers: vi.advanceTimersByTime,
    });

    await consultar(user);
    expect(screen.queryByText(/despertando/i)).toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(6100);
    });
    expect(screen.getByText(/despertando/i)).toBeTruthy();

    await act(async () => {
      espera.resolver(respuesta());
    });
    expect(await screen.findByText("Hola, Juan P.")).toBeTruthy();
    expect(screen.queryByText(/despertando/i)).toBeNull();
  });
});

describe("MembershipLookup: cuando no hay resultado o algo falla", () => {
  async function fallar(error) {
    montar(vi.fn().mockRejectedValue(error));
    await consultar(usuario());
  }

  it("no registrada, inactivo o sin mensualidad: un mismo mensaje, que no dice cuál, con el contacto del gimnasio", async () => {
    await fallar(errorApi(404, "LOOKUP_NOT_FOUND"));

    const aviso = await screen.findByRole("status");
    expect(aviso.textContent).toMatch(
      /No encontramos información de mensualidad con esos datos/
    );
    expect(aviso.textContent).toMatch(/no has registrado un teléfono/i);
    expect(aviso.textContent).toMatch(/comunícate con el gimnasio/i);
    expect(aviso.textContent).not.toMatch(
      /no (está )?registrad|inactiv|no existe/i
    );
    expect(screen.getByRole("link", { name: /whatsapp/i })).toBeTruthy();
    expect(screen.queryByTestId("resultado-de-consulta")).toBeNull();
  });

  it("el límite de consultas: mensaje claro y cuánto esperar", async () => {
    await fallar(
      errorApi(429, "RATE_LIMITED", {
        message:
          "Has alcanzado el límite de 30 consultas cada 15 minutos. Por seguridad, espera un momento antes de volver a consultar.",
        retryAfter: 840,
      })
    );

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/l[íi]mite de consultas/i);
    expect(alerta.textContent).toMatch(/30 consultas cada 15 minutos/);
    expect(alerta.textContent).toMatch(/unos 14 minutos/);
  });

  it("el límite sin tiempo de espera conocido dice «unos minutos»; con menos de un minuto, lo dice", async () => {
    const { unmount } = montar(
      vi
        .fn()
        .mockRejectedValue(errorApi(429, "RATE_LIMITED", { message: "Límite." }))
    );
    await consultar(usuario());
    expect((await screen.findByRole("alert")).textContent).toMatch(/unos minutos/);
    unmount();

    montar(
      vi.fn().mockRejectedValue(
        errorApi(429, "RATE_LIMITED", {
          message: "Límite.",
          retryAfter: 20,
        })
      )
    );
    await consultar(usuario());
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /menos de un minuto/
    );
  });

  it("servicio no disponible temporalmente (503)", async () => {
    await fallar(errorApi(503, "DATABASE_UNAVAILABLE"));
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/no est[áa] disponible temporalmente/i);
  });

  it("sin conexión: dice que el servicio puede no estar disponible temporalmente", async () => {
    await fallar(errorApi(0, "NETWORK_ERROR"));
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/conexi[óo]n/i);
    expect(alerta.textContent).toMatch(/temporalmente no disponible/i);
  });

  it("error del servidor: el mensaje genérico, nunca el detalle técnico", async () => {
    await fallar(
      errorApi(500, "INTERNAL_ERROR", {
        message:
          "MongoNetworkError: conexión rechazada a cluster0.secreto.mongodb.net",
      })
    );

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(
      /No fue posible realizar la consulta en este momento/
    );
    expect(document.body.textContent).not.toMatch(
      /mongo|cluster0|secreto|INTERNAL_ERROR/i
    );
  });

  it("un fallo que ni siquiera es de la API tampoco muestra su texto técnico", async () => {
    await fallar(new TypeError("Failed to fetch: stack trace at line 42"));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/No fue posible realizar la consulta/);
    expect(document.body.textContent).not.toMatch(/Failed to fetch|stack trace/i);
  });

  it("el servicio sin configurar (sin VITE_API_URL) se presenta como no disponible, sin hablar de configuración", async () => {
    await fallar(errorApi(0, "CONFIG_ERROR"));
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/no est[áa] disponible temporalmente/i);
    expect(document.body.textContent).not.toMatch(/VITE_|configurad/i);
  });

  it("un 422 del servidor se explica junto al campo y no deja un resultado a medias", async () => {
    await fallar(errorApi(422, "VALIDATION_ERROR"));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/no tiene un formato v[áa]lido/i);
    expect(campo().getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Lo que verás")).toBeTruthy();
  });

  it("un 422 sobre los dígitos se explica junto a ese campo", async () => {
    await fallar(
      errorApi(422, "VALIDATION_ERROR", {
        details: [{ campo: "ultimosDigitosTelefono", mensaje: "x" }],
      })
    );

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/los últimos 4 dígitos/i);
    expect(campoDigitos().getAttribute("aria-invalid")).toBe("true");
    expect(campo().getAttribute("aria-invalid")).toBe("false");
  });

  it("tras un fallo se puede volver a consultar y el botón queda libre", async () => {
    const espia = vi
      .fn()
      .mockRejectedValueOnce(errorApi(0, "NETWORK_ERROR"))
      .mockResolvedValueOnce(respuesta());
    montar(espia);
    const user = usuario();

    await consultar(user);
    await screen.findByRole("alert");
    expect(
      screen.getByRole("button", { name: /consultar mensualidad/i }).disabled
    ).toBe(false);

    await user.click(boton());

    expect(await screen.findByText("Hola, Juan P.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(espia).toHaveBeenCalledTimes(2);
  });
});

describe("MembershipLookup: adaptación a móvil (comprobaciones estructurales)", () => {
  // jsdom no calcula diseños: aquí solo se comprueba que el marcado tiene lo que hace
  // falta para adaptarse. La adaptación real se verificó en un navegador a 375 px.
  it("el formulario y el resultado se apilan en una columna y pasan a dos en pantallas anchas", () => {
    montar();
    const rejilla = campo().closest(".grid");
    expect(rejilla.className).toMatch(/lg:grid-cols-2/);
    expect(rejilla.className).not.toMatch(/(^|\s)grid-cols-2/);
  });

  it("las filas del resultado pueden saltar de línea y los textos largos se parten (no desbordan)", async () => {
    montar(vi.fn().mockResolvedValue(respuesta({}, "Anastasia-Maximiliana X.")));
    await consultar(usuario());

    const resultado = await screen.findByTestId("resultado-de-consulta");
    for (const fila of resultado.querySelectorAll("dl > div")) {
      expect(fila.className).toMatch(/flex-wrap/);
    }
    for (const valor of resultado.querySelectorAll("dd")) {
      expect(valor.className).toMatch(/break-words/);
      expect(valor.className).toMatch(/min-w-0/);
    }
    expect(screen.getByText(/Hola, Anastasia/).className).toMatch(/break-words/);
  });

  it("el botón ocupa todo el ancho en móvil", () => {
    montar();
    expect(boton().className).toMatch(/w-full/);
  });
});
