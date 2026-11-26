/*
 * Cliente HTTP de la API de Forja Gym.
 *
 * Es la ÚNICA pieza del frontend que habla con el backend. Reúne en un solo
 * lugar lo que no debe repetirse (ni olvidarse) en cada llamada:
 *
 *   - la URL base, que sale de VITE_API_URL (pública por diseño: nunca un secreto);
 *   - el token de sesión en la cabecera `Authorization: Bearer …` (jamás en la
 *     URL, el cuerpo ni una cookie), y SOLO hacia la API: las rutas se pegan a
 *     la base, nunca pueden apuntar a otro servidor;
 *   - el formato de los errores ({ success: false, message, code, details }),
 *     convertido en un `ApiError` con un código estable;
 *   - la detección de un 401 con sesión abierta (token caducado o cuenta
 *     desactivada), para que quien guarda la sesión pueda cerrarla.
 *
 * Nada de lo que pasa por aquí se escribe en la consola.
 */

/** Dirección de la API (se incrusta en el bundle al compilar: es pública). */
export const API_URL = import.meta.env.VITE_API_URL;

const HOSTS_LOCALES = new Set(["localhost", "127.0.0.1", "[::1]"]);

// Render Free tarda hasta ~1 minuto en despertar tras 15 minutos sin tráfico:
// un tiempo límite corto convertiría el arranque en frío en un error.
const TIMEOUT_MS = 70_000;

/** Error de una llamada a la API, con un `code` estable para decidir qué mostrar. */
export class ApiError extends Error {
  constructor({ message, status = 0, code = "UNKNOWN", details, retryAfter }) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.retryAfter = retryAfter;
  }
}

const MENSAJES = {
  CONFIG_ERROR: "La conexión con el servidor no está configurada.",
  NETWORK_ERROR:
    "No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.",
  TIMEOUT: "El servidor tardó demasiado en responder. Inténtalo de nuevo.",
  INVALID_RESPONSE:
    "El servidor respondió de forma inesperada. Inténtalo de nuevo.",
  HTTP_ERROR: "No se pudo completar la solicitud. Inténtalo de nuevo.",
};

function errorLocal(code, status = 0) {
  return new ApiError({
    code,
    status,
    message: MENSAJES[code] ?? MENSAJES.HTTP_ERROR,
  });
}

/**
 * Valida VITE_API_URL y la deja como `origen[/ruta]` sin barra final. Devuelve
 * null si no sirve: ausente, no es una URL http(s), lleva usuario, contraseña,
 * parámetros o fragmento, o usa http:// fuera de localhost (el token viajaría
 * sin cifrar).
 */
