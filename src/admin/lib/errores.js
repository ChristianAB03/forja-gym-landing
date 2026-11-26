import { ApiError } from "@/lib/api";

/*
 * Convierte un error de la API en lo que se muestra al administrador:
 *
 *   { mensaje, campos }
 *
 * `mensaje` es el texto general (los mensajes de la API ya están en español y
 * son seguros: nunca llevan trazas ni datos internos). `campos` asocia el nombre
 * de un campo del formulario con su problema, a partir de `details` de una
 * respuesta 422/409.
 */
const MENSAJE_INESPERADO = "Ocurrió un error inesperado. Inténtalo de nuevo.";

export function describirError(error) {
  if (!(error instanceof ApiError)) {
    return { mensaje: MENSAJE_INESPERADO, campos: {}, codigo: "UNKNOWN" };
  }

  const campos = {};
  for (const detalle of error.details ?? []) {
    if (
      typeof detalle?.campo === "string" &&
      typeof detalle?.mensaje === "string"
    ) {
      campos[detalle.campo] ??= detalle.mensaje;
    }
  }

  let mensaje = error.message || MENSAJE_INESPERADO;
  if (error.code === "RATE_LIMITED" && error.retryAfter) {
    mensaje = `${mensaje} Vuelve a intentarlo en ${error.retryAfter} segundos.`;
  }
  return { mensaje, campos, codigo: error.code };
}

/**
 * Errores tras los cuales tiene sentido «actualizar la vista previa»: la
 * situación del cliente cambió desde que el administrador la revisó.
 */
export const CODIGOS_DE_SITUACION_CAMBIADA = new Set([
  "RENEWAL_OUTDATED",
  "MEMBERSHIP_CONFLICT",
  "MEMBERSHIP_OVERLAP",
]);
