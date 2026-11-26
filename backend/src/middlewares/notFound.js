import { AppError } from "../utils/AppError.js";

/** Última ruta de la cadena: nada la atendió. No repite la URL pedida. */
export function notFound(req, res, next) {
  next(new AppError(404, "Ruta no encontrada.", { code: "NOT_FOUND" }));
}
