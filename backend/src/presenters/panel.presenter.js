import { esModalidadValida, obtenerTarifa } from "../config/tarifas.js";
import { obtenerMembresiaVigente } from "../services/membership.service.js";
import {
  calcularDiasRestantes,
  obtenerEstadoMembresia,
} from "../utils/membershipStatus.js";

/**
 * Lo que el panel de administración recibe de clientes y mensualidades. Cada
 * función construye el objeto CAMPO A CAMPO (lista blanca): si un modelo gana un
 * campo nuevo, NO sale por la API hasta que se añada aquí a propósito.
 *
 * El estado (`estado`, `diasRestantes`) se CALCULA aquí, en cada respuesta, con
 * las funciones de la etapa 3 (utils/membershipStatus.js) y el día de hoy en
 * Bogotá: nunca se guarda ni lo calcula el frontend.
 *
 * El documento del cliente sale SOLO aquí (panel de administración). La consulta
 * pública de la etapa 6 usa su propio presentador y jamás lo incluye.
 */
const aIso = (fecha) => (fecha instanceof Date ? fecha.toISOString() : null);

/** «Mensual», «Semestral»… o null para una mensualidad anterior a la etapa 5. */
export function nombreDeModalidad(modalidad) {
  return esModalidadValida(modalidad) ? obtenerTarifa(modalidad).nombre : null;
}

export function presentarTarifa({ modalidad, nombre, duracionMeses, valor }) {
  return { modalidad, nombre, duracionMeses, valor };
}

/**
 * Una mensualidad. `esUltima`: la que termina más tarde de su cliente. `enCurso`:
 * cubre HOY (empezó y aún no venció); una renovación anticipada ya registrada es
 * «última» pero todavía no está «en curso».
 */
export function presentarMensualidad(registro, { ahora, esUltima, enCursoId }) {
  return {
    id: registro.id,
    clienteId: registro.clienteId,
    modalidad: registro.modalidad,
    modalidadNombre: nombreDeModalidad(registro.modalidad),
    duracionMeses: registro.duracionMeses,
    fechaInicio: registro.fechaInicio,
    fechaVencimiento: registro.fechaVencimiento,
    valor: registro.valor,
    valorRenovacion: registro.valorRenovacion,
    estado: obtenerEstadoMembresia(registro, ahora),
    diasRestantes: calcularDiasRestantes(registro, ahora),
    esUltima,
    enCurso:
      enCursoId !== undefined
        ? registro.id === enCursoId
        : cubreHoy(registro, ahora),
    createdAt: aIso(registro.createdAt),
    updatedAt: aIso(registro.updatedAt),
  };
}

function cubreHoy(registro, ahora) {
  return obtenerMembresiaVigente([registro], ahora) !== null;
}

/** Una mensualidad junto a los datos mínimos de su cliente (listado de Mensualidades). */
export function presentarMensualidadConCliente(
  { mensualidad, cliente },
  { ahora }
) {
  return {
    ...presentarMensualidad(mensualidad, { ahora, esUltima: true }),
    cliente: {
      id: cliente.id,
      nombre: cliente.nombre,
      codigoCliente: cliente.codigoCliente,
      activo: cliente.activo,
    },
  };
}

/**
 * Un cliente para el panel. `ultimaMensualidad` ya viene presentada (o null si
 * el cliente aún no tiene ninguna).
 */
export function presentarCliente(registro, { ultimaMensualidad = null } = {}) {
  return {
    id: registro.id,
    nombre: registro.nombre,
    documento: registro.documento,
    codigoCliente: registro.codigoCliente,
    telefono: registro.telefono,
    email: registro.email,
    activo: registro.activo,
    createdAt: aIso(registro.createdAt),
    updatedAt: aIso(registro.updatedAt),
    ultimaMensualidad,
  };
}

export function presentarPaginacion({ pagina, limite, total }) {
  return {
    pagina,
    limite,
    total,
    totalPaginas: Math.max(1, Math.ceil(total / limite)),
  };
}
