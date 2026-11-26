import { listarTarifas, obtenerTarifa } from "../config/tarifas.js";
import {
  presentarMensualidad,
  presentarMensualidadConCliente,
  presentarPaginacion,
  presentarTarifa,
} from "../presenters/panel.presenter.js";
import { AppError } from "../utils/AppError.js";
import { calcularVencimiento, hoyEnBogota, sumarDias } from "../utils/dateUtils.js";
import {
  obtenerEstadoMembresia,
  rangoDeVencimientoParaEstado,
} from "../utils/membershipStatus.js";
import { translateMongooseError } from "../utils/mongooseErrors.js";
import {
  obtenerMembresiaVigente,
  obtenerUltimaMembresia,
} from "./membership.service.js";
import {
  calcularInicioDeRenovacion,
  exigirClienteActivo,
  planificarRenovacion,
} from "./renewal.service.js";

/**
 * Registro y renovación de mensualidades desde el panel.
 *
 * EL ADMINISTRADOR ELIGE UNA MODALIDAD; EL SISTEMA HACE EL RESTO
 *
 *   valor y valorRenovacion   los fija la tarifa vigente de la modalidad
 *                             (config/tarifas.js); nunca llegan del formulario
 *   fechaVencimiento          meses calendario desde el inicio (dateUtils.calcularVencimiento)
 *   fechaInicio               la regla de renovación (renewal.service.js) o, si el
 *                             administrador la indica, esa fecha, validada
 *   secuencia                 la siguiente del cliente (ver «Concurrencia»)
 *
 * La mensualidad guarda una FOTOGRAFÍA de lo cobrado (`valor`, inmutable): si
 * mañana cambia la tarifa, las ya registradas no se tocan.
 *
 * REGISTRAR y RENOVAR son operaciones distintas:
 *   registrar   primera mensualidad de un cliente, o una nueva cuando quiere
 *               fijar la fecha de inicio. Sin fecha, aplica la regla de renovación.
 *   renovar     el cliente YA tiene mensualidades. El inicio lo marca la regla
 *               (vigente: el día siguiente a su vencimiento; vencida: hoy) y no
 *               se puede cambiar: si el administrador envía la fecha que vio en
 *               la vista previa y ya no coincide (otra operación se adelantó),
 *               409 y no se crea nada, para no cobrar dos renovaciones.
 *
 * Reglas comunes: cliente existente y ACTIVO; sin superposición de períodos;
 * el cliente puede renovar por adelantado (la nueva empieza el día siguiente al
 * vencimiento de la última, que sigue intacta).
 *
 * GUARDAS PROPIAS (no pedidas expresamente; se documentan en
 * docs/panel-administrativo.md): no se registra una mensualidad que ya nace
 * vencida, ni una que empiece a más de MAX_DIAS_ANTICIPACION días: en un sistema
 * sin edición ni borrado, un año tecleado mal (2007 por 2027) no se puede
 * deshacer, y estas dos guardas lo atrapan.
 *
 * CONCURRENCIA — el problema de la etapa 3
 *   `validarPeriodo` comprueba la superposición contra el historial LEÍDO. Si dos
 *   solicitudes leen el mismo historial a la vez, las dos lo dan por bueno y las
 *   dos guardan: períodos superpuestos. Una transacción de MongoDB no lo arregla
 *   por sí sola (con aislamiento por «snapshot» las dos transacciones leen lo
 *   mismo y escriben documentos DISTINTOS: no hay conflicto de escritura).
 *
 *   La solución es que toda mensualidad nueva RECLAME un número de orden
 *   (`secuencia` = el mayor del historial leído + 1) y que MongoDB no permita dos
 *   con el mismo número para un cliente (índice único parcial
 *   cliente_secuencia_unica). Dos operaciones que parten del mismo historial
 *   reclaman el mismo número: una gana; la otra recibe E11000, que aquí se
 *   convierte en un 409 MEMBERSHIP_CONFLICT. Una operación que leyó DESPUÉS de la
 *   primera ya ve su mensualidad y se valida contra ella. Por tanto, toda
 *   mensualidad aceptada se validó contra todas las anteriores a ella.
 *
 *   NO se reintenta automáticamente tras un conflicto: reintentar convertiría un
 *   doble clic en dos renovaciones (dos cobros). Quien opera ve el 409, revisa el
 *   historial y decide.
 */
export const MAX_DIAS_ANTICIPACION = 366;

export const TIPOS_DE_OPERACION = Object.freeze({
  REGISTRO: "registro",
  RENOVACION: "renovacion",
});

