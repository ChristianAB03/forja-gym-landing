import { Router } from "express";
import { createClientesController } from "../controllers/clientes.controller.js";
import { createDashboardController } from "../controllers/dashboard.controller.js";
import { createMensualidadesController } from "../controllers/mensualidades.controller.js";
import { allowMethods } from "../middlewares/allowMethods.js";

const LECTURA = ["GET", "HEAD"];

/**
 * /api/admin — el panel de gestión. Se monta en routes/index.js DETRÁS de
 * autenticación y rol (`requireAdmin`), así que cada ruta de aquí abajo (y
 * cualquier ruta inexistente bajo /api/admin) exige un administrador válido.
 *
 *   GET    /dashboard
 *   GET    /tarifas
 *   GET    /clientes                      POST /clientes
 *   GET    /clientes/:id                  PATCH /clientes/:id
 *   PATCH  /clientes/:id/estado
 *   GET    /clientes/:id/mensualidades
 *   GET    /mensualidades                 POST /mensualidades
 *   POST   /mensualidades/previsualizar
 *   POST   /mensualidades/renovar
 *   GET    /mensualidades/:id
 *
 * NO hay DELETE en ninguna ruta: el historial no se borra. Y no hay PATCH de
 * mensualidades: lo registrado no se modifica. Cada ruta responde 405 con la
 * cabecera Allow a los métodos no previstos. Las rutas fijas
 * (`previsualizar`, `renovar`) se declaran antes que `/:id`.
 */
export function createAdminRouter({ servicios }) {
  const router = Router();
  const clientes = createClientesController({ servicio: servicios.clientes });
  const mensualidades = createMensualidadesController({
    servicio: servicios.mensualidades,
  });
  const dashboard = createDashboardController({ servicio: servicios.dashboard });

  router.get("/dashboard", dashboard.resumen);
  router.all("/dashboard", allowMethods(LECTURA));

  router.get("/tarifas", mensualidades.tarifas);
  router.all("/tarifas", allowMethods(LECTURA));

  router.get("/clientes", clientes.listar);
  router.post("/clientes", clientes.crear);
  router.all("/clientes", allowMethods([...LECTURA, "POST"]));

  router.get("/clientes/:id", clientes.obtener);
  router.patch("/clientes/:id", clientes.editar);
  router.all("/clientes/:id", allowMethods([...LECTURA, "PATCH"]));

  router.patch("/clientes/:id/estado", clientes.cambiarEstado);
  router.all("/clientes/:id/estado", allowMethods(["PATCH"]));

  router.get("/clientes/:id/mensualidades", clientes.historial);
  router.all("/clientes/:id/mensualidades", allowMethods(LECTURA));

  router.post("/mensualidades/previsualizar", mensualidades.previsualizar);
  router.all("/mensualidades/previsualizar", allowMethods(["POST"]));

  router.post("/mensualidades/renovar", mensualidades.renovar);
  router.all("/mensualidades/renovar", allowMethods(["POST"]));

  router.get("/mensualidades", mensualidades.listar);
  router.post("/mensualidades", mensualidades.registrar);
  router.all("/mensualidades", allowMethods([...LECTURA, "POST"]));

  router.get("/mensualidades/:id", mensualidades.obtener);
  router.all("/mensualidades/:id", allowMethods(LECTURA));

  return router;
}
