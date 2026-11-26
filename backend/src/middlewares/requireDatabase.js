import { AppError } from "../utils/AppError.js";

/**
 * Puerta de la base de datos: todo lo que se monte DESPUÉS de este middleware
 * en routes/index.js solo se atiende con MongoDB conectado. Si no lo está,
 * responde 503 de inmediato en vez de dejar la consulta en espera (Mongoose
 * encola operaciones hasta 10 s cuando no hay conexión).
 */
export function requireDatabase(getDatabaseState) {
  return function databaseGate(req, res, next) {
    if (getDatabaseState() === "connected") return next();

    res.set("Retry-After", "5");
    return next(
      new AppError(
        503,
        "Servicio no disponible por el momento. Intenta de nuevo en unos segundos.",
        {
          code: "DATABASE_UNAVAILABLE",
        }
      )
    );
  };
}
