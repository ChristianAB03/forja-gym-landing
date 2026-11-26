import { AppError } from "../utils/AppError.js";
import { logger } from "../utils/logger.js";
import { translateMongooseError } from "../utils/mongooseErrors.js";
import { redactSecrets } from "../utils/redact.js";

/* Errores conocidos del analizador de cuerpos de Express (body-parser), con un
   mensaje propio: el original viene en inglés y revela detalles del parser. */
const BODY_ERRORS = {
  "entity.parse.failed": [
    400,
    "El cuerpo de la solicitud no es un JSON válido.",
    "INVALID_JSON",
  ],
  "entity.too.large": [
    413,
    "El cuerpo de la solicitud supera el tamaño permitido.",
    "PAYLOAD_TOO_LARGE",
  ],
  "encoding.unsupported": [
    415,
    "La codificación de la solicitud no está soportada.",
    "UNSUPPORTED_MEDIA_TYPE",
  ],
  "charset.unsupported": [
    415,
    "El juego de caracteres de la solicitud no está soportado.",
    "UNSUPPORTED_MEDIA_TYPE",
  ],
  "request.aborted": [
    400,
    "La solicitud se canceló antes de completarse.",
    "REQUEST_ABORTED",
  ],
};

/** Mensaje genérico para errores 4xx de Express/Node (p. ej. URL mal codificada). */
const GENERIC_CLIENT_MESSAGE = "Solicitud inválida.";

/** Devuelve un AppError si el error es "esperado", o null si es un fallo interno. */
function toAppError(err) {
  if (err instanceof AppError) return err;

  const known = BODY_ERRORS[err?.type];
  if (known) {
    const [status, message, code] = known;
    return new AppError(status, message, { code });
  }

  // Validación, formato y claves duplicadas de Mongoose/MongoDB (422, 400, 409).
  const deDatos = translateMongooseError(err);
  if (deDatos) return deDatos;

  // Otros 4xx de la plataforma: se conserva el estado pero NO el texto original.
  const status = err?.status ?? err?.statusCode;
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    return new AppError(status, GENERIC_CLIENT_MESSAGE);
  }

  return null;
}

/**
 * Manejador central de errores: TODA respuesta de error de la API sale de aquí,
 * con el mismo formato JSON:
 *
 *   { "success": false, "message": "...", "code": "NOT_FOUND" }
 *
 * - Errores esperados (AppError y los 4xx conocidos): su mensaje se devuelve tal cual.
 * - Cualquier otro error es un fallo interno: se registra completo en el
 *   servidor y el cliente solo recibe un 500 genérico.
 * - La traza (stack) solo se incluye con NODE_ENV=development, nunca en producción.
 */
export function createErrorHandler(config) {
  // Express identifica un manejador de errores por tener EXACTAMENTE 4 parámetros:
  // no quites `next` aunque algún día deje de usarse.
  return function errorHandler(err, req, res, next) {
    if (res.headersSent) return next(err);

    const known = toAppError(err);

    if (!known) {
      logger.error(`${req.method} ${req.originalUrl.split("?")[0]} -> 500`, err);
    }

    const body = {
      success: false,
      message: known ? known.message : "Error interno del servidor.",
      code: known ? known.code : "INTERNAL_ERROR",
    };

    if (known?.details) body.details = known.details;
    if (!known && config.env === "development") {
      body.stack = redactSecrets(err?.stack ?? String(err));
    }

    res.status(known ? known.statusCode : 500).json(body);
  };
}
