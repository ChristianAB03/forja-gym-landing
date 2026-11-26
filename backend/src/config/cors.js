import cors from "cors";
import { AppError } from "../utils/AppError.js";

/**
 * CORS restringido a los orígenes de FRONTEND_URL (nunca "*").
 *
 * - Sin cabecera Origin (curl, health checks de Render, servidor a servidor)
 *   la petición pasa: CORS es una defensa del navegador, no del servidor.
 * - Un Origin que no esté en la lista recibe 403 en JSON y NO se le envían
 *   cabeceras CORS, así que el navegador bloquea la respuesta.
 * - `Authorization` queda permitida para el JWT de los administradores. No se usan
 *   cookies (credentials: false): el token viaja en la cabecera, y por eso
 *   tampoco hace falta defensa CSRF.
 * - Se exponen las cabeceras de límite de solicitudes para que el frontend
 *   pueda decirle al usuario cuánto esperar tras un 429.
 */
export function corsMiddleware(config) {
  const allowedOrigins = new Set(config.frontendOrigins);

  return cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) return callback(null, true);
      return callback(
        new AppError(403, "Origen no permitido.", { code: "CORS_ORIGIN_DENIED" })
      );
    },
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
    exposedHeaders: ["Retry-After", "RateLimit", "RateLimit-Policy"],
    credentials: false,
    maxAge: 600,
    optionsSuccessStatus: 204,
  });
}
