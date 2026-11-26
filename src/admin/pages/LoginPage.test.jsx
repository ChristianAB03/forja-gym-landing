import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminRoutes } from "@/admin/AdminRoutes";
import { AuthProvider } from "@/admin/auth/AuthProvider";
import {
  API,
  credencialesInvalidas,
  crearFetchFalso,
  diferida,
  passwordAleatoria,
  respuestaError,
  respuestaJson,
  respuestaLogin,
  tokenAleatorio,
} from "@/test/fakeApi";
import { respuestaDashboard } from "@/admin/testing/panel";

const EMAIL = "ana@forja-prueba.test";

function MostrarRuta() {
  const { pathname } = useLocation();
  return <p data-testid="ruta">{pathname}</p>;
}

/** La app del panel completa (rutas + sesión) sobre una API falsa. */
function montar({
  manejadores = {},
  entrada = "/admin/login",
  baseUrl = API,
} = {}) {
  const falso = crearFetchFalso({
    // Tras entrar, el panel carga su resumen: se responde como lo haría la API.
    "GET /api/admin/dashboard": respuestaDashboard(),
    ...manejadores,
  });
  // delay: null = sin pausa entre teclas (cada evento sigue pasando por act): mismas
  // comprobaciones, pero la suite no tarda decenas de segundos.
  const usuario = userEvent.setup({ delay: null });
  render(
    <MemoryRouter initialEntries={[entrada]}>
      <AuthProvider baseUrl={baseUrl} fetchImpl={falso.fetch}>
        <AdminRoutes />
        <MostrarRuta />
      </AuthProvider>
    </MemoryRouter>
  );
  return { usuario, ...falso };
}

const campoEmail = () => screen.getByLabelText("Correo electrónico");
const campoPassword = () => screen.getByLabelText("Contraseña");
const botonEntrar = () =>
  screen.getByRole("button", { name: /^(Entrar|Verificando…)$/ });
const ruta = () => screen.getByTestId("ruta").textContent;

async function rellenar(
  usuario,
  { email = EMAIL, password = passwordAleatoria() } = {}
) {
  await usuario.type(campoEmail(), email);
  await usuario.type(campoPassword(), password);
  return password;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("LoginPage: qué se ve", () => {
  it("muestra el título, los dos campos con su etiqueta y un botón de entrar", () => {
    montar();

    expect(
      screen.getByRole("heading", { level: 1, name: "Entrar al panel" })
    ).toBeTruthy();
    expect(campoEmail().getAttribute("type")).toBe("email");
    expect(campoPassword().getAttribute("type")).toBe("password");
    expect(botonEntrar().getAttribute("type")).toBe("submit");
    expect(screen.getByRole("main")).toBeTruthy();
  });

  it("NO ofrece registro: ni enlace, ni botón, ni texto que lo invite", () => {
    montar();

    expect(screen.queryByText(/regist/i)).toBeNull();
    expect(screen.queryByText(/crear (una )?cuenta/i)).toBeNull();
    expect(screen.queryByText(/sign ?up/i)).toBeNull();
    expect(
      screen.queryByRole("link", { name: /regist|crear|sign ?up|nueva cuenta/i })
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: /regist|crear|sign ?up/i })
    ).toBeNull();
    // Explica, eso sí, que las cuentas no se crean aquí.
    expect(screen.getByText(/pídela a quien administra el sistema/i)).toBeTruthy();
  });

  it("los únicos enlaces llevan al sitio público", () => {
    montar();
    const enlaces = screen.getAllByRole("link");
    expect(enlaces.length).toBeGreaterThan(0);
    for (const enlace of enlaces) expect(enlace.getAttribute("href")).toBe("/");
  });

  it("el formulario no envía las credenciales por la URL aunque falle el JavaScript, y ayuda a los gestores de contraseñas", () => {
    montar();
    const formulario = campoEmail().closest("form");

    expect(formulario.getAttribute("method")).toBe("post");
    expect(formulario.hasAttribute("novalidate")).toBe(true);
    expect(campoEmail().getAttribute("autocomplete")).toBe("username");
    expect(campoPassword().getAttribute("autocomplete")).toBe("current-password");
    expect(campoEmail().getAttribute("inputmode")).toBe("email");
    expect(campoEmail().getAttribute("autocapitalize")).toBe("none");
  });
});

