const DEFAULT_CODES = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  405: "METHOD_NOT_ALLOWED",
  409: "CONFLICT",
  413: "PAYLOAD_TOO_LARGE",
  415: "UNSUPPORTED_MEDIA_TYPE",
  422: "UNPROCESSABLE_ENTITY",
  429: "TOO_MANY_REQUESTS",
  503: "SERVICE_UNAVAILABLE",
};

/**
 * Error "esperado": lleva el código HTTP y un mensaje que SÍ es seguro mostrar
 * al cliente. El manejador central (middlewares/errorHandler.js) lo convierte
 * en la respuesta JSON; cualquier otro error se trata como un fallo interno.
 *
 *   throw new AppError(404, "Cliente no encontrado");
 *   throw new AppError(422, "Datos inválidos", { details: [{ campo, mensaje }] });
 *
 * Las etapas siguientes lo usarán para autenticación (401/403), validaciones
 * (400/422) y conflictos (409) sin tocar el manejador.
 */
export class AppError extends Error {
  constructor(statusCode, message, { code, details } = {}) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code ?? DEFAULT_CODES[statusCode] ?? "ERROR";
    this.details = details;
  }
}
