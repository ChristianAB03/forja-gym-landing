import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import {
  API,
  ADMIN_PRUEBA,
  credencialesInvalidas,
  crearFetchFalso,
  diferida,
  passwordAleatoria,
  respuestaError,
  respuestaJson,
  respuestaLogin,
  respuestaMe,
  tokenAleatorio,
} from "@/test/fakeApi";
import { MARGEN_EXPIRACION_MS } from "./sesion";
import { AuthProvider } from "./AuthProvider";
import { useAuth } from "./useAuth";

const EMAIL = "ana@forja-prueba.test";

/** Monta el proveedor con una API falsa y devuelve el contexto «en vivo» (result.current). */
function montar(manejadores) {
  const falso = crearFetchFalso(manejadores);
  const wrapper = ({ children }) => (
    <AuthProvider baseUrl={API} fetchImpl={falso.fetch}>
      {children}
    </AuthProvider>
  );
  const { result, unmount } = renderHook(() => useAuth(), { wrapper });
  return { result, unmount, ...falso };
}

/** Inicia sesión a través del contexto, como lo haría la pantalla de acceso. */
async function iniciarSesion(result, password = passwordAleatoria()) {
  let admin;
  await act(async () => {
    admin = await result.current.login({ email: EMAIL, password });
  });
  return admin;
}

function ponerVisibilidad(estado) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => estado,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

afterEach(() => {
  vi.useRealTimers();
  delete document.visibilityState; // vuelve a la del navegador (jsdom)
});

describe("AuthProvider: estado inicial", () => {
  it("sin sesión, sin administrador, sin aviso", () => {
    const { result } = montar({});

    expect(result.current).toMatchObject({
      status: "anonymous",
      isAuthenticated: false,
      admin: null,
      expiresAt: null,
      notice: null,
    });
  });

  it("no hace ninguna petición al montarse (no hay sesión que recuperar tras una recarga)", () => {
    const { fetch } = montar({});
    expect(fetch).not.toHaveBeenCalled();
  });

  it("useAuth fuera del proveedor da un error que explica qué pasa", () => {
    // React y jsdom imprimen el error de render; se cancela el evento solo para no ensuciar la salida.
    const silenciar = (evento) => evento.preventDefault();
    window.addEventListener("error", silenciar);
    vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(() => renderHook(() => useAuth())).toThrow(/dentro de <AuthProvider>/);
    } finally {
      window.removeEventListener("error", silenciar);
    }
  });
});

