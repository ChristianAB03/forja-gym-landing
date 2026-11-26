/**
 * GET /api/admin/dashboard — resumen real del gimnasio (ver services/dashboard.service.js).
 *
 *   200  { hoy, clientes: { total, activos, inactivos },
 *          mensualidades: { vigentes, porVencer, vencidas, sinMensualidad },
 *          proximosVencimientos: [ …los 5 más cercanos… ] }
 */
export function createDashboardController({ servicio }) {
  return {
    async resumen(req, res) {
      res.status(200).json({
        success: true,
        message: "Resumen del gimnasio.",
        data: await servicio.resumen(),
      });
    },
  };
}
