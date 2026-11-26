import {
  validarId,
  validarListadoDeMensualidades,
} from "../validators/listado.validator.js";
import {
  validarOperacionDeMensualidad,
  validarVistaPreviaDeMensualidad,
} from "../validators/mensualidadOperacion.validator.js";

/**
 * /api/admin/mensualidades y /api/admin/tarifas — exigen un administrador.
 *
 *   GET   /tarifas                                200  { tarifas: [{ modalidad, nombre, duracionMeses, valor }] }
 *   GET   /mensualidades?q&estado&modalidad&orden&pagina&limite
 *                                                 200  { items, paginacion }  (la última de cada cliente activo)
 *   GET   /mensualidades/:id                      200  { mensualidad }
 *   POST  /mensualidades/previsualizar            200  { vista previa }   no guarda nada
 *   POST  /mensualidades                          201  { mensualidad, cliente, situacionPrevia }   registrar
 *   POST  /mensualidades/renovar                  201  { mensualidad, cliente, situacionPrevia }   renovar
 *
 * El cuerpo de registrar/renovar/previsualizar es { clienteId, modalidad,
 * fechaInicio? } y NADA más: el valor y el vencimiento los calcula el backend.
 * Enviar `valor`, `fechaVencimiento`… da un 422 que nombra el campo.
 *
 * Errores: 400 INVALID_ID · 404 CLIENT_NOT_FOUND / MEMBERSHIP_NOT_FOUND ·
 * 409 CLIENT_INACTIVE / MEMBERSHIP_OVERLAP / MEMBERSHIP_CONFLICT /
 * RENEWAL_OUTDATED / NO_PREVIOUS_MEMBERSHIP · 422 VALIDATION_ERROR.
 */
const ok = (res, status, message, data) =>
  res.status(status).json({ success: true, message, data });

export function createMensualidadesController({ servicio }) {
  return {
    tarifas(req, res) {
      ok(res, 200, "Tarifas vigentes.", { tarifas: servicio.tarifas() });
    },

    async listar(req, res) {
      ok(
        res,
        200,
        "Listado de mensualidades.",
        await servicio.listar(validarListadoDeMensualidades(req.query))
      );
    },

    async obtener(req, res) {
      ok(res, 200, "Mensualidad.", {
        mensualidad: await servicio.obtener(validarId(req.params.id)),
      });
    },

    async previsualizar(req, res) {
      const entrada = validarVistaPreviaDeMensualidad(req.body);
      ok(res, 200, "Vista previa de la mensualidad.", {
        vistaPrevia: await servicio.previsualizar(entrada),
      });
    },

    async registrar(req, res) {
      const entrada = validarOperacionDeMensualidad(req.body);
      ok(res, 201, "Mensualidad registrada.", await servicio.registrar(entrada));
    },

    async renovar(req, res) {
      const entrada = validarOperacionDeMensualidad(req.body);
      ok(res, 201, "Mensualidad renovada.", await servicio.renovar(entrada));
    },
  };
}
