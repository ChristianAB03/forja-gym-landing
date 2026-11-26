import { validarLogin } from "../validators/auth.validator.js";

/**
 * POST /api/auth/login
 *
 *   200  { success: true, message, data: { token, tokenType: "Bearer",
 *          expiresIn (segundos), expiresAt (ISO), admin: { id, nombre, email, rol } } }
 *   401  { success: false, code: "INVALID_CREDENTIALS" }  (correo inexistente,
 *        contraseña incorrecta o cuenta desactivada: la MISMA respuesta)
 *   422  { success: false, code: "VALIDATION_ERROR", details }  (formato)
 *   429  { success: false, code: "RATE_LIMITED" }
 *
 * GET /api/auth/me   (Authorization: Bearer <token>)
 *
 *   200  { success: true, message, data: { admin: { id, nombre, email, rol } } }
 *   401  AUTH_REQUIRED | INVALID_TOKEN | TOKEN_EXPIRED
 *   403  FORBIDDEN
 *
 * Los errores no son responsabilidad de estos controladores: Express 5 envía al
 * manejador central cualquier excepción o promesa rechazada.
 */
export function createAuthController({ authService }) {
  return {
    async login(req, res) {
      const credenciales = validarLogin(req.body);
      const sesion = await authService.login(credenciales);

      res.status(200).json({
        success: true,
        message: "Inicio de sesión correcto.",
        data: {
          token: sesion.token,
          tokenType: "Bearer",
          expiresIn: sesion.expiresIn,
          expiresAt: sesion.expiresAt.toISOString(),
          admin: sesion.admin,
        },
      });
    },

    me(req, res) {
      res.status(200).json({
        success: true,
        message: "Sesión válida.",
        data: { admin: req.admin },
      });
    },
  };
}
