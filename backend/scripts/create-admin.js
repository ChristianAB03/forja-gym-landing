import { loadEnvFile } from "../src/config/env.js";
import { logger } from "../src/utils/logger.js";
import { runCreateAdmin } from "./lib/create-admin.js";

/*
 * Crea un administrador. Se ejecuta A MANO, desde tu equipo:
 *
 *   cd backend
 *   npm run admin:create
 *
 * Pide nombre, correo y contraseña por la terminal. La guía completa
 * (incluida la IP en Atlas) está en docs/autenticacion.md.
 */
loadEnvFile();

let codigo;
try {
  codigo = await runCreateAdmin();
} catch (err) {
  // logger.error pasa por redactSecrets: ni la URI de MongoDB ni un token llegan a la pantalla.
  logger.error("Error inesperado al crear el administrador:", err);
  codigo = 1;
}

process.exitCode = codigo;
// Sale sin cortar el volcado de la salida pendiente (mismo patrón que server.js).
setTimeout(() => process.exit(codigo), 200).unref();
