import rateLimit from "express-rate-limit";
import { AppError } from "../utils/AppError.js";

/**
 * Límite general de solicitudes por IP para /api (excepto /api/health).
 *
 * Los contadores viven en memoria: con una sola instancia (Render Free) basta,
 * y se reinician cuando el servicio se suspende o se reinicia. La consulta
 * pública tiene su propio límite, más estricto (createPublicLookupLimiter).
 *
 * La respuesta 429 pasa por el manejador central para tener el mismo formato
 * JSON que el resto de errores. Las cabeceras RateLimit / Retry-After las
 * añade la librería.
 */
export function createApiLimiter({ windowMs, limit }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (req, res, next) => {
      next(
        new AppError(
          429,
          "Demasiadas solicitudes. Intenta de nuevo en unos minutos.",
          {
            code: "RATE_LIMITED",
          }
        )
      );
    },
  });
}

/**
 * Límite ESPECÍFICO del inicio de sesión, además del general: frena la fuerza
 * bruta de contraseñas.
 *
 * - Cuenta por IP y solo los intentos FALLIDOS (`skipSuccessfulRequests`): quien
 *   inicia sesión bien no gasta cupo, y quien se equivoca unas veces no se
 *   queda fuera.
 * - NO bloquea cuentas: bloquear «el correo X tras N fallos» permitiría a
 *   cualquiera dejar fuera al administrador a propósito. El bloqueo es
 *   temporal (la ventana) y por IP.
 * - Cuenta los 4xx de cualquier tipo (credenciales erróneas, cuerpo inválido),
 *   así que enviar basura no sirve para sondear sin gastar cupo.
 *
 * Los contadores viven en memoria (una sola instancia en Render Free).
 */
export function createLoginLimiter({ windowMs, limit }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    handler: (req, res, next) => {
      next(
        new AppError(
          429,
          "Demasiados intentos de inicio de sesión. Espera unos minutos e inténtalo de nuevo.",
          { code: "RATE_LIMITED" }
        )
      );
    },
  });
}

/**
 * Límite ESPECÍFICO de la consulta pública de mensualidad (además del general):
 * por defecto 30 consultas por IP cada 15 minutos.
 *
 * - Cuenta TODAS las solicitudes que llegan a la ruta, las encontradas y las que
 *   no (datos que no coinciden, mal escritos, cuerpo inválido): quien prueba
 *   cédulas o dígitos gasta cupo igual que quien acierta, y eso frena que alguien
 *   recorra combinaciones en masa (no lo impide del todo: ver
 *   docs/consulta-publica.md).
 * - Se aplica ANTES de validar y de consultar: un abuso se corta sin tocar MongoDB.
 * - Las solicitudes OPTIONS (la comprobación previa de CORS del navegador) las
 *   resuelve el middleware de CORS antes de llegar aquí, así que no gastan cupo.
 * - El mensaje dice el límite y la ventana; el tiempo exacto de espera viaja en
 *   la cabecera Retry-After (que CORS expone al frontend).
 *
 * Los contadores viven en memoria (una sola instancia en Render Free): se
 * reinician cuando el servicio se suspende o se reinicia.
 */
export function createPublicLookupLimiter({ windowMs, limit }) {
  const minutos = Math.max(1, Math.ceil(windowMs / 60_000));
  const unidad = minutos === 1 ? "minuto" : "minutos";

  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (req, res, next) => {
      next(
        new AppError(
          429,
          `Has alcanzado el límite de ${limit} consultas cada ${minutos} ${unidad}. ` +
            "Por seguridad, espera un momento antes de volver a consultar.",
          { code: "RATE_LIMITED" }
        )
      );
    },
  });
}