describe("LoginPage: mostrar y ocultar la contraseña", () => {
  it("el botón alterna el tipo del campo y su estado accesible (aria-pressed)", async () => {
    const { usuario } = montar();
    const ver = screen.getByRole("button", { name: "Mostrar contraseña" });

    expect(ver.getAttribute("aria-pressed")).toBe("false");
    expect(ver.getAttribute("type")).toBe("button"); // no envía el formulario

    await usuario.click(ver);
    expect(campoPassword().getAttribute("type")).toBe("text");
    expect(ver.getAttribute("aria-pressed")).toBe("true");

    await usuario.click(ver);
    expect(campoPassword().getAttribute("type")).toBe("password");
    expect(ver.getAttribute("aria-pressed")).toBe("false");
  });

  it("mostrar la contraseña conserva lo escrito y no dispara el envío", async () => {
    const { usuario, fetch } = montar();
    await usuario.type(campoPassword(), "texto-de-prueba");
    await usuario.click(screen.getByRole("button", { name: "Mostrar contraseña" }));

    expect(campoPassword().value).toBe("texto-de-prueba");
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("LoginPage: validación antes de enviar", () => {
  it("con todo vacío muestra los dos errores, enfoca el correo y no llama al servidor", async () => {
    const { usuario, fetch } = montar();
    await usuario.click(botonEntrar());

    expect(screen.getByText("Ingresa tu correo electrónico.")).toBeTruthy();
    expect(screen.getByText("Ingresa tu contraseña.")).toBeTruthy();
    expect(document.activeElement).toBe(campoEmail());
    expect(fetch).not.toHaveBeenCalled();
  });

  it("marca los campos inválidos y los une con su mensaje para lectores de pantalla", async () => {
    const { usuario } = montar();
    await usuario.click(botonEntrar());

    for (const campo of [campoEmail(), campoPassword()]) {
      expect(campo.getAttribute("aria-invalid")).toBe("true");
      const idError = campo.getAttribute("aria-describedby");
      expect(idError).toBeTruthy();
      expect(document.getElementById(idError).textContent.length).toBeGreaterThan(
        0
      );
    }
  });

  it("un correo con mala forma pide uno válido; con el correo bien, el foco va a la contraseña", async () => {
    const { usuario, fetch } = montar();

    await usuario.type(campoEmail(), "esto-no-es-un-correo");
    await usuario.type(campoPassword(), "x");
    await usuario.click(botonEntrar());
    expect(screen.getByText(/Escribe un correo válido/)).toBeTruthy();
    expect(document.activeElement).toBe(campoEmail());

    await usuario.clear(campoEmail());
    await usuario.type(campoEmail(), EMAIL);
    await usuario.clear(campoPassword());
    await usuario.click(botonEntrar());
    expect(screen.queryByText(/Escribe un correo válido/)).toBeNull();
    expect(screen.getByText("Ingresa tu contraseña.")).toBeTruthy();
    expect(document.activeElement).toBe(campoPassword());
    expect(fetch).not.toHaveBeenCalled();
  });

  it("una contraseña de más de 72 bytes no se envía", async () => {
    const { usuario, fetch } = montar();
    await usuario.type(campoEmail(), EMAIL);
    await usuario.type(campoPassword(), "a".repeat(73));
    await usuario.click(botonEntrar());

    expect(screen.getByText("La contraseña no es válida.")).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("los errores de validación desaparecen al corregir y reenviar", async () => {
    const { usuario } = montar({
      manejadores: { "POST /api/auth/login": respuestaLogin() },
    });
    await usuario.click(botonEntrar());
    expect(screen.getByText("Ingresa tu correo electrónico.")).toBeTruthy();

    await rellenar(usuario);
    await usuario.click(botonEntrar());

    await screen.findByRole("heading", { name: /Hola, Ana/ });
    expect(screen.queryByText("Ingresa tu correo electrónico.")).toBeNull();
  });
});

describe("LoginPage: inicio de sesión correcto", () => {
  it("envía las credenciales (correo sin espacios laterales) y lleva al panel", async () => {
    const { usuario, llamadas } = montar({
      manejadores: { "POST /api/auth/login": respuestaLogin() },
    });
    const password = await rellenar(usuario, { email: `  ${EMAIL}  ` });
    await usuario.click(botonEntrar());

    await screen.findByRole("heading", { name: "Hola, Ana" });
    expect(ruta()).toBe("/admin");
    // Un solo inicio de sesión (el panel carga además su resumen: es otra llamada).
    const inicios = llamadas.filter((l) => l.clave === "POST /api/auth/login");
    expect(inicios).toHaveLength(1);
    expect(inicios[0].body).toEqual({ email: EMAIL, password });
    // El formulario ya no está en pantalla.
    expect(screen.queryByLabelText("Contraseña")).toBeNull();
  });

  it("el panel muestra los datos de quien entró y un botón para cerrar sesión", async () => {
    const { usuario } = montar({
      manejadores: { "POST /api/auth/login": respuestaLogin() },
    });
    await rellenar(usuario);
    await usuario.click(botonEntrar());

    await screen.findByRole("heading", { name: "Hola, Ana" });
    expect(screen.getByText(EMAIL)).toBeTruthy();
    expect(screen.queryByText(/próxima etapa/i)).toBeNull();
    expect(screen.getByRole("button", { name: /Cerrar sesión/ })).toBeTruthy();
  });

  it("nada del token acaba en la página, el almacenamiento o la URL", async () => {
    const token = tokenAleatorio();
    const { usuario } = montar({
      manejadores: { "POST /api/auth/login": respuestaLogin({ token }) },
    });
    await rellenar(usuario);
    await usuario.click(botonEntrar());
    await screen.findByRole("heading", { name: "Hola, Ana" });

    expect(document.documentElement.outerHTML).not.toContain(token);
    expect(window.location.href).not.toContain(token);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(document.cookie).toBe("");
  });
});

describe("LoginPage: indicador de carga", () => {
  it("mientras espera: botón desactivado con «Verificando…», formulario ocupado y anuncio para lectores de pantalla", async () => {
    const espera = diferida();
    const { usuario, fetch } = montar({
      manejadores: { "POST /api/auth/login": () => espera.promesa },
    });
    await rellenar(usuario);
    await usuario.click(botonEntrar());

    const boton = screen.getByRole("button", { name: "Verificando…" });
    expect(boton.hasAttribute("disabled")).toBe(true);
    expect(campoEmail().closest("form").getAttribute("aria-busy")).toBe("true");
    expect(
      screen
        .getAllByRole("status")
        .some((s) => s.textContent === "Verificando credenciales…")
    ).toBe(true);

    // Un segundo envío durante la espera no hace nada.
    await usuario.click(boton);
    expect(fetch).toHaveBeenCalledTimes(1);

    await act(async () => {
      espera.resolver(respuestaLogin());
    });
    await screen.findByRole("heading", { name: "Hola, Ana" });
  });

  it("pulsar Intro dos veces seguidas tampoco duplica el inicio de sesión", async () => {
    const espera = diferida();
    const { usuario, fetch } = montar({
      manejadores: { "POST /api/auth/login": () => espera.promesa },
    });
    await usuario.type(campoEmail(), EMAIL);
    await usuario.type(
      campoPassword(),
      `${passwordAleatoria()}{Enter}{Enter}{Enter}`
    );

    expect(fetch).toHaveBeenCalledTimes(1);
    await act(async () => {
      espera.resolver(respuestaLogin());
    });
  });

  it("si el servidor tarda, a los 6 s avisa de que puede estar despertando; antes no", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const espera = diferida();
    const { usuario } = montar({
      manejadores: { "POST /api/auth/login": () => espera.promesa },
    });
    await rellenar(usuario);
    await usuario.click(botonEntrar());

    const aviso = () =>
      screen.queryByText(/puede tardar hasta un minuto en despertar/i);
    act(() => vi.advanceTimersByTime(5_000));
    expect(aviso()).toBeNull();

    act(() => vi.advanceTimersByTime(1_500));
    expect(aviso()).toBeTruthy();
    expect(aviso().getAttribute("role")).toBe("status");

    await act(async () => {
      espera.resolver(credencialesInvalidas());
    });
    await waitFor(() => expect(aviso()).toBeNull()); // al terminar, el aviso se va
  });
});

describe("LoginPage: errores del servidor", () => {
  it("credenciales incorrectas: mensaje claro, contraseña borrada, correo conservado y foco en la contraseña", async () => {
    const { usuario } = montar({
      manejadores: { "POST /api/auth/login": credencialesInvalidas() },
    });
    await rellenar(usuario);
    await usuario.click(botonEntrar());

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("Correo o contraseña incorrectos.");
    expect(campoPassword().value).toBe("");
    expect(campoEmail().value).toBe(EMAIL);
    expect(document.activeElement).toBe(campoPassword());
    expect(botonEntrar().hasAttribute("disabled")).toBe(false); // se puede reintentar
    expect(ruta()).toBe("/admin/login");
  });

  it("el mensaje es el mismo diga lo que diga el servidor (no hay pistas sobre si el correo existe)", async () => {
    const { usuario } = montar({
      manejadores: {
        "POST /api/auth/login": respuestaError(
          401,
          "INVALID_CREDENTIALS",
          "La cuenta ana@x.test está desactivada"
        ),
      },
    });
    await rellenar(usuario);
    await usuario.click(botonEntrar());

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toBe("Correo o contraseña incorrectos.");
    expect(alerta.textContent).not.toMatch(/desactivada|existe|ana@x/);
  });

  it("demasiados intentos: dice cuánto esperar", async () => {
    const { usuario } = montar({
      manejadores: {
        "POST /api/auth/login": respuestaError(
          429,
          "RATE_LIMITED",
          "x",
          {},
          { "Retry-After": "840" }
        ),
      },
    });
    await rellenar(usuario);
    await usuario.click(botonEntrar());

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Demasiados intentos. Vuelve a intentarlo en 14 minutos."
    );
  });

  it("sin conexión: aviso de red, sin detalles técnicos", async () => {
    const { usuario } = montar({
      manejadores: {
        "POST /api/auth/login": () => {
          throw new TypeError("Failed to fetch");
        },
      },
    });
    await rellenar(usuario);
    await usuario.click(botonEntrar());

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/No se pudo conectar con el servidor/);
    expect(alerta.textContent).not.toMatch(/Failed to fetch|TypeError/);
  });

  it.each([
    [
      "servicio caído (503)",
      () => respuestaError(503, "DATABASE_UNAVAILABLE"),
      /no está disponible por el momento/,
    ],
    [
      "error del servidor (500)",
      () => respuestaError(500, "INTERNAL_ERROR", "Error interno del servidor."),
      /problema/,
    ],
  ])("%s tiene su mensaje", async (_nombre, crearRespuesta, patron) => {
    const { usuario } = montar({
      manejadores: { "POST /api/auth/login": crearRespuesta() },
    });
    await rellenar(usuario);
    await usuario.click(botonEntrar());

    expect((await screen.findByRole("alert")).textContent).toMatch(patron);
  });

  it("sin la dirección de la API configurada, lo dice (y no intenta conectar)", async () => {
    const { usuario, fetch } = montar({ baseUrl: "" });
    await rellenar(usuario);
    await usuario.click(botonEntrar());

    expect((await screen.findByRole("alert")).textContent).toMatch(
      /no está configurada/
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("errores de validación del servidor se asocian a su campo", async () => {
    const { usuario } = montar({
      manejadores: {
        "POST /api/auth/login": respuestaError(
          422,
          "VALIDATION_ERROR",
          "Los datos enviados no son válidos.",
          {
            details: [
              { campo: "email", mensaje: "El correo electrónico no es válido." },
            ],
          }
        ),
      },
    });
    await rellenar(usuario);
    await usuario.click(botonEntrar());

    await screen.findByText("Revisa el correo electrónico.");
    expect(campoEmail().getAttribute("aria-invalid")).toBe("true");
    expect(screen.queryByRole("alert")).toBeNull(); // el aviso general solo sale si no hay campo
  });

  it("el error anterior desaparece al volver a intentarlo", async () => {
    let intento = 0;
    const { usuario } = montar({
      manejadores: {
        "POST /api/auth/login": () =>
          ++intento === 1 ? credencialesInvalidas() : respuestaLogin(),
      },
    });
    await rellenar(usuario);
    await usuario.click(botonEntrar());
    await screen.findByRole("alert");

    await usuario.type(campoPassword(), passwordAleatoria());
    await usuario.click(botonEntrar());

    await screen.findByRole("heading", { name: "Hola, Ana" });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("LoginPage: sesión caducada y sesión ya abierta", () => {
  it("tras caducar la sesión vuelve al acceso con el aviso, que se quita al reintentar", async () => {
    const { usuario } = montar({
      manejadores: {
        "POST /api/auth/login": respuestaLogin(),
        "GET /api/auth/me": respuestaError(
          401,
          "TOKEN_EXPIRED",
          "Tu sesión expiró."
        ),
      },
    });
    await rellenar(usuario);
    await usuario.click(botonEntrar());
    await screen.findByRole("heading", { name: "Hola, Ana" });

    // El navegador vuelve a primer plano y el servidor dice que la sesión ya no vale.
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    const aviso = await screen.findByText(
      "Tu sesión expiró. Inicia sesión de nuevo."
    );
    expect(aviso.closest("[role=status]")).toBeTruthy();
    expect(ruta()).toBe("/admin/login");
    expect(screen.queryByRole("heading", { name: /Hola/ })).toBeNull();
    delete document.visibilityState;

    await usuario.click(botonEntrar()); // reintento (vacío): el aviso se va
    expect(
      screen.queryByText("Tu sesión expiró. Inicia sesión de nuevo.")
    ).toBeNull();
  });

  it("con una sesión abierta, entrar a /admin/login lleva directamente al panel", async () => {
    const { usuario } = montar({
      manejadores: { "POST /api/auth/login": respuestaLogin() },
    });
    await rellenar(usuario);
    await usuario.click(botonEntrar());
    await screen.findByRole("heading", { name: "Hola, Ana" });

    expect(ruta()).toBe("/admin");
    expect(screen.queryByRole("heading", { name: "Entrar al panel" })).toBeNull();
  });
});

describe("LoginPage: accesibilidad básica", () => {
  it("cada campo tiene su etiqueta, hay un solo h1 y los avisos son regiones vivas", async () => {
    const { usuario } = montar({
      manejadores: { "POST /api/auth/login": credencialesInvalidas() },
    });

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(campoEmail().id).toBeTruthy();
    expect(campoPassword().id).toBeTruthy();
    expect(screen.getByText("Correo electrónico").getAttribute("for")).toBe(
      campoEmail().id
    );
    expect(
      screen.getByText("Contraseña", { selector: "label" }).getAttribute("for")
    ).toBe(campoPassword().id);

    await rellenar(usuario);
    await usuario.click(botonEntrar());
    const alerta = await screen.findByRole("alert");
    expect(within(alerta).getByText(/incorrectos/)).toBeTruthy();
  });

  it("los iconos decorativos no se anuncian", () => {
    montar();
    for (const icono of document.querySelectorAll("svg")) {
      expect(icono.getAttribute("aria-hidden")).toBe("true");
    }
  });
});

describe("LoginPage: discreción", () => {
  it("la contraseña y el token no llegan nunca a la consola", async () => {
    const consola = ["log", "info", "warn", "error", "debug"].map((nivel) =>
      vi.spyOn(console, nivel).mockImplementation(() => {})
    );
    const token = tokenAleatorio();
    let intento = 0;
    const { usuario } = montar({
      manejadores: {
        "POST /api/auth/login": () =>
          ++intento === 1 ? credencialesInvalidas() : respuestaLogin({ token }),
      },
    });
    const mala = await rellenar(usuario);
    await usuario.click(botonEntrar());
    await screen.findByRole("alert");
    const buena = passwordAleatoria();
    await usuario.type(campoPassword(), buena);
    await usuario.click(botonEntrar());
    await screen.findByRole("heading", { name: "Hola, Ana" });

    const impreso = consola
      .flatMap((e) => e.mock.calls.flat().map(String))
      .join("\n");
    for (const secreto of [mala, buena, token])
      expect(impreso).not.toContain(secreto);
  });

  it("la contraseña nunca se escribe en el DOM como atributo (value) tras enviarla", async () => {
    const { usuario } = montar({
      manejadores: { "POST /api/auth/login": credencialesInvalidas() },
    });
    const password = await rellenar(usuario);
    await usuario.click(botonEntrar());
    await screen.findByRole("alert");

    expect(document.documentElement.outerHTML).not.toContain(password);
  });
});

describe("LoginPage: respuesta 200 inesperada", () => {
  it("si el servidor responde algo que no es un inicio de sesión, no entra y avisa", async () => {
    const { usuario } = montar({
      manejadores: {
        "POST /api/auth/login": respuestaJson({
          success: true,
          data: { token: "" },
        }),
      },
    });
    await rellenar(usuario);
    await usuario.click(botonEntrar());

    expect((await screen.findByRole("alert")).textContent).toMatch(
      /respondió de forma inesperada/
    );
    expect(ruta()).toBe("/admin/login");
  });
});
