import { AppError } from "../utils/AppError.js";

/**
 * Rechaza con 405 (y la cabecera Allow que exige el estándar HTTP) cualquier
 * método fuera de la lista. Se usa de dos formas:
 *
 *   - global, en app.js: descarta métodos que la API nunca usará (TRACE…).
 *   - por ruta, tras sus controladores: `router.all("/", allowMethods([...]))`
 *     responde 405 al resto de métodos en lugar de un 404 engañoso.
 */
export function allowMethods(methods) {
  const allowed = new Set(methods);
  const allowHeader = [...allowed].join(", ");

  return function methodGuard(req, res, next) {
    if (allowed.has(req.method)) return next();
    res.set("Allow", allowHeader);
    return next(
      new AppError(405, "Método no permitido.", { code: "METHOD_NOT_ALLOWED" })
    );
  };
}
