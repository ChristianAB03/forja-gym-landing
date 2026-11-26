import express from "express";
import helmet from "helmet";
import { corsMiddleware } from "./config/cors.js";
import { getDatabaseState as defaultGetDatabaseState } from "./config/database.js";
import { allowMethods } from "./middlewares/allowMethods.js";
import { createErrorHandler } from "./middlewares/errorHandler.js";
import { notFound } from "./middlewares/notFound.js";
import { requestLogger } from "./middlewares/requestLogger.js";
import { createAdminRepository } from "./repositories/admin.repository.js";
import { createApiRouter } from "./routes/index.js";
import { createAuthService } from "./services/auth.service.js";
import { createPanelServices } from "./services/panel.js";
import { createPublicServices } from "./services/publica.js";
import { createTokenService } from "./services/token.service.js";

const ALLOWED_METHODS = [
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
];

/** Autenticación real: administradores de MongoDB y tokens firmados con JWT_SECRET. */
function createDefaultAuthService(config) {
  return createAuthService({
    adminRepository: createAdminRepository(),
    tokenService: createTokenService({
      secret: config.jwtSecret,
      expiresInSeconds: config.jwt.expiresInSeconds,
    }),
  });
}

/**
 * Construye la aplicación Express SIN arrancarla ni conectar a la base de datos.
 *
 * Separarla de server.js permite probarla con un estado de base de datos
 * simulado (`getDatabaseState`) y con un servicio de autenticación en memoria
 * (`authService`), sin necesitar un MongoDB real.
 */
export function createApp({
  config,
  getDatabaseState = defaultGetDatabaseState,
  authService = createDefaultAuthService(config),
  // Los servicios del panel de administración (etapa 5). Las pruebas pasan unos
  // con repositorios en memoria; sin ellos se usan los reales sobre MongoDB.
  panel = createPanelServices(),
  // Los servicios de la consulta pública (etapa 6), con la misma idea que `panel`.
  publica = createPublicServices(),
}) {
  const app = express();

  app.disable("x-powered-by");
  // Detrás del balanceador de Render, req.ip solo es la IP real del cliente si
  // se confía en el número correcto de proxies. Ver TRUST_PROXY en backend/README.md.
  app.set("trust proxy", config.trustProxy);

  app.use(requestLogger(config));
  app.use(helmet());
  app.use(allowMethods(ALLOWED_METHODS));
  app.use(corsMiddleware(config));
  app.use(
    "/api",
    createApiRouter({ config, getDatabaseState, authService, panel, publica })
  );
  app.use(notFound);
  app.use(createErrorHandler(config));

  return app;
}
