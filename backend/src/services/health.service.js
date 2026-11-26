/**
 * Estado de salud del servicio. Se separan dos cosas:
 *
 *   - el SERVIDOR: si esta función se ejecuta, el servidor está arriba;
 *   - la BASE DE DATOS: se informa aparte, solo con el estado que el driver
 *     ya conoce (sin hacer ninguna consulta).
 *
 * El servicio se considera sano únicamente con la base de datos conectada.
 */
export function checkHealth(getDatabaseState) {
  const database = getDatabaseState();
  return { healthy: database === "connected", database };
}