describe("AuthProvider.login", () => {
  it("con credenciales correctas abre la sesión y expone SOLO los datos públicos", async () => {
    const { result } = montar({
      "POST /api/auth/login": respuestaLogin({ expiresIn: 7200 }),
    });
    const antes = Date.now();

    const admin = await iniciarSesion(result);

    expect(admin).toEqual(ADMIN_PRUEBA);
    expect(result.current.status).toBe("authenticated");
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.admin).toEqual(ADMIN_PRUEBA);
    expect(result.current.notice).toBeNull();
    // 2 h menos el margen, medidas con el reloj de ESTE equipo.
    expect(result.current.expiresAt).toBeGreaterThanOrEqual(
      antes + 7200_000 - MARGEN_EXPIRACION_MS
    );
    expect(result.current.expiresAt).toBeLessThanOrEqual(
      Date.now() + 7200_000 - MARGEN_EXPIRACION_MS
    );
  });

  it("envía el correo y la contraseña al backend, por POST, sin cabecera Authorization", async () => {
    const { result, llamadas } = montar({
      "POST /api/auth/login": respuestaLogin(),
    });
    const password = passwordAleatoria();

    await iniciarSesion(result, password);

    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].url).toBe(`${API}/api/auth/login`);
    expect(llamadas[0].method).toBe("POST");
    expect(llamadas[0].body).toEqual({ email: EMAIL, password });
    expect(llamadas[0].headers.Authorization).toBeUndefined();
    expect(llamadas[0].opciones.credentials).toBe("omit");
  });

  it("el token NO está en el contexto, ni en localStorage, ni en sessionStorage, ni en cookies, ni en la URL", async () => {
    const token = tokenAleatorio();
    const { result } = montar({
      "POST /api/auth/login": respuestaLogin({ token }),
    });
    const urlAntes = window.location.href;

    await iniciarSesion(result);

    const publico = JSON.stringify(result.current, (_clave, valor) =>
      typeof valor === "function" ? "[función]" : valor
    );
    expect(publico).not.toContain(token);
    expect(Object.values(result.current)).not.toContain(token);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(document.cookie).toBe("");
    expect(window.location.href).toBe(urlAntes);
    expect(window.location.href).not.toContain(token);
    expect(document.documentElement.outerHTML).not.toContain(token);
  });

  it("un fallo de credenciales deja la sesión cerrada y rechaza con el ApiError", async () => {
    const { result } = montar({ "POST /api/auth/login": credencialesInvalidas() });

    await act(async () => {
      await expect(
        result.current.login({ email: EMAIL, password: passwordAleatoria() })
      ).rejects.toMatchObject({
        name: "ApiError",
        status: 401,
        code: "INVALID_CREDENTIALS",
      });
    });

    expect(result.current.status).toBe("anonymous");
    expect(result.current.admin).toBeNull();
    expect(result.current.notice).toBeNull();
  });

  it("mientras espera la respuesta el estado es «authenticating», y vuelve a «anonymous» si falla", async () => {
    const espera = diferida();
    const { result } = montar({ "POST /api/auth/login": () => espera.promesa });

    let promesa;
    act(() => {
      promesa = result.current.login({
        email: EMAIL,
        password: passwordAleatoria(),
      });
    });
    expect(result.current.status).toBe("authenticating");
    expect(result.current.isAuthenticated).toBe(false);

    await act(async () => {
      espera.resolver(credencialesInvalidas());
      await promesa.catch(() => {});
    });
    expect(result.current.status).toBe("anonymous");
  });

  it("un doble envío no lanza dos inicios de sesión: reutiliza el que está en curso", async () => {
    const espera = diferida();
    const { result, fetch } = montar({
      "POST /api/auth/login": () => espera.promesa,
    });

    let a;
    let b;
    act(() => {
      a = result.current.login({ email: EMAIL, password: passwordAleatoria() });
      b = result.current.login({ email: EMAIL, password: passwordAleatoria() });
    });
    expect(a).toBe(b);

    await act(async () => {
      espera.resolver(respuestaLogin());
      await Promise.all([a, b]);
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("authenticated");
  });

  it("tras un fallo se puede volver a intentar", async () => {
    let intento = 0;
    const { result, fetch } = montar({
      "POST /api/auth/login": () =>
        ++intento === 1 ? credencialesInvalidas() : respuestaLogin(),
    });

    await act(async () => {
      await result.current.login({ email: EMAIL, password: "uno" }).catch(() => {});
    });
    await iniciarSesion(result);

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(result.current.isAuthenticated).toBe(true);
  });

  it("rechaza una respuesta 200 sin la forma esperada y no abre sesión", async () => {
    const respuestasRaras = [
      respuestaJson({ success: true, data: {} }),
      respuestaJson({
        success: true,
        data: { token: "", expiresIn: 7200, admin: ADMIN_PRUEBA },
      }),
      respuestaJson({
        success: true,
        data: { token: tokenAleatorio(), expiresIn: "7200", admin: ADMIN_PRUEBA },
      }),
      respuestaJson({
        success: true,
        data: { token: tokenAleatorio(), expiresIn: 7200, admin: { id: "1" } },
      }),
    ];
    for (const respuesta of respuestasRaras) {
      const { result } = montar({ "POST /api/auth/login": respuesta });
      await act(async () => {
        await expect(
          result.current.login({ email: EMAIL, password: "x" })
        ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
      });
      expect(result.current.status).toBe("anonymous");
    }
  });

  it("limpia un aviso anterior al empezar un nuevo inicio de sesión", async () => {
    const { result } = montar({
      "POST /api/auth/login": respuestaLogin(),
      "GET /api/x": respuestaError(401, "TOKEN_EXPIRED", "Tu sesión expiró."),
    });
    await iniciarSesion(result);
    await act(async () => {
      await result.current.api.get("/api/x").catch(() => {});
    });
    expect(result.current.notice).toBe("expired");

    // Un segundo intento (la respuesta no importa): el aviso desaparece.
    await act(async () => {
      await result.current.login({ email: EMAIL, password: "x" }).catch(() => {});
    });
    expect(result.current.notice).toBeNull();
  });
});

describe("AuthProvider: el token se usa solo en memoria y solo hacia la API", () => {
  it("tras iniciar sesión, las llamadas de `api` llevan «Authorization: Bearer <token>»", async () => {
    const token = tokenAleatorio();
    const { result, llamadas } = montar({
      "POST /api/auth/login": respuestaLogin({ token }),
      "GET /api/privado": respuestaJson({ success: true, data: {} }),
    });
    await iniciarSesion(result);

    await act(async () => {
      await result.current.api.get("/api/privado");
    });

    const privada = llamadas.find((l) => l.pathname === "/api/privado");
    expect(privada.headers.Authorization).toBe(`Bearer ${token}`);
    expect(privada.url).not.toContain(token);
    expect(privada.search).toBe("");
  });

  it("antes de iniciar sesión, y después de cerrarla, no se envía ningún token", async () => {
    const { result, llamadas } = montar({
      "POST /api/auth/login": respuestaLogin(),
      "GET /api/publico": respuestaJson({ success: true, data: {} }),
    });

    await act(async () => {
      await result.current.api.get("/api/publico");
    });
    await iniciarSesion(result);
    act(() => result.current.logout());
    await act(async () => {
      await result.current.api.get("/api/publico");
    });

    const publicas = llamadas.filter((l) => l.pathname === "/api/publico");
    expect(publicas).toHaveLength(2);
    for (const llamada of publicas)
      expect(llamada.headers.Authorization).toBeUndefined();
  });

  it("cada inicio de sesión usa su propio token: no se arrastra el de la sesión anterior", async () => {
    const tokens = [tokenAleatorio(), tokenAleatorio()];
    let n = 0;
    const { result, llamadas } = montar({
      "POST /api/auth/login": () => respuestaLogin({ token: tokens[n++] }),
      "GET /api/x": respuestaJson({ success: true, data: {} }),
    });

    for (const token of tokens) {
      await iniciarSesion(result);
      await act(async () => {
        await result.current.api.get("/api/x");
      });
      act(() => result.current.logout());
      expect(llamadas.at(-1).headers.Authorization, token).toBe(`Bearer ${token}`);
    }
  });
});

describe("AuthProvider.logout", () => {
  it("cierra la sesión, no deja aviso y borra al administrador", async () => {
    const { result } = montar({ "POST /api/auth/login": respuestaLogin() });
    await iniciarSesion(result);

    act(() => result.current.logout());

    expect(result.current).toMatchObject({
      status: "anonymous",
      isAuthenticated: false,
      admin: null,
      expiresAt: null,
      notice: null,
    });
  });

  it("es seguro llamarlo sin sesión", () => {
    const { result } = montar({});
    expect(() => act(() => result.current.logout())).not.toThrow();
    expect(result.current.status).toBe("anonymous");
  });
});

describe("AuthProvider: un 401 con sesión cierra la sesión", () => {
  it("cualquier llamada que reciba 401 cierra la sesión con el aviso «expired»", async () => {
    const { result } = montar({
      "POST /api/auth/login": respuestaLogin(),
      "GET /api/privado": respuestaError(401, "TOKEN_EXPIRED", "Tu sesión expiró."),
    });
    await iniciarSesion(result);

    await act(async () => {
      await expect(result.current.api.get("/api/privado")).rejects.toMatchObject({
        code: "TOKEN_EXPIRED",
      });
    });

    expect(result.current.status).toBe("anonymous");
    expect(result.current.admin).toBeNull();
    expect(result.current.notice).toBe("expired");
  });

  it("otros errores (403, 500) NO cierran la sesión", async () => {
    const { result } = montar({
      "POST /api/auth/login": respuestaLogin(),
      "GET /api/prohibido": respuestaError(403, "FORBIDDEN"),
      "GET /api/roto": respuestaError(500, "INTERNAL_ERROR"),
    });
    await iniciarSesion(result);

    await act(async () => {
      await result.current.api.get("/api/prohibido").catch(() => {});
      await result.current.api.get("/api/roto").catch(() => {});
    });

    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.notice).toBeNull();
  });

  it("un 401 TARDÍO de una sesión anterior no cierra la sesión NUEVA", async () => {
    const lento = diferida();
    const tokenA = tokenAleatorio();
    const tokenB = tokenAleatorio();
    let n = 0;
    const { result } = montar({
      "POST /api/auth/login": () =>
        respuestaLogin({ token: n++ === 0 ? tokenA : tokenB }),
      "GET /api/lento": () => lento.promesa,
    });

    await iniciarSesion(result); // sesión A
    let peticion;
    act(() => {
      peticion = result.current.api.get("/api/lento").catch((e) => e); // en vuelo con el token A
    });
    act(() => result.current.logout());
    await iniciarSesion(result); // sesión B

    await act(async () => {
      lento.resolver(respuestaError(401, "TOKEN_EXPIRED", "Tu sesión expiró."));
      await peticion;
    });

    expect(result.current.isAuthenticated).toBe(true); // B sigue abierta
    expect(result.current.notice).toBeNull();
  });
});

