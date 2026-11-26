import { randomBytes } from "node:crypto";
import { vi } from "vitest";

/*
 * Utilidades para probar el frontend contra una API FALSA: ningún servidor ni
 * red. Los datos (tokens, correos) son inventados y se generan al azar en cada
 * ejecución: no hay ninguna credencial escrita en el repositorio.
 */

export const API = "https://api.forja-prueba.test";

export const ADMIN_PRUEBA = Object.freeze({
  id: "65f1a2b3c4d5e6f708192a3b",
  nombre: "Ana Prueba",
  email: "ana@forja-prueba.test",
  rol: "admin",
});

/** Un token con la forma de un JWT (tres segmentos) pero inventado. */
export const tokenAleatorio = () =>
  ["eyJ", "", ""]
    .map((inicio) => `${inicio}${randomBytes(18).toString("base64url")}`)
    .join(".");

export const passwordAleatoria = () => `Zq${randomBytes(15).toString("base64url")}`;

/** Una respuesta JSON de la API (mismo formato que el backend). */
export function respuestaJson(cuerpo, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

export const cuerpoLogin = ({
  token = tokenAleatorio(),
  expiresIn = 7200,
  admin = ADMIN_PRUEBA,
} = {}) => ({
  success: true,
  message: "Inicio de sesión correcto.",
  data: {
    token,
    tokenType: "Bearer",
    expiresIn,
    expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
    admin,
  },
});

export const respuestaLogin = (opciones) => respuestaJson(cuerpoLogin(opciones));

export const respuestaMe = (admin = ADMIN_PRUEBA) =>
  respuestaJson({ success: true, message: "Sesión válida.", data: { admin } });

export const respuestaError = (
  status,
  code,
  message = "Error de prueba.",
  extra = {},
  headers = {}
) =>
  respuestaJson({ success: false, message, code, ...extra }, { status, headers });

export const credencialesInvalidas = () =>
  respuestaError(401, "INVALID_CREDENTIALS", "Correo o contraseña incorrectos.");

/**
 * Un fetch falso. `manejadores` asocia «MÉTODO /ruta» con una Response, o con
 * una función `(llamada) => Response | Promise<Response>` (puede lanzar para
 * simular un fallo de red). Registra cada llamada: método, ruta, cabeceras y
 * cuerpo ya interpretado.
 */
export function crearFetchFalso(manejadores = {}) {
  const llamadas = [];

  const fetchFalso = vi.fn(async (url, opciones = {}) => {
    const { pathname, search } = new URL(url);
    const method = opciones.method ?? "GET";
    const llamada = {
      url,
      pathname,
      search,
      method,
      clave: `${method} ${pathname}`,
      headers: { ...opciones.headers },
      body: opciones.body === undefined ? undefined : JSON.parse(opciones.body),
      opciones,
    };
    llamadas.push(llamada);

    const manejador = manejadores[llamada.clave];
    if (manejador === undefined) {
      throw new Error(`La prueba no preparó una respuesta para ${llamada.clave}`);
    }
    return typeof manejador === "function" ? manejador(llamada) : manejador.clone();
  });

  return { fetch: fetchFalso, llamadas };
}

/** Una promesa que se resuelve o rechaza «a mano»: para congelar una petición en vuelo. */
export function diferida() {
  let resolver;
  let rechazar;
  const promesa = new Promise((res, rej) => {
    resolver = res;
    rechazar = rej;
  });
  return { promesa, resolver, rechazar };
}
