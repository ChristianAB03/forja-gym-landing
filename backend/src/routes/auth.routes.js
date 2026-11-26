import { Router } from "express";
import { createAuthController } from "../controllers/auth.controller.js";
import { allowMethods } from "../middlewares/allowMethods.js";
import { createLoginLimiter } from "../middlewares/rateLimiter.js";
import { createRequireAuth } from "../middlewares/requireAuth.js";
import { requireRole } from "../middlewares/requireRole.js";

/**
 * /api/auth. Solo hay DOS rutas y ninguna crea cuentas: los administradores se
 * dan de alta con el comando manual `npm run admin:create`, no por HTTP.
 *
 *   POST /api/auth/login   público, con límite propio de intentos por IP
 *   GET  /api/auth/me      privado: requiere una sesión de administrador
 */
export function createAuthRouter({ config, authService }) {
  const router = Router();
  const controller = createAuthController({ authService });

  router.post(
    "/login",
    createLoginLimiter(config.loginRateLimit),
    controller.login
  );
  router.all("/login", allowMethods(["POST"]));

  router.get(
    "/me",
    createRequireAuth(authService),
    requireRole("admin"),
    controller.me
  );
  router.all("/me", allowMethods(["GET", "HEAD"]));

  return router;
}