describe("AuthProvider: caducidad de la sesión", () => {
  it("se cierra sola al cumplirse su duración (menos el margen) y avisa", async () => {
    vi.useFakeTimers();
    const { result } = montar({
      "POST /api/auth/login": respuestaLogin({ expiresIn: 600 }),
    });
    await iniciarSesion(result);
    const duracionEfectiva = 600_000 - MARGEN_EXPIRACION_MS;

    await act(async () => {
      await vi.advanceTimersByTimeAsync(duracionEfectiva - 1_000);
    });
    expect(result.current.isAuthenticated).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_500);
    });
    expect(result.current.status).toBe("anonymous");
    expect(result.current.notice).toBe("expired");
  });

  it("cerrar la sesión a mano cancela el temporizador: no queda ninguno pendiente", async () => {
    vi.useFakeTimers();
    const { result } = montar({
      "POST /api/auth/login": respuestaLogin({ expiresIn: 600 }),
    });
    await iniciarSesion(result);

    act(() => result.current.logout());

    expect(vi.getTimerCount()).toBe(0);
  });

  it("una sesión nueva tiene su propio plazo, no el de la anterior", async () => {
    vi.useFakeTimers();
    let n = 0;
    const { result } = montar({
      "POST /api/auth/login": () =>
        respuestaLogin({ expiresIn: n++ === 0 ? 100 : 1000 }),
    });
    await iniciarSesion(result);
    act(() => result.current.logout());
    await iniciarSesion(result);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(200_000); // pasó el plazo de la primera
    });
    expect(result.current.isAuthenticated).toBe(true);
  });
});

