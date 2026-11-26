import { checkHealth } from "../services/health.service.js";

/**
 * GET /api/health
 *
 *   200  { success: true,  server: "up", database: "connected", ... }
 *   503  { success: false, server: "up", database: "disconnected", ... }
 *
 * Render lo usa como health check: con 503 no enruta tráfico a la instancia
 * y, si persiste, la reinicia. La respuesta no incluye credenciales, versión,
 * entorno ni ningún dato interno.
 */
export function createHealthController({ getDatabaseState }) {
  return function getHealth(req, res) {
    const { healthy, database } = checkHealth(getDatabaseState);

    res.status(healthy ? 200 : 503).json({
      success: healthy,
      message: healthy
        ? "Forja Gym API funcionando"
        : "Forja Gym API activa, pero la base de datos no está disponible",
      server: "up",
      database,
      timestamp: new Date().toISOString(),
    });
  };
}
