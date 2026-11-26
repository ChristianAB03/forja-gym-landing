import {
  validarCliente,
  validarEstadoDeCliente,
} from "../validators/client.validator.js";
import {
  validarId,
  validarListadoDeClientes,
} from "../validators/listado.validator.js";

/**
 * /api/admin/clientes — todas las rutas exigen un administrador autenticado
 * (se monta detrás de requireAuth + requireRole en routes/index.js).
 *
 *   GET    /clientes?q&activo&orden&pagina&limite   200  { items, paginacion }
 *   POST   /clientes                                201  { cliente }   (con el código generado)
 *   GET    /clientes/:id                            200  { cliente }
 *   PATCH  /clientes/:id                            200  { cliente }   nombre, documento, teléfono, correo
 *   PATCH  /clientes/:id/estado                     200  { cliente }   { activo: true | false }
 *   GET    /clientes/:id/mensualidades              200  { cliente, items }  historial completo
 *
 * Errores: 400 INVALID_ID · 401/403 · 404 CLIENT_NOT_FOUND · 409 DUPLICATE_KEY
 * (documento repetido) · 422 VALIDATION_ERROR (con `details` por campo).
 *
 * El cliente se borra NUNCA: se desactiva. El código de cliente no se puede enviar.
 */
const ok = (res, status, message, data) =>
  res.status(status).json({ success: true, message, data });

export function createClientesController({ servicio }) {
  return {
    async listar(req, res) {
      ok(
        res,
        200,
        "Listado de clientes.",
        await servicio.listar(validarListadoDeClientes(req.query))
      );
    },

    async crear(req, res) {
      const datos = validarCliente(req.body, { conEstado: false });
      ok(res, 201, "Cliente registrado.", { cliente: await servicio.crear(datos) });
    },

    async obtener(req, res) {
      ok(res, 200, "Cliente.", {
        cliente: await servicio.obtener(validarId(req.params.id)),
      });
    },

    async editar(req, res) {
      const id = validarId(req.params.id);
      const cambios = validarCliente(req.body, { parcial: true, conEstado: false });
      ok(res, 200, "Cliente actualizado.", {
        cliente: await servicio.editar(id, cambios),
      });
    },

    async cambiarEstado(req, res) {
      const id = validarId(req.params.id);
      const { activo } = validarEstadoDeCliente(req.body);
      ok(res, 200, activo ? "Cliente activado." : "Cliente desactivado.", {
        cliente: await servicio.cambiarEstado(id, activo),
      });
    },

    async historial(req, res) {
      ok(
        res,
        200,
        "Historial de mensualidades.",
        await servicio.historial(validarId(req.params.id))
      );
    },
  };
}
