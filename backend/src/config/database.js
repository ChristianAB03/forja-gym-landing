import mongoose from "./mongoose.js";
import { describeDatabaseError } from "../utils/describeDatabaseError.js";
import { logger } from "../utils/logger.js";

const STATES = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

/**
 * Estado de la conexión sin hacer ninguna llamada a la base de datos: solo lee
 * lo que el driver ya sabe. Así /api/health puede consultarse a menudo (Render
 * lo hace cada pocos segundos) sin gastar operaciones del clúster gratuito.
 */
export function getDatabaseState() {
  return STATES[mongoose.connection.readyState] ?? "disconnected";
}

let listenersAttached = false;
// Los avisos de caída/reconexión solo tienen sentido tras una conexión inicial
// correcta: un fallo inicial lo gestiona (y lo informa) quien llama a connectDatabase.
let active = false;
let pending = null;

function attachConnectionListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  const { connection } = mongoose;
  connection.on("disconnected", () => {
    if (active) {
      logger.warn(
        "MongoDB: conexión perdida. El driver reintentará conectar solo."
      );
    }
  });
  connection.on("reconnected", () => {
    if (active) logger.info("MongoDB: conexión restablecida.");
  });
  connection.on("error", (err) => {
    if (active) logger.error(`MongoDB: ${describeDatabaseError(err)}`);
  });
}

/**
 * Abre la conexión. Es idempotente: si ya está conectada, o hay una conexión en
 * curso, reutiliza esa en vez de abrir otra (Atlas M0 admite 500 conexiones).
 *
 * Si la conexión INICIAL falla, Mongoose no reintenta por sí mismo: la promesa
 * se rechaza y el llamador decide (server.js termina el proceso para que
 * Render lo reinicie). Tras una conexión inicial correcta, el driver se
 * reconecta solo ante caídas.
 */
export function connectDatabase(uri, { serverSelectionTimeoutMS = 10_000 } = {}) {
  if (mongoose.connection.readyState === 1) {
    return Promise.resolve(mongoose.connection);
  }
  if (pending) return pending;

  attachConnectionListeners();

  pending = mongoose
    .connect(uri, {
      serverSelectionTimeoutMS,
      // El clúster gratuito admite 500 conexiones; el pool por defecto es 100.
      maxPoolSize: 10,
      // Identifica esta app en los registros y métricas de Atlas.
      appName: "forja-gym-api",
    })
    .then(() => {
      active = true;
      logger.info(
        `MongoDB conectado (base de datos: ${mongoose.connection.name}).`
      );
      return mongoose.connection;
    })
    .finally(() => {
      pending = null;
    });

  return pending;
}

export async function disconnectDatabase() {
  // Se desactivan los avisos antes: cerrar a propósito no es una "caída".
  active = false;
  if (mongoose.connection.readyState === 0) return;
  await mongoose.disconnect();
}