const clienteNoEncontrado = () =>
  new AppError(404, "Cliente no encontrado.", { code: "CLIENT_NOT_FOUND" });

function errorDeCampo(statusCode, mensaje, code, campo, detalle) {
  return new AppError(statusCode, mensaje, {
    code,
    details: [{ campo, mensaje: detalle }],
  });
}

/** ¿Es el E11000 de uno de los índices únicos por cliente de las mensualidades? */
export function esConflictoDeConcurrencia(err) {
  if (err?.code !== 11000) return false;
  const claves = Object.keys(err.keyPattern ?? err.keyValue ?? {});
  if (claves.length > 0) return claves.includes("clienteId");
  // Sin metadatos, se reconoce por el nombre del índice en el mensaje.
  return /cliente_secuencia_unica|cliente_inicio_unico/.test(String(err.message));
}

/** El número de orden que reclama la mensualidad nueva: el mayor del historial + 1. */
export function siguienteSecuencia(historial) {
  return historial.reduce((mayor, m) => Math.max(mayor, m.secuencia ?? 0), 0) + 1;
}

const clienteResumido = ({ id, nombre, codigoCliente, activo }) => ({
  id,
  nombre,
  codigoCliente,
  activo,
});

export function createMensualidadService({
  clientes,
  mensualidades,
  tarifas = { obtener: obtenerTarifa, listar: listarTarifas },
  ahora = () => new Date(),
}) {
  /**
   * Todo lo que hay que saber ANTES de guardar. No escribe nada. Es la misma
   * función para la vista previa, el registro y la renovación: lo que se muestra
   * es exactamente lo que se guardaría.
   */
  async function planificar({ clienteId, modalidad, fechaInicio, tipo }) {
    const instante = ahora();
    const hoy = hoyEnBogota(instante);
    const tarifa = tarifas.obtener(modalidad);

    const cliente = await clientes.buscarPorId(clienteId);
    if (!cliente) throw clienteNoEncontrado();
    exigirClienteActivo(cliente);

    const historial = await mensualidades.historialDeCliente(clienteId);
    const ultima = obtenerUltimaMembresia(historial);

    if (tipo === TIPOS_DE_OPERACION.RENOVACION && !ultima) {
      throw new AppError(
        409,
        "El cliente aún no tiene mensualidades. Usa «Registrar mensualidad».",
        { code: "NO_PREVIOUS_MEMBERSHIP" }
      );
    }

    const { fechaInicio: inicioPorLaRegla, situacionPrevia } =
      calcularInicioDeRenovacion(historial, instante);

    if (
      tipo === TIPOS_DE_OPERACION.RENOVACION &&
      fechaInicio !== undefined &&
      fechaInicio !== inicioPorLaRegla
    ) {
      throw errorDeCampo(
        409,
        "La situación del cliente cambió desde que revisaste la renovación. Revisa el nuevo período y confirma de nuevo.",
        "RENEWAL_OUTDATED",
        "fechaInicio",
        `Ahora la renovación empezaría el ${inicioPorLaRegla}.`
      );
    }

    const inicio = fechaInicio ?? inicioPorLaRegla;
    const inicioCalculado = fechaInicio === undefined;

    let vencimiento;
    try {
      vencimiento = calcularVencimiento(inicio, tarifa.duracionMeses);
    } catch {
      throw errorDeCampo(
        422,
        "Los datos enviados no son válidos.",
        "VALIDATION_ERROR",
        "fechaInicio",
        "Con esa fecha de inicio el vencimiento queda fuera del rango de fechas admitido."
      );
    }

    // Superposición, importes y datos de la mensualidad: las reglas de la etapa 3.
    const plan = planificarRenovacion({
      cliente: { _id: cliente.id, activo: cliente.activo },
      membresias: historial,
      ahora: instante,
      fechaInicio: inicio,
      fechaVencimiento: vencimiento,
      valor: tarifa.valor,
      valorRenovacion: tarifa.valor,
    });

    if (inicio > sumarDias(hoy, MAX_DIAS_ANTICIPACION)) {
      throw errorDeCampo(
        422,
        "Los datos enviados no son válidos.",
        "VALIDATION_ERROR",
        "fechaInicio",
        `La mensualidad no puede empezar a más de ${MAX_DIAS_ANTICIPACION} días de hoy.`
      );
    }
    if (vencimiento < hoy) {
      throw errorDeCampo(
        422,
        "Los datos enviados no son válidos.",
        "VALIDATION_ERROR",
        "fechaInicio",
        `Con esa fecha de inicio la mensualidad ya habría vencido (${vencimiento}).`
      );
    }

    return {
      instante,
      hoy,
      cliente,
      historial,
      ultima,
      tarifa,
      inicio,
      vencimiento,
      inicioCalculado,
      situacionPrevia,
      datos: plan.datos,
    };
  }

  async function confirmar(entrada, tipo) {
    const plan = await planificar({ ...entrada, tipo });

    const datos = {
      ...plan.datos,
      clienteId: plan.cliente.id,
      modalidad: plan.tarifa.modalidad,
      duracionMeses: plan.tarifa.duracionMeses,
      secuencia: siguienteSecuencia(plan.historial),
    };

    let creada;
    try {
      creada = await mensualidades.crear(datos);
    } catch (err) {
      if (esConflictoDeConcurrencia(err)) {
        throw new AppError(
          409,
          "Otra operación registró una mensualidad de este cliente al mismo tiempo. Revisa su historial antes de volver a intentarlo.",
          { code: "MEMBERSHIP_CONFLICT" }
        );
      }
      throw translateMongooseError(err) ?? err;
    }

    return {
      tipo,
      cliente: clienteResumido(plan.cliente),
      situacionPrevia: plan.situacionPrevia,
      mensualidad: presentarMensualidad(creada, {
        ahora: plan.instante,
        esUltima: true,
      }),
    };
  }

  return {
    /** Las tres tarifas vigentes, para el formulario. */
    tarifas() {
      return tarifas.listar().map(presentarTarifa);
    },

    /**
     * Vista previa: qué se guardaría, sin guardar nada. Es lo que el
     * administrador revisa y confirma.
     */
    async previsualizar({ clienteId, modalidad, fechaInicio, tipo }) {
      const plan = await planificar({ clienteId, modalidad, fechaInicio, tipo });

      return {
        tipo,
        cliente: clienteResumido(plan.cliente),
        tarifa: presentarTarifa(plan.tarifa),
        periodo: {
          fechaInicio: plan.inicio,
          fechaVencimiento: plan.vencimiento,
          duracionMeses: plan.tarifa.duracionMeses,
        },
        valor: plan.tarifa.valor,
        inicioCalculado: plan.inicioCalculado,
        inicioEnElFuturo: plan.inicio > plan.hoy,
        situacionPrevia: plan.situacionPrevia,
        estadoResultante: obtenerEstadoMembresia(
          { fechaVencimiento: plan.vencimiento },
          plan.instante
        ),
        mensualidadPrevia: plan.ultima
          ? presentarMensualidad(plan.ultima, {
              ahora: plan.instante,
              esUltima: true,
            })
          : null,
      };
    },

    registrar(entrada) {
      return confirmar(entrada, TIPOS_DE_OPERACION.REGISTRO);
    },

    renovar(entrada) {
      return confirmar(entrada, TIPOS_DE_OPERACION.RENOVACION);
    },

    /**
     * La última mensualidad de cada cliente ACTIVO, filtrada (estado, modalidad,
     * búsqueda), ordenada y paginada en la base de datos.
     */
    async listar({ busqueda, estado, modalidad, orden, pagina, limite }) {
      const instante = ahora();
      const rango = estado
        ? rangoDeVencimientoParaEstado(estado, instante)
        : undefined;

      const { items, total } = await mensualidades.listarUltimas({
        busqueda,
        rango,
        modalidad,
        orden,
        pagina,
        limite,
      });

      return {
        items: items.map((fila) =>
          presentarMensualidadConCliente(fila, { ahora: instante })
        ),
        paginacion: presentarPaginacion({ pagina, limite, total }),
      };
    },

    async obtener(id) {
      const registro = await mensualidades.buscarPorId(id);
      if (!registro) {
        throw new AppError(404, "Mensualidad no encontrada.", {
          code: "MEMBERSHIP_NOT_FOUND",
        });
      }

      const instante = ahora();
      const [cliente, historial] = await Promise.all([
        clientes.buscarPorId(registro.clienteId),
        mensualidades.historialDeCliente(registro.clienteId),
      ]);
      const ultima = obtenerUltimaMembresia(historial);
      const enCurso = obtenerMembresiaVigente(historial, instante);

      return {
        ...presentarMensualidad(registro, {
          ahora: instante,
          esUltima: registro.id === ultima?.id,
          enCursoId: enCurso?.id ?? null,
        }),
        cliente: cliente ? clienteResumido(cliente) : null,
      };
    },
  };
}