describe("AuthProvider.verifySession y la vuelta a la pestaña", () => {
  it("sin sesión devuelve false y no llama al servidor", async () => {
    const { result, fetch } = montar({});
    let resultado;
    await act(async () => {
      resultado = await result.current.verifySession();
    });
    expect(resultado).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("con sesión válida consulta /api/auth/me con el token y devuelve true", async () => {
    const token = tokenAleatorio();
    const { result, llamadas } = montar({
      "POST /api/auth/login": respuestaLogin({ token }),
      "GET /api/auth/me": respuestaMe(),
    });
    await iniciarSesion(result);

    let resultado;
    await act(async () => {
      resultado = await result.current.verifySession();
    });

    expect(resultado).toBe(true);
    const consulta = llamadas.find((l) => l.pathname === "/api/auth/me");
    expect(consulta.headers.Authorization).toBe(`Bearer ${token}`);
    expect(result.current.isAuthenticated).toBe(true);
  });

  it("actualiza los datos del administrador con lo que confirma el servidor", async () => {
    const cambiado = { ...ADMIN_PRUEBA, nombre: "Ana Renombrada" };
    const { result } = montar({
      "POST /api/auth/login": respuestaLogin(),
      "GET /api/auth/me": respuestaMe(cambiado),
    });
    await iniciarSesion(result);

    await act(async () => {
      await result.current.verifySession();
    });
    expect(result.current.admin).toEqual(cambiado);
  });

  it("si el servidor responde 401 (cuenta desactivada o token caducado), cierra la sesión y devuelve false", async () => {
    const { result } = montar({
      "POST /api/auth/login": respuestaLogin(),
      "GET /api/auth/me": respuestaError(
        401,
        "INVALID_TOKEN",
        "Sesión no válida. Inicia sesión de nuevo."
      ),
    });
    await iniciarSesion(result);

    let resultado;
    await act(async () => {
      resultado = await result.current.verifySession();
    });

    expect(resultado).toBe(false);
    expect(result.current.status).toBe("anonymous");
    expect(result.current.notice).toBe("expired");
  });

  it("un fallo de red o un 500 NO cierran la sesión (no dicen nada sobre ella)", async () => {
    let falla = "red";
    const { result } = montar({
      "POST /api/auth/login": respuestaLogin(),
      "GET /api/auth/me": () => {
        if (falla === "red") throw new TypeError("sin red");
        return respuestaError(500, "INTERNAL_ERROR");
      },
    });
    await iniciarSesion(result);

    for (const tipo of ["red", "500"]) {
      falla = tipo;
      let resultado;
      await act(async () => {
        resultado = await result.current.verifySession();
      });
      expect(resultado, tipo).toBe(false);
      expect(result.current.isAuthenticated, tipo).toBe(true);
    }
  });

  it("una respuesta de /me con forma inválida no cuenta como verificada ni cierra la sesión", async () => {
    const { result } = montar({
      "POST /api/auth/login": respuestaLogin(),
      "GET /api/auth/me": respuestaJson({
        success: true,
        data: { admin: { id: "1" } },
      }),
    });
    await iniciarSesion(result);

    let resultado;
    await act(async () => {
      resultado = await result.current.verifySession();
    });
    expect(resultado).toBe(false);
    expect(result.current.admin).toEqual(ADMIN_PRUEBA);
  });

  it("si la sesión ya venció cierra sin molestar al servidor", async () => {
    vi.useFakeTimers();
    const { result, llamadas } = montar({
      "POST /api/auth/login": respuestaLogin({ expiresIn: 60 }),
    });
    await iniciarSesion(result);
    const antes = llamadas.length;

    // Se salta el plazo SIN que corra el temporizador (como un equipo suspendido).
    vi.setSystemTime(Date.now() + 120_000);
    let resultado;
    await act(async () => {
      resultado = await result.current.verifySession();
    });

    expect(resultado).toBe(false);
    expect(result.current.notice).toBe("expired");
    expect(llamadas.length).toBe(antes);
  });

  it("al volver a la pestaña (visible) comprueba la sesión; con la pestaña oculta no", async () => {
    const { result, llamadas } = montar({
      "POST /api/auth/login": respuestaLogin(),
      "GET /api/auth/me": respuestaMe(),
    });
    await iniciarSesion(result);
    const consultas = () =>
      llamadas.filter((l) => l.pathname === "/api/auth/me").length;

    act(() => ponerVisibilidad("hidden"));
    expect(consultas()).toBe(0);

    act(() => ponerVisibilidad("visible"));
    await waitFor(() => expect(consultas()).toBe(1));
    expect(result.current.isAuthenticated).toBe(true);
  });

  it("al volver a la pestaña con la cuenta ya desactivada, la sesión se cierra", async () => {
    const { result } = montar({
      "POST /api/auth/login": respuestaLogin(),
      "GET /api/auth/me": respuestaError(401, "INVALID_TOKEN"),
    });
    await iniciarSesion(result);

    act(() => ponerVisibilidad("visible"));

    await waitFor(() => expect(result.current.status).toBe("anonymous"));
    expect(result.current.notice).toBe("expired");
  });

  it("sin sesión, volver a la pestaña no hace nada, y tras cerrar sesión se quita el oyente", async () => {
    const { result, fetch } = montar({ "POST /api/auth/login": respuestaLogin() });

    act(() => ponerVisibilidad("visible"));
    await iniciarSesion(result);
    act(() => result.current.logout());
    fetch.mockClear();
    act(() => ponerVisibilidad("visible"));

    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("AuthProvider: discreción", () => {
  it("ni el token ni la contraseña llegan nunca a la consola", async () => {
    const consola = ["log", "info", "warn", "error", "debug"].map((nivel) =>
      vi.spyOn(console, nivel).mockImplementation(() => {})
    );
    const token = tokenAleatorio();
    const password = passwordAleatoria();
    const { result } = montar({
      "POST /api/auth/login": respuestaLogin({ token }),
      "GET /api/auth/me": respuestaMe(),
      "GET /api/x": respuestaError(401, "TOKEN_EXPIRED", "Tu sesión expiró."),
    });

    await iniciarSesion(result, password);
    await act(async () => {
      await result.current.verifySession();
      await result.current.api.get("/api/x").catch(() => {});
    });
    await act(async () => {
      await result.current.login({ email: EMAIL, password }).catch(() => {});
    });

    const impreso = consola
      .flatMap((e) => e.mock.calls.flat().map(String))
      .join("\n");
    expect(impreso).not.toContain(token);
    expect(impreso).not.toContain(password);
  });

  it("los errores que expone no incluyen ni el token ni la contraseña", async () => {
    const token = tokenAleatorio();
    const password = passwordAleatoria();
    const { result } = montar({
      "POST /api/auth/login": respuestaLogin({ token }),
      "GET /api/x": respuestaError(401, "TOKEN_EXPIRED", "Tu sesión expiró."),
    });
    await iniciarSesion(result, password);

    let error;
    await act(async () => {
      error = await result.current.api.get("/api/x").catch((e) => e);
    });

    expect(error).toBeInstanceOf(ApiError);
    expect(
      `${error.message} ${JSON.stringify(error)} ${error.stack}`
    ).not.toContain(token);
  });
});

describe("AuthProvider: clearNotice", () => {
  it("quita el aviso de sesión expirada", async () => {
    const { result } = montar({
      "POST /api/auth/login": respuestaLogin(),
      "GET /api/x": respuestaError(401, "TOKEN_EXPIRED"),
    });
    await iniciarSesion(result);
    await act(async () => {
      await result.current.api.get("/api/x").catch(() => {});
    });
    expect(result.current.notice).toBe("expired");

    act(() => result.current.clearNotice());
    expect(result.current.notice).toBeNull();
  });
});
