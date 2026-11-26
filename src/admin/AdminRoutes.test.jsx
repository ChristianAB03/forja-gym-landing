import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import {
  MemoryRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdminApp from "@/admin/AdminApp";
import { AdminRoutes } from "@/admin/AdminRoutes";
import { AuthProvider } from "@/admin/auth/AuthProvider";
import { PrivateRoute } from "@/admin/auth/PrivateRoute";
import { useAuth } from "@/admin/auth/useAuth";
import { LoginPage } from "@/admin/pages/LoginPage";
import {
  API,
  crearFetchFalso,
  passwordAleatoria,
  respuestaError,
  respuestaJson,
  respuestaLogin,
} from "@/test/fakeApi";
import { respuestaDashboard } from "@/admin/testing/panel";

const EMAIL = "ana@forja-prueba.test";

function MostrarRuta() {
  const { pathname } = useLocation();
  return <p data-testid="ruta">{pathname}</p>;
}

const ruta = () => screen.getByTestId("ruta").textContent;

/** Árbol de rutas con pantallas privadas propias, para probar la puerta sin depender del panel real. */
function Arbol({ privadas }) {
  return (
    <Routes>
      <Route path="/admin/login" element={<LoginPage />} />
      <Route path="/admin" element={<PrivateRoute />}>
        {privadas}
      </Route>
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  );
}

function montar({
  arbol = <AdminRoutes />,
  entrada = "/admin",
  manejadores = {},
} = {}) {
  const falso = crearFetchFalso({
    "POST /api/auth/login": respuestaLogin(),
    "GET /api/admin/dashboard": respuestaDashboard(),
    ...manejadores,
  });
  const usuario = userEvent.setup({ delay: null });
  render(
    <MemoryRouter initialEntries={[entrada]}>
      <AuthProvider baseUrl={API} fetchImpl={falso.fetch}>
        {arbol}
        <MostrarRuta />
      </AuthProvider>
    </MemoryRouter>
  );
  return { usuario, ...falso };
}

async function iniciarSesion(usuario) {
  await usuario.type(screen.getByLabelText("Correo electrónico"), EMAIL);
  await usuario.type(screen.getByLabelText("Contraseña"), passwordAleatoria());
  await usuario.click(screen.getByRole("button", { name: "Entrar" }));
}

/** Pantalla privada que avisa al MONTARSE: si nunca se monta, `alMontar` no se llama. */
function Secreto({ alMontar, texto = "contenido secreto" }) {
  useEffect(() => {
    alMontar();
  }, [alMontar]);
  return <p>{texto}</p>;
}

afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState({}, "", "/");
});

describe("rutas privadas: sin sesión", () => {
  it("/admin lleva al acceso y NADA de lo privado llega a montarse", async () => {
    const alMontar = vi.fn();
    montar({
      arbol: (
        <Arbol
          privadas={<Route index element={<Secreto alMontar={alMontar} />} />}
        />
      ),
    });

    expect(
      await screen.findByRole("heading", { name: "Entrar al panel" })
    ).toBeTruthy();
    expect(ruta()).toBe("/admin/login");
    expect(screen.queryByText("contenido secreto")).toBeNull();
    expect(alMontar).not.toHaveBeenCalled();
  });

  it("cualquier ruta del panel (también las inventadas o muy anidadas) acaba en el acceso", () => {
    for (const entrada of [
      "/admin",
      "/admin/",
      "/admin/clientes",
      "/admin/a/b/c",
      "/admin/inventada",
    ]) {
      const { unmount } = render(
        <MemoryRouter initialEntries={[entrada]}>
          <AuthProvider baseUrl={API} fetchImpl={crearFetchFalso({}).fetch}>
            <AdminRoutes />
            <MostrarRuta />
          </AuthProvider>
        </MemoryRouter>
      );
      expect(ruta(), entrada).toBe("/admin/login");
      unmount();
    }
  });

  it("el panel real no muestra ni un dato sin sesión", () => {
    montar({ entrada: "/admin" });
    expect(screen.queryByText(/Hola,/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Cerrar sesión/ })).toBeNull();
    expect(screen.queryByText(EMAIL)).toBeNull();
  });
});

