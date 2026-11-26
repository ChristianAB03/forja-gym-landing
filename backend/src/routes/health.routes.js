import { Router } from "express";
import { createHealthController } from "../controllers/health.controller.js";
import { allowMethods } from "../middlewares/allowMethods.js";

export function createHealthRouter({ getDatabaseState }) {
  const router = Router();

  router.get("/", createHealthController({ getDatabaseState }));
  // Cualquier otro método llega aquí (GET y HEAD ya respondieron arriba) y recibe 405.
  router.all("/", allowMethods(["GET", "HEAD"]));

  return router;
}
