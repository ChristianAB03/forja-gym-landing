import { createApiClient } from "@/lib/api";

/*
 * La consulta pública de mensualidad: lo único que el sitio le pide al backend
 * sin que nadie haya iniciado sesión.
 *
 *   POST /api/public/consulta-mensualidad
 *   { "cedula": "1012345678", "ultimosDigitosTelefono": "4567" }
 *
 * - Es POST para que los datos NO viajen en la URL (que se registra y se guarda en
 *   historiales). Van solo en el cuerpo y nunca se escriben en la consola.
 * - No lleva sesión ni cookies (`auth: false`; el cliente HTTP ya omite las cookies).
 * - El backend es la autoridad: comprueba la identidad y calcula el estado, los
 *   días y el valor. Aquí solo se envía y se devuelve lo que responde.
 * - Nada de esto se guarda en el navegador: ni los datos ni el resultado.
 */
const RUTA = "/api/public/consulta-mensualidad";

let clientePorDefecto;
const cliente = () => (clientePorDefecto ??= createApiClient());

/**
 * El documento como lo guarda el sistema: sin espacios, puntos ni guiones, y en
 * mayúsculas («1.012.345.678» -> «1012345678»). Es la misma regla que aplica el
 * backend (`normalizarDocumento`), que vuelve a validarlo todo.
 */
export function normalizarCedulaEscrita(texto) {
  return String(texto ?? "")
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[\s.-]/g, "");
}

/**
 * El formato que el sistema admite para un documento: de 5 a 20 letras o números
 * (las letras, por los pasaportes que ya se registran).
 */
export const FORMATO_CEDULA = /^[A-Z0-9]{5,20}$/;

/** Los 4 dígitos escritos (sin espacios alrededor), como los espera el backend. */
export function normalizarDigitosEscritos(texto) {
  return String(texto ?? "")
    .normalize("NFKC")
    .trim();
}

export const FORMATO_DIGITOS = /^\d{4}$/;

/**
 * @param {object} datos
 * @param {string} datos.cedula                  ya normalizada
 * @param {string} datos.ultimosDigitosTelefono  ya normalizados
 * @param {object} [opciones]
 * @param {AbortSignal} [opciones.signal]
 * @param {ReturnType<typeof createApiClient>} [opciones.api]  solo para pruebas
 * @returns {Promise<{ cliente: { nombre: string }, mensualidad: object }>}
 */
export async function consultarMensualidad(
  { cedula, ultimosDigitosTelefono },
  { signal, api = cliente() } = {}
) {
  const cuerpo = { cedula, ultimosDigitosTelefono };
  const respuesta = await api.post(RUTA, cuerpo, { auth: false, signal });
  return respuesta.data;
}

/**
 * Traduce un fallo de la consulta a lo único que la pantalla necesita saber. La
 * pantalla decide los textos; ninguno sale del servidor tal cual, salvo el aviso
 * del límite de consultas (que el backend redacta con las cifras reales).
 *
 *   sin_resultado  los datos no coinciden con ninguna mensualidad que mostrar (el
 *                  backend responde igual a todos los casos, a propósito)
 *   formato        un dato no tiene un formato válido (`campos`: cuáles)
 *   limite         demasiadas consultas desde esta conexión (con `segundos` de espera)
 *   no_disponible  el servicio o su base de datos no están disponibles
 *   sin_conexion   no hubo respuesta (sin internet, servidor dormido o caído)
 *   error          cualquier otro fallo
 */
export function clasificarErrorDeConsulta(error) {
  const status = error?.status ?? 0;
  const code = error?.code;

  if (status === 404 && code === "LOOKUP_NOT_FOUND")
    return { tipo: "sin_resultado" };
  if (status === 422) {
    const campos = Array.isArray(error.details)
      ? error.details.map((detalle) => detalle?.campo)
      : [];
    return { tipo: "formato", campos };
  }
  if (status === 429) {
    return {
      tipo: "limite",
      segundos: Number.isInteger(error.retryAfter) ? error.retryAfter : undefined,
      mensaje: code === "RATE_LIMITED" ? error.message : undefined,
    };
  }
  if (
    status === 503 ||
    code === "DATABASE_UNAVAILABLE" ||
    code === "CONFIG_ERROR"
  ) {
    return { tipo: "no_disponible" };
  }
  if (code === "NETWORK_ERROR" || code === "TIMEOUT")
    return { tipo: "sin_conexion" };
  return { tipo: "error" };
}