describe("rutas privadas: con sesión", () => {
  it("tras iniciar sesión se entra al panel, y se puede salir con «Cerrar sesión»", async () => {
    const { usuario } = montar({ entrada: "/admin/login" });
    await iniciarSesion(usuario);

    await screen.findByRole("heading", { name: "Hola, Ana" });
    expect(ruta()).toBe("/admin");

    await usuario.click(screen.getByRole("button", { name: /Cerrar sesión/ }));

    expect(
      await screen.findByRole("heading", { name: "Entrar al panel" })
    ).toBeTruthy();
    expect(ruta()).toBe("/admin/login");
    expect(screen.queryByText(/Hola,/)).toBeNull();
    // Cerrar sesión a mano no es una expiración: sin aviso.
    expect(screen.queryByText(/sesión expiró/i)).toBeNull();
  });

  it("al cerrar sesión no se puede volver al panel (ni navegando a mano ni «hacia atrás»)", async () => {
    let navegar;
    // La función de navegación se entrega desde un efecto (no se reasigna durante el render).
    function Navegador({ entregar }) {
      const navegarAqui = useNavigate();
      useEffect(() => {
        entregar(navegarAqui);
      }, [entregar, navegarAqui]);
      return null;
    }
    const { usuario } = montar({
      arbol: (
        <>
          <Navegador
            entregar={(funcion) => {
              navegar = funcion;
            }}
          />
          <AdminRoutes />
        </>
      ),
      entrada: "/admin/login",
    });
    await iniciarSesion(usuario);
    await screen.findByRole("heading", { name: "Hola, Ana" });
    await usuario.click(screen.getByRole("button", { name: /Cerrar sesión/ }));
    await screen.findByRole("heading", { name: "Entrar al panel" });

    act(() => navegar("/admin"));
    expect(ruta()).toBe("/admin/login");
    act(() => navegar(-1));
    expect(ruta()).toBe("/admin/login");
    expect(screen.queryByText(/Hola,/)).toBeNull();
  });

  it("tras iniciar sesión vuelve a la ruta privada que se quería abrir", async () => {
    const alMontar = vi.fn();
    const { usuario } = montar({
      arbol: (
        <Arbol
          privadas={
            <>
              <Route index element={<p>inicio privado</p>} />
              <Route
                path="clientes"
                element={<Secreto alMontar={alMontar} texto="lista de clientes" />}
              />
            </>
          }
        />
      ),
      entrada: "/admin/clientes",
    });

    expect(ruta()).toBe("/admin/login");
    expect(alMontar).not.toHaveBeenCalled();
    await iniciarSesion(usuario);

    expect(await screen.findByText("lista de clientes")).toBeTruthy();
    expect(ruta()).toBe("/admin/clientes");
  });

  it("ignora un destino de retorno que no sea una ruta interna del panel (no hay redirección abierta)", async () => {
    for (const from of [
      { pathname: "//evil.example.com" },
      { pathname: "https://evil.example.com" },
      { pathname: "/" },
      { pathname: "/admin/login" },
      { pathname: "/admin//evil.example.com" },
    ]) {
      const falso = crearFetchFalso({ "POST /api/auth/login": respuestaLogin() });
      const usuario = userEvent.setup({ delay: null });
      const { unmount } = render(
        <MemoryRouter
          initialEntries={[{ pathname: "/admin/login", state: { from } }]}
        >
          <AuthProvider baseUrl={API} fetchImpl={falso.fetch}>
            <AdminRoutes />
            <MostrarRuta />
          </AuthProvider>
        </MemoryRouter>
      );

      await iniciarSesion(usuario);

      await screen.findByRole("heading", { name: "Hola, Ana" });
      expect(ruta(), JSON.stringify(from)).toBe("/admin");
      unmount();
    }
  });
});

describe("rutas privadas: la sesión se pierde sola", () => {
  it("al cumplirse su duración, la pantalla privada desaparece y se vuelve al acceso con el aviso", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const alMontar = vi.fn();
    const { usuario } = montar({
      arbol: (
        <Arbol
          privadas={<Route index element={<Secreto alMontar={alMontar} />} />}
        />
      ),
      entrada: "/admin/login",
      manejadores: { "POST /api/auth/login": respuestaLogin({ expiresIn: 600 }) },
    });
    await iniciarSesion(usuario);
    expect(await screen.findByText("contenido secreto")).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(600_000);
    });

    expect(
      await screen.findByRole("heading", { name: "Entrar al panel" })
    ).toBeTruthy();
    expect(screen.queryByText("contenido secreto")).toBeNull();
    expect(
      screen.getByText("Tu sesión expiró. Inicia sesión de nuevo.")
    ).toBeTruthy();
    expect(ruta()).toBe("/admin/login");
  });

  it("si una petición del panel recibe 401 (token caducado o cuenta desactivada), se vuelve al acceso con el aviso", async () => {
    function Consulta() {
      const { api } = useAuth();
      return (
        <button
          type="button"
          onClick={() => api.get("/api/privado").catch(() => {})}
        >
          consultar
        </button>
      );
    }
    const { usuario } = montar({
      arbol: <Arbol privadas={<Route index element={<Consulta />} />} />,
      entrada: "/admin/login",
      manejadores: { "GET /api/privado": respuestaError(401, "INVALID_TOKEN") },
    });
    await iniciarSesion(usuario);
    await usuario.click(await screen.findByRole("button", { name: "consultar" }));

    expect(
      await screen.findByRole("heading", { name: "Entrar al panel" })
    ).toBeTruthy();
    expect(
      screen.getByText("Tu sesión expiró. Inicia sesión de nuevo.")
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "consultar" })).toBeNull();
  });

  it("un 403 en el panel no cierra la sesión", async () => {
    function Consulta() {
      const { api } = useAuth();
      return (
        <button
          type="button"
          onClick={() => api.get("/api/privado").catch(() => {})}
        >
          consultar
        </button>
      );
    }
    const { usuario } = montar({
      arbol: <Arbol privadas={<Route index element={<Consulta />} />} />,
      entrada: "/admin/login",
      manejadores: { "GET /api/privado": respuestaError(403, "FORBIDDEN") },
    });
    await iniciarSesion(usuario);
    await usuario.click(await screen.findByRole("button", { name: "consultar" }));

    expect(screen.getByRole("button", { name: "consultar" })).toBeTruthy();
    expect(ruta()).toBe("/admin");
  });
});

