import express, { Router } from "express";
import { noStore } from "../middlewares/noStore.js";
import { createApiLimiter } from "../middlewares/rateLimiter.js";
import { requireDatabase } from "../middlewares/requireDatabase.js";
import { createRequireAuth } from "../middlewares/requireAuth.js";
import { requireRole } from "../middlewares/requireRole.js";
import { createAdminRouter } from "./admin.routes.js";
import { createAuthRouter } from "./auth.routes.js";
import { createHealthRouter } from "./health.routes.js";
import { createPublicRouter } from "./public.routes.js";

/**
 * Todo lo que cuelga de /api. EL ORDEN IMPORTA:
 *
 *   1. /health va primero: no cuenta para el límite de solicitudes (Render lo
 *      consulta cada pocos segundos y un 429 lo daría por caído) y responde
 *      aunque la base de datos esté caída, informando de su estado.
 *   2. Límite de solicitudes por IP, antes de leer el cuerpo: un abuso se corta
 *      sin gastar trabajo en procesarlo.
 *   3. /public, ANTES del lector de JSON: su límite propio tiene que contar
 *      también lo que no llega a leerse. Aplica él mismo los pasos 4 y 5.
 *   4. Cuerpo JSON con tope de tamaño (jsonBodyLimit).
 *   5. Puerta de la base de datos: lo montado debajo exige MongoDB conectado.
 *
 * Los demás routers de negocio se montan al final, siguiendo el patrón de health.
 *
 *   /auth    login (público, con límite propio) y /me
 *   /admin   TODO el panel de gestión (etapa 5). Se monta detrás de la
 *            autenticación y del rol: cualquier ruta bajo /api/admin, exista o no,
 *            exige un administrador válido (sin sesión: 401, no 404). Así nadie
 *            sin sesión puede averiguar qué rutas existen.
 *
 *   /public  la consulta pública de mensualidad (etapa 6): SIN autenticación y
 *            con un límite de consultas por IP más estricto que el general
 *            (config.publicLookupRateLimit). Es de solo lectura y no expone nada
 *            del panel: ningún documento, teléfono, correo ni historial.
 */
export function createApiRouter({
  config,
  getDatabaseState,
  authService,
  panel,
  publica,
}) {
  const router = Router();
  const requireAdmin = [createRequireAuth(authService), requireRole("admin")];

  router.use(noStore);
  router.use("/health", createHealthRouter({ getDatabaseState }));
  router.use(createApiLimiter(config.rateLimit));
  router.use(
    "/public",
    createPublicRouter({ config, getDatabaseState, servicios: publica })
  );
  router.use(express.json({ limit: config.jsonBodyLimit }));
  router.use(requireDatabase(getDatabaseState));
  router.use("/auth", createAuthRouter({ config, authService }));
  router.use("/admin", ...requireAdmin, createAdminRouter({ servicios: panel }));

  return router;
}
