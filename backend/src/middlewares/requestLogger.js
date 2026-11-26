import { logger } from "../utils/logger.js";

/**
 * Una línea por solicitud: método, ruta, estado y duración.
 *
 * - Registra solo la RUTA, nunca la query string, cabeceras ni cuerpo: ahí
 *   podrían viajar tokens o datos personales.
 * - No registra los /api/health correctos: Render los consulta cada pocos
 *   segundos y taparían todo lo demás. Un health con error sí se registra.
 * - En NODE_ENV=test no escribe nada.
 */
export function requestLogger(config) {
  if (config.env === "test") return (req, res, next) => next();

  return function logRequest(req, res, next) {
    const start = process.hrtime.bigint();

    res.on("finish", () => {
      const path = req.originalUrl.split("?")[0];
      if (path === "/api/health" && res.statusCode < 400) return;

      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      logger.info(`${req.method} ${path} ${res.statusCode} ${ms.toFixed(0)}ms`);
    });

    next();
  };
}
