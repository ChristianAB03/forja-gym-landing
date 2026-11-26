import http from "node:http";
import { createApp } from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { ConfigError, loadConfig, loadEnvFile } from "./config/env.js";
import { initModels } from "./models/index.js";
import { describeDatabaseError } from "./utils/describeDatabaseError.js";
import { logger } from "./utils/logger.js";

/* El balanceador de Render mantiene abiertas las conexiones HTTP/1.1 hacia la
   instancia para reutilizarlas. Si Node las cierra antes (su valor por defecto
   es 5 s), el balanceador reusa una conexión ya cerrada y el usuario recibe un
   502 intermitente. Render recomienda 120 s; headersTimeout debe ser mayor que
   keepAliveTimeout. Ver docs/despliegue-backend.md. */
const KEEP_ALIVE_TIMEOUT_MS = 120_000;
const HEADERS_TIMEOUT_MS = 125_000;
const SHUTDOWN_TIMEOUT_MS = 10_000;

/** Sale con ese código sin cortar el volcado de los logs pendientes. */
function exitSoon(code) {
  process.exitCode = code;
  setTimeout(() => process.exit(code), 200).unref();
}

async function main() {
  loadEnvFile();

  let config;
  try {
    config = loadConfig();
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
    logger.error(err.message);
    return exitSoon(1);
  }

  logger.info(`Iniciando Forja Gym API (${config.env})…`);

  /* La base de datos se conecta ANTES de abrir el puerto. Así el servidor nunca
     está "disponible" sin base de datos, y si la conexión falla (URI mal
     escrita, IP no autorizada en Atlas…) el proceso termina con un mensaje
     claro y Render lo marca como fallo en lugar de servir errores. */
  try {
    await connectDatabase(config.mongodbUri);
  } catch (err) {
    logger.error(`No se pudo conectar con MongoDB. ${describeDatabaseError(err)}`);
    return exitSoon(1);
  }

  /* Las colecciones y, sobre todo, los índices únicos (documento, código de
     cliente, correo, inicio de cada mensualidad) se construyen AHORA y se
     espera a que terminen. Sin esos índices las restricciones de unicidad no
     existen. Si MongoDB rechaza alguno (permisos o datos duplicados) no se abre
     el puerto: es mejor no arrancar que arrancar sin integridad. */
  try {
    await initModels();
    logger.info("Colecciones e índices de MongoDB listos.");
  } catch (err) {
    logger.error(
      `No se pudieron preparar las colecciones e índices. ${describeDatabaseError(err)}`
    );
    return exitSoon(1);
  }

  const server = http.createServer(createApp({ config }));
  server.keepAliveTimeout = KEEP_ALIVE_TIMEOUT_MS;
  server.headersTimeout = HEADERS_TIMEOUT_MS;

  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      logger.error(
        `El puerto ${config.port} ya está en uso. Cierra el otro proceso o cambia PORT.`
      );
    } else {
      logger.error("Error del servidor HTTP:", err);
    }
    exitSoon(1);
  });

  server.listen(config.port, config.host, () => {
    logger.info(`Escuchando en http://${config.host}:${config.port}`);
  });

  /* Render envía SIGTERM al desplegar o reiniciar. Se deja de aceptar
     conexiones, se terminan las solicitudes en curso y se cierra Mongo. */
  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal} recibida: cerrando el servidor…`);

    setTimeout(() => {
      logger.error(
        "El cierre ordenado excedió el tiempo límite; se fuerza la salida."
      );
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS).unref();

    server.close(async () => {
      try {
        await disconnectDatabase();
        logger.info("Servidor cerrado correctamente.");
        process.exit(0);
      } catch (err) {
        logger.error("Error al cerrar la conexión con MongoDB:", err);
        process.exit(1);
      }
    });
  }

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

/* Un error que nadie manejó deja la app en un estado desconocido: se registra y
   se sale, para que la plataforma la reinicie limpia. */
process.on("unhandledRejection", (reason) => {
  logger.error("Promesa rechazada sin manejar:", reason);
  exitSoon(1);
});
process.on("uncaughtException", (err) => {
  logger.error("Excepción no capturada:", err);
  exitSoon(1);
});

main();