describe("panel de gestión (etapa 5)", () => {
  it("tras entrar muestra el resumen real y la navegación de los tres módulos, sin textos provisionales", async () => {
    const { usuario, llamadas } = montar({ entrada: "/admin/login" });
    await iniciarSesion(usuario);
    await screen.findByRole("heading", { name: "Hola, Ana" });

    // El resumen sale de la API (no de cifras escritas en la página).
    expect(await screen.findByText("Clientes activos")).toBeTruthy();
    expect(llamadas.some((l) => l.clave === "GET /api/admin/dashboard")).toBe(true);
    expect(screen.queryByText(/próxima etapa/i)).toBeNull();

    // La navegación PROPIA del panel: los tres módulos, en la barra lateral y en la inferior.
    for (const nombre of ["Resumen", "Clientes", "Mensualidades"]) {
      expect(screen.getAllByRole("link", { name: nombre })).toHaveLength(2);
    }
  });

  it("la barra del panel solo lleva a pantallas del panel (nada del sitio público)", async () => {
    const { usuario } = montar({ entrada: "/admin/login" });
    await iniciarSesion(usuario);
    await screen.findByRole("heading", { name: "Hola, Ana" });

    const destinos = screen
      .getAllByRole("navigation", { name: "Secciones del panel" })
      .flatMap((nav) =>
        [...nav.querySelectorAll("a")].map((a) => a.getAttribute("href"))
      );
    expect(new Set(destinos)).toEqual(
      new Set(["/admin", "/admin/clientes", "/admin/mensualidades"])
    );
  });

  it("avisa de que la sesión vive solo en la pestaña (recargar obliga a entrar de nuevo)", async () => {
    const { usuario } = montar({ entrada: "/admin/login" });
    await iniciarSesion(usuario);

    expect(
      await screen.findByText(
        /si recargas la página tendrás que iniciar sesión de nuevo/i
      )
    ).toBeTruthy();
  });
});

describe("AdminApp (la entrada real, con el historial del navegador)", () => {
  it("abrir /admin sin sesión deja la URL del navegador en /admin/login", async () => {
    window.history.pushState({}, "", "/admin");
    render(<AdminApp />);

    expect(
      await screen.findByRole("heading", { name: "Entrar al panel" })
    ).toBeTruthy();
    expect(window.location.pathname).toBe("/admin/login");
  });

  it("una recarga (volver a montar la app) pierde la sesión: hay que entrar de nuevo", async () => {
    // Sin API configurada en las pruebas: se simula la sesión con un proveedor propio.
    const falso = crearFetchFalso({
      "POST /api/auth/login": respuestaJson(
        JSON.parse(JSON.stringify(respuestaLoginComoObjeto()))
      ),
    });
    const usuario = userEvent.setup({ delay: null });
    const { unmount } = render(
      <MemoryRouter initialEntries={["/admin/login"]}>
        <AuthProvider baseUrl={API} fetchImpl={falso.fetch}>
          <AdminRoutes />
        </AuthProvider>
      </MemoryRouter>
    );
    await iniciarSesion(usuario);
    await screen.findByRole("heading", { name: "Hola, Ana" });
    unmount(); // = cerrar o recargar la pestaña

    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AuthProvider baseUrl={API} fetchImpl={falso.fetch}>
          <AdminRoutes />
        </AuthProvider>
      </MemoryRouter>
    );
    expect(
      await screen.findByRole("heading", { name: "Entrar al panel" })
    ).toBeTruthy();
  });
});

function respuestaLoginComoObjeto() {
  return {
    success: true,
    message: "Inicio de sesión correcto.",
    data: {
      token: "eyJa.eyJb.firma",
      tokenType: "Bearer",
      expiresIn: 7200,
      expiresAt: new Date(Date.now() + 7200_000).toISOString(),
      admin: {
        id: "65f1a2b3c4d5e6f708192a3b",
        nombre: "Ana Prueba",
        email: EMAIL,
        rol: "admin",
      },
    },
  };
}
