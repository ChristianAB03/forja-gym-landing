import { AppError } from "../utils/AppError.js";

/**
 * Autorización por rol. Va SIEMPRE detrás de `requireAuth`:
 *
 *   router.use(requireAuth, requireRole("admin"));
 *
 * El rol sale de `req.admin`, que `requireAuth` rellena con lo que hay en la
 * base de datos. Nada de lo que envíe el cliente (cuerpo, query, cabeceras o el
 * propio token, que no lleva rol) influye en él: los roles los define solo el
 * backend (ROLES_ADMIN en validators/admin.validator.js).
 *
 * Falla CERRADO: si por un error de montaje se coloca sin `requireAuth` delante,
 * no hay identidad y responde 401; nunca deja pasar.
 */
export function requireRole(...roles) {
  if (
    roles.length === 0 ||
    roles.some((rol) => typeof rol !== "string" || rol === "")
  ) {
    throw new TypeError("requireRole necesita al menos un rol (texto no vacío).");
  }
  const permitidos = new Set(roles);

  return function roleGuard(req, res, next) {
    if (!req.admin) {
      res.set("WWW-Authenticate", 'Bearer realm="forja-gym-admin"');
      return next(
        new AppError(401, "Inicia sesión para continuar.", {
          code: "AUTH_REQUIRED",
        })
      );
    }
    if (!permitidos.has(req.admin.rol)) {
      return next(
        new AppError(403, "No tienes permiso para realizar esta acción.", {
          code: "FORBIDDEN",
        })
      );
    }
    return next();
  };
}
