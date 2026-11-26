import express, { Router } from "express";
import { createConsultaPublicaController } from "../controllers/consultaPublica.controller.js";
import { allowMethods } from "../middlewares/allowMethods.js";
import { createPublicLookupLimiter } from "../middlewares/rateLimiter.js";
import { requireDatabase } from "../middlewares/requireDatabase.js";

/**
 * /api/public — lo que cualquier visitante puede usar SIN iniciar sesión. Aquí
 * solo hay una ruta, de solo lectura:
 *
 *   POST /api/public/consulta-mensualidad   consulta de mensualidad por documento
 *                                           y últimos 4 dígitos del teléfono
 *
 * El orden en la ruta importa: PRIMERO el límite de consultas por IP, para que
 * cuente toda solicitud termine como termine (también un JSON roto o demasiado
 * grande, y las que encuentran la base de datos caída); después se lee el cuerpo,
 * se exige la base de datos y responde el controlador. Por eso este router se
 * monta ANTES del lector de JSON general (ver routes/index.js).
 *
 * No hay ninguna otra operación pública: crear, editar o listar clientes sigue
 * siendo solo del panel (/api/admin, con sesión de administrador).
 */
export function createPublicRouter({ config, getDatabaseState, servicios }) {
  const router = Router();
  const controller = createConsultaPublicaController({
    servicio: servicios.consulta,
  });

  router.post(
    "/consulta-mensualidad",
    createPublicLookupLimiter(config.publicLookupRateLimit),
    express.json({ limit: config.jsonBodyLimit }),
    requireDatabase(getDatabaseState),
    controller.consultar
  );
  router.all("/consulta-mensualidad", allowMethods(["POST"]));

  return router;
}
