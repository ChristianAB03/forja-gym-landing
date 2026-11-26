import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { vi } from "vitest";
import { AdminRoutes } from "@/admin/AdminRoutes";
import { AuthContext } from "@/admin/auth/AuthContext";
import { createApiClient } from "@/lib/api";
import { ADMIN_PRUEBA, API, crearFetchFalso, respuestaJson } from "@/test/fakeApi";

/*
 * Utilidades para probar las pantallas del panel (etapa 5) sin servidor: una API
 * FALSA que devuelve el MISMO formato que el backend real, y una sesión ya
 * iniciada. Los datos son inventados; ninguna credencial real.
 */

/** Respuesta correcta de la API: { success: true, message, data }. */
export const ok = (data, { status = 200, message = "Correcto." } = {}) =>
  respuestaJson({ success: true, message, data }, { status });

let contador = 0;
/** Un identificador con la forma de un ObjectId (24 caracteres hexadecimales). */
export const idDePrueba = () => (++contador).toString(16).padStart(24, "a");

export function paginacion(total, { pagina = 1, limite = 20 } = {}) {
  return {
    pagina,
    limite,
    total,
    totalPaginas: Math.max(1, Math.ceil(total / limite)),
  };
}

/** Una mensualidad tal como la devuelve la API del panel. */
export function mensualidadApi(extra = {}) {
  return {
    id: idDePrueba(),
    clienteId: "c".repeat(24),
    modalidad: "mensual",
    modalidadNombre: "Mensual",
    duracionMeses: 1,
    fechaInicio: "2027-03-10",
    fechaVencimiento: "2027-04-09",
    valor: 70000,
    valorRenovacion: 70000,
    estado: "vigente",
    diasRestantes: 30,
    esUltima: true,
    enCurso: true,
    createdAt: "2027-03-10T15:00:00.000Z",
    updatedAt: "2027-03-10T15:00:00.000Z",
    ...extra,
  };
}

/** Un cliente tal como lo devuelve la API del panel (con su última mensualidad o null). */
export function clienteApi(extra = {}) {
  return {
    id: idDePrueba(),
    nombre: "Ana Pérez",
    documento: "1012345678",
    codigoCliente: "FGK7M3P9XQ2R",
    telefono: null,
    email: null,
    activo: true,
    createdAt: "2027-03-01T15:00:00.000Z",
    updatedAt: "2027-03-01T15:00:00.000Z",
    ultimaMensualidad: null,
    ...extra,
  };
}

export const listaDeClientes = (items, { total = items.length, pagina = 1 } = {}) =>
  ok({ items, paginacion: paginacion(total, { pagina }) });

export const listaDeMensualidades = (
  items,
  { total = items.length, pagina = 1 } = {}
) => ok({ items, paginacion: paginacion(total, { pagina }) });

/** Una fila del listado de mensualidades: la mensualidad + su cliente resumido. */
export function filaDeMensualidad({ cliente = {}, ...mensualidad } = {}) {
  const c = clienteApi(cliente);
  return mensualidadApi({
    clienteId: c.id,
    cliente: {
      id: c.id,
      nombre: c.nombre,
      codigoCliente: c.codigoCliente,
      activo: c.activo,
    },
    ...mensualidad,
  });
}

export function cuerpoDashboard(extra = {}) {
  return {
    hoy: "2027-03-10",
    clientes: { total: 5, activos: 4, inactivos: 1 },
    mensualidades: { vigentes: 1, porVencer: 1, vencidas: 1, sinMensualidad: 1 },
    proximosVencimientos: [],
    ...extra,
  };
}
export const respuestaDashboard = (extra) => ok(cuerpoDashboard(extra));

export const TARIFAS = [
  { modalidad: "mensual", nombre: "Mensual", duracionMeses: 1, valor: 70000 },
  { modalidad: "semestral", nombre: "Semestral", duracionMeses: 6, valor: 350000 },
  { modalidad: "anual", nombre: "Anual", duracionMeses: 12, valor: 700000 },
];
export const respuestaTarifas = () => ok({ tarifas: TARIFAS });

/** Un error de la API (mismo formato que el backend). */
export const errorApi = (status, code, message, details) =>
  respuestaJson(
    { success: false, message, code, ...(details ? { details } : {}) },
    { status }
  );

function MostrarRuta() {
  const { pathname, search } = useLocation();
  return <p data-testid="ruta">{`${pathname}${search}`}</p>;
}

/**
 * Monta el panel completo (rutas, armazón y pantallas) con UNA SESIÓN YA ABIERTA
 * y una API falsa. `entrada` es la ruta inicial (con su query string).
 * Devuelve el usuario simulado, las llamadas hechas a la API y `logout`.
 */
export function montarPanel({ entrada = "/admin", manejadores = {} } = {}) {
  const falso = crearFetchFalso(manejadores);
  const api = createApiClient({
    baseUrl: API,
    fetchImpl: falso.fetch,
    getToken: () => "token-de-prueba",
  });
  const logout = vi.fn();
  const usuario = userEvent.setup({ delay: null });

  const sesion = {
    status: "authenticated",
    isAuthenticated: true,
    admin: ADMIN_PRUEBA,
    expiresAt: Date.now() + 7_200_000,
    notice: null,
    login: vi.fn(),
    logout,
    verifySession: vi.fn(),
    clearNotice: vi.fn(),
    api,
  };

  const resultado = render(
    <MemoryRouter initialEntries={[entrada]}>
      <AuthContext.Provider value={sesion}>
        <AdminRoutes />
        <MostrarRuta />
      </AuthContext.Provider>
    </MemoryRouter>
  );
  return { usuario, logout, ...falso, ...resultado };
}

/** La ruta actual (ruta + query string) del enrutador de la prueba. */
export const rutaActual = (screen) => screen.getByTestId("ruta").textContent;

/** Las llamadas hechas a una ruta de la API, con su query string ya interpretada. */
export function llamadasA(llamadas, clave) {
  return llamadas
    .filter((l) => l.clave === clave)
    .map((l) => ({
      ...l,
      query: Object.fromEntries(new URLSearchParams(l.search)),
    }));
}
