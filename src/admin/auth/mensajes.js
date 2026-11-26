/*
 * Qué se le dice a la persona cuando el inicio de sesión falla.
 *
 * El texto sale del `code` estable de la API, no del mensaje del servidor: así
 * el frontend controla lo que muestra y no depende de cómo esté redactado el
 * backend. Un fallo de credenciales es SIEMPRE el mismo mensaje.
 */

export const MENSAJE_CREDENCIALES = "Correo o contraseña incorrectos.";

const POR_CODIGO = {
  INVALID_CREDENTIALS: MENSAJE_CREDENCIALES,
  NETWORK_ERROR:
    "No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.",
  TIMEOUT: "El servidor tardó demasiado en responder. Inténtalo de nuevo.",
  DATABASE_UNAVAILABLE:
    "El servicio no está disponible por el momento. Inténtalo de nuevo en unos segundos.",
  CONFIG_ERROR:
    "La conexión con el servidor no está configurada. Avisa a quien administra el sitio.",
  INVALID_RESPONSE:
    "El servidor respondió de forma inesperada. Inténtalo de nuevo.",
};

const GENERICO = "No se pudo iniciar sesión. Inténtalo de nuevo.";

/** «en 1 minuto», «en 14 minutos», «en unos segundos». */
function esperaLegible(segundos) {
  if (!segundos) return "en unos minutos";
  if (segundos < 60) return "en unos segundos";
  const minutos = Math.ceil(segundos / 60);
  return `en ${minutos} ${minutos === 1 ? "minuto" : "minutos"}`;
}

/**
 * @param {unknown} error  normalmente un ApiError
 * @returns {{ mensaje: string, campos: { email?: string, password?: string } }}
 *   `campos`: errores que corresponden a un campo concreto (validación del servidor).
 */
export function describirErrorDeLogin(error) {
  const code = error?.code;

  if (code === "RATE_LIMITED") {
    return {
      mensaje: `Demasiados intentos. Vuelve a intentarlo ${esperaLegible(error.retryAfter)}.`,
      campos: {},
    };
  }

  if (code === "VALIDATION_ERROR") {
    const campos = {};
    for (const detalle of Array.isArray(error.details) ? error.details : []) {
      if (detalle?.campo === "email")
        campos.email = "Revisa el correo electrónico.";
      if (detalle?.campo === "password") campos.password = "Revisa la contraseña.";
    }
    return {
      mensaje: Object.keys(campos).length > 0 ? "" : "Revisa los datos ingresados.",
      campos,
    };
  }

  if (error?.status >= 500 && !POR_CODIGO[code]) {
    return {
      mensaje: "El servidor tuvo un problema. Inténtalo de nuevo en unos minutos.",
      campos: {},
    };
  }

  return { mensaje: POR_CODIGO[code] ?? GENERICO, campos: {} };
}
