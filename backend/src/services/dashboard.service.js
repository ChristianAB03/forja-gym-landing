import { presentarMensualidadConCliente } from "../presenters/panel.presenter.js";
import { hoyEnBogota } from "../utils/dateUtils.js";
import {
  ESTADOS_MEMBRESIA,
  rangoDeVencimientoParaEstado,
} from "../utils/membershipStatus.js";

/**
 * Resumen del panel: SOLO indicadores reales, calculados en el momento sobre la
 * base de datos. Nada guardado, nada de relleno.
 *
 *   clientes        total, activos e inactivos
 *   mensualidades   de los clientes ACTIVOS, según su ÚLTIMA mensualidad:
 *                   vigentes, por vencer, vencidas; y los activos que todavía no
 *                   tienen ninguna (`sinMensualidad`)
 *   proximos        los 5 vencimientos más cercanos desde hoy
 *
 * Invariante: vigentes + porVencer + vencidas + sinMensualidad = activos. Los
 * estados salen de los rangos de fecha equivalentes a las reglas de la etapa 3
 * (rangoDeVencimientoParaEstado), con una prueba que lo demuestra.
 *
 * Los contadores se leen en consultas separadas: si alguien registra una
 * mensualidad justo en medio, la suma puede diferir en una unidad un instante
 * (se recalcula en la siguiente carga). `sinMensualidad` nunca baja de cero.
 */
const CANTIDAD_DE_PROXIMOS = 5;

export function createDashboardService({
  clientes,
  mensualidades,
  ahora = () => new Date(),
}) {
  return {
    async resumen() {
      const instante = ahora();
      const hoy = hoyEnBogota(instante);
      const rango = (estado) => rangoDeVencimientoParaEstado(estado, instante);

      const [total, activos, vigentes, porVencer, vencidas, proximos] =
        await Promise.all([
          clientes.contar(),
          clientes.contar({ activo: true }),
          mensualidades.contarUltimas({ rango: rango(ESTADOS_MEMBRESIA.VIGENTE) }),
          mensualidades.contarUltimas({
            rango: rango(ESTADOS_MEMBRESIA.POR_VENCER),
          }),
          mensualidades.contarUltimas({ rango: rango(ESTADOS_MEMBRESIA.VENCIDA) }),
          mensualidades.listarUltimas({
            rango: { desde: hoy },
            orden: "vencimiento_asc",
            pagina: 1,
            limite: CANTIDAD_DE_PROXIMOS,
          }),
        ]);

      return {
        hoy,
        clientes: { total, activos, inactivos: total - activos },
        mensualidades: {
          vigentes,
          porVencer,
          vencidas,
          sinMensualidad: Math.max(0, activos - vigentes - porVencer - vencidas),
        },
        proximosVencimientos: proximos.items.map((fila) =>
          presentarMensualidadConCliente(fila, { ahora: instante })
        ),
      };
    },
  };
}