export function normalizarBaseUrl(valor) {
  if (typeof valor !== "string" || valor.trim() === "") return null;

  let url;
  try {
    url = new URL(valor.trim());
  } catch {
    return null;
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.protocol === "http:" && !HOSTS_LOCALES.has(url.hostname)) return null;
  if (url.username || url.password || url.search || url.hash) return null;

  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

/**
 * Una ruta de la API: empieza por una sola «/», sin espacios, caracteres de
 * control ni «\». Rechaza `//otro-servidor`, `http://…` y `\\…`: la ruta se
 * pega siempre a la URL base y nunca puede cambiar de servidor.
 */
function esRutaValida(ruta) {
  if (typeof ruta !== "string" || !ruta.startsWith("/") || ruta.startsWith("//")) {
    return false;
  }
  for (const caracter of ruta) {
    const codigo = caracter.codePointAt(0);
    if (codigo <= 0x20 || codigo === 0x7f || caracter === "\\") return false;
  }
  return true;
}

const CODIGO_POR_ESTADO = {
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  422: "VALIDATION_ERROR",
  429: "RATE_LIMITED",
};

function segundosDe(valor) {
  const n = Number(valor);
  return /^\d+$/.test(String(valor ?? "").trim()) && n > 0 ? n : undefined;
}

/** Cuerpo JSON de la respuesta, o null si no hay (HTML de un proxy, texto, vacío…). */
async function leerCuerpo(res) {
  const tipo = res.headers?.get?.("content-type") ?? "";
  if (!tipo.includes("application/json")) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function errorDeRespuesta(res, cuerpo) {
  const delApi =
    cuerpo !== null &&
    typeof cuerpo === "object" &&
    cuerpo.success === false &&
    typeof cuerpo.message === "string";

  const code = delApi && typeof cuerpo.code === "string" ? cuerpo.code : null;
  return new ApiError({
    status: res.status,
    code:
      code ??
      CODIGO_POR_ESTADO[res.status] ??
      (res.status >= 500 ? "SERVER_ERROR" : "HTTP_ERROR"),
    message: delApi ? cuerpo.message : MENSAJES.HTTP_ERROR,
    details: delApi && Array.isArray(cuerpo.details) ? cuerpo.details : undefined,
    retryAfter: segundosDe(res.headers?.get?.("retry-after")),
  });
}

/**
 * @param {object} [opciones]
 * @param {string} [opciones.baseUrl]      URL de la API (por defecto, VITE_API_URL).
 * @param {() => (string|null)} [opciones.getToken]  Devuelve el token de la sesión, si hay.
 * @param {(info: { error: ApiError, token: string }) => void} [opciones.onUnauthorized]
 *        Se llama cuando una petición CON token recibe un 401.
 * @param {typeof fetch} [opciones.fetchImpl]  Solo para pruebas.
 * @param {number} [opciones.timeoutMs]
 */
export function createApiClient({
  baseUrl = API_URL,
  getToken = () => null,
  onUnauthorized,
  fetchImpl,
  timeoutMs = TIMEOUT_MS,
} = {}) {
  const base = normalizarBaseUrl(baseUrl);
  const llamar = fetchImpl ?? ((...argumentos) => globalThis.fetch(...argumentos));

  /**
   * @param {string} ruta  p. ej. "/api/auth/me"
   * @param {object} [opciones]
   * @param {string} [opciones.method]
   * @param {unknown} [opciones.body]    se envía como JSON
   * @param {boolean} [opciones.auth]    false = no adjuntar el token (p. ej. el login)
   * @param {AbortSignal} [opciones.signal]
   * @returns {Promise<{ success: true, message?: string, data?: any }>}
   */
  async function request(ruta, { method = "GET", body, auth = true, signal } = {}) {
    if (!base) throw errorLocal("CONFIG_ERROR");
    if (!esRutaValida(ruta)) throw new TypeError("Ruta de la API no válida.");

    const token = auth ? getToken() : null;
    const headers = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = `Bearer ${token}`;

    // Un solo AbortController reúne el tiempo límite y la cancelación de quien llama.
    const controlador = new AbortController();
    let caducado = false;
    const temporizador = setTimeout(() => {
      caducado = true;
      controlador.abort();
    }, timeoutMs);
    const cancelar = () => controlador.abort();
    if (signal?.aborted) controlador.abort();
    signal?.addEventListener("abort", cancelar, { once: true });

    try {
      const res = await llamar(`${base}${ruta}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: "omit", // sin cookies: la sesión viaja solo en la cabecera
        cache: "no-store",
        redirect: "error", // la API no redirige; un redirect no debe llevarse el token a otro sitio
        signal: controlador.signal,
      });
      const cuerpo = await leerCuerpo(res);

      if (!res.ok) {
        const error = errorDeRespuesta(res, cuerpo);
        if (res.status === 401 && token) onUnauthorized?.({ error, token });
        throw error;
      }
      if (
        cuerpo === null ||
        typeof cuerpo !== "object" ||
        cuerpo.success !== true
      ) {
        throw errorLocal("INVALID_RESPONSE", res.status);
      }
      return cuerpo;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      if (caducado) throw errorLocal("TIMEOUT");
      if (signal?.aborted) throw err; // lo canceló quien llamó (p. ej. un desmontaje): no es un fallo de red
      throw errorLocal("NETWORK_ERROR");
    } finally {
      clearTimeout(temporizador);
      signal?.removeEventListener("abort", cancelar);
    }
  }

  return {
    request,
    get: (ruta, opciones) => request(ruta, { ...opciones, method: "GET" }),
    post: (ruta, body, opciones) =>
      request(ruta, { ...opciones, method: "POST", body }),
    put: (ruta, body, opciones) =>
      request(ruta, { ...opciones, method: "PUT", body }),
    patch: (ruta, body, opciones) =>
      request(ruta, { ...opciones, method: "PATCH", body }),
    delete: (ruta, opciones) => request(ruta, { ...opciones, method: "DELETE" }),
  };
}
