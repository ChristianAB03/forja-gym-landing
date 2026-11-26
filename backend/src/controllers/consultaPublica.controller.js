import { AppError } from "../utils/AppError.js";
import { validarConsultaPublica } from "../validators/consultaPublica.validator.js";

/**
 * La respuesta a TODOS los casos en los que no hay nada que mostrar: documento no
 * registrado, dígitos que no coinciden, cliente sin teléfono, inactivo o sin
 * mensualidades. Es la MISMA respuesta (estado, código y mensaje) para todos, a
 * propósito: así la API no dice cuál ocurrió. No repite lo recibido.
 */
export const MENSAJE_SIN_RESULTADO =
  "No encontramos información de mensualidad con esos datos. Revisa tu número de documento y " +
  "los últimos 4 dígitos de tu teléfono; si el problema continúa o no has registrado un " +
  "teléfono, comunícate con el gimnasio.";

const sinResultado = () =>
  new AppError(404, MENSAJE_SIN_RESULTADO, { code: "LOOKUP_NOT_FOUND" });

/**
 * POST /api/public/consulta-mensualidad
 *   { "cedula": "1012345678", "ultimosDigitosTelefono": "4567" }
 *
 *   200  { success, message, data: { cliente: { nombre }, mensualidad: {…} } }
 *   404  LOOKUP_NOT_FOUND     (idéntica en todos los casos sin resultado)
 *   422  VALIDATION_ERROR     (datos mal formados, campos de más)
 *   429  RATE_LIMITED         (límite por IP, ver createPublicLookupLimiter)
 *   503  DATABASE_UNAVAILABLE (MongoDB no disponible)
 *
 * Es POST para que los datos viajen solo en el cuerpo, nunca en la URL (que se
 * registra y se guarda en historiales). La respuesta no los devuelve. Es de solo
 * lectura.
 */
export function createConsultaPublicaController({ servicio }) {
  return {
    async consultar(req, res) {
      const { cedula, ultimosDigitosTelefono } = validarConsultaPublica(req.body);

      const resultado = await servicio.consultar(cedula, ultimosDigitosTelefono);
      if (resultado === null) throw sinResultado();

      res.status(200).json({
        success: true,
        message: "Consulta realizada.",
        data: resultado,
      });
    },
  };
}
