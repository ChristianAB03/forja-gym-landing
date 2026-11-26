import { exigirFechaCalendario, hoyEnBogota } from "../utils/dateUtils.js";
import {
  calcularDiasRestantes,
  clasificarDiasRestantes,
} from "../utils/membershipStatus.js";

/*
 * Reglas sobre el HISTORIAL de mensualidades de un cliente.
 *
 * Son funciones puras: reciben un arreglo de mensualidades (documentos de
 * Mongoose u objetos planos con fechaInicio y fechaVencimiento en AAAA-MM-DD) y
 * devuelven datos. No tocan la base de datos ni Express, y NUNCA modifican el
 * arreglo recibido. Así se prueban sin MongoDB.
 *
 * Vocabulario (cada término es una función distinta, a propósito):
 *
 *   vigente   la mensualidad que cubre HOY (inicio <= hoy <= vencimiento)
 *   actual    la vigente; si no hay, la más reciente que ya empezó
 *   última    la que termina más tarde: la última registrada, aunque aún no empiece
 *
 * Con una renovación anticipada hay dos mensualidades al mismo tiempo: la
 * vigente (en curso) y la última (ya pagada, empieza mañana). Para decirle al
 * cliente cuándo debe volver a pagar vale la ÚLTIMA; para saber si hoy está
 * cubierto vale la VIGENTE. resumirEstadoCliente() reúne ambas.
 */

function comparar(a, b) {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/** Desempate estable cuando dos mensualidades tienen las mismas fechas (no debería pasar). */
function desempatar(a, b) {
  const tiempo = (m) => (m.createdAt instanceof Date ? m.createdAt.getTime() : 0);
  return (
    comparar(tiempo(a), tiempo(b)) ||
    comparar(String(a._id ?? ""), String(b._id ?? ""))
  );
}

function exigirHistorial(membresias) {
  if (!Array.isArray(membresias)) {
    throw new TypeError("El historial debe ser un arreglo de mensualidades.");
  }
  for (const membresia of membresias) {
    exigirFechaCalendario(membresia?.fechaInicio, "fechaInicio de la mensualidad");
    exigirFechaCalendario(
      membresia?.fechaVencimiento,
      "fechaVencimiento de la mensualidad"
    );
  }
}

/**
 * Copia del historial ordenada cronológicamente (por inicio; a igual inicio,
 * por vencimiento). Con `descendente` la más reciente va primero.
 */
export function ordenarHistorial(membresias, { descendente = false } = {}) {
  exigirHistorial(membresias);
  const ordenadas = [...membresias].sort(
    (a, b) =>
      comparar(a.fechaInicio, b.fechaInicio) ||
      comparar(a.fechaVencimiento, b.fechaVencimiento) ||
      desempatar(a, b)
  );
  return descendente ? ordenadas.reverse() : ordenadas;
}

/**
 * La última mensualidad registrada: la que termina más tarde (a igual
 * vencimiento, la que empieza más tarde). null si el cliente no tiene ninguna.
 */
export function obtenerUltimaMembresia(membresias) {
  exigirHistorial(membresias);
  if (membresias.length === 0) return null;

  return membresias.reduce((ultima, candidata) => {
    const orden =
      comparar(candidata.fechaVencimiento, ultima.fechaVencimiento) ||
      comparar(candidata.fechaInicio, ultima.fechaInicio) ||
      desempatar(candidata, ultima);
    return orden > 0 ? candidata : ultima;
  });
}

/**
 * La mensualidad que cubre HOY (día de Bogotá), con ambos extremos incluidos:
 * el día de inicio y el día de vencimiento todavía cuentan. null si ninguna.
 */
export function obtenerMembresiaVigente(membresias, ahora = new Date()) {
  exigirHistorial(membresias);
  const hoy = hoyEnBogota(ahora);

  const queCubren = membresias.filter(
    (m) => m.fechaInicio <= hoy && hoy <= m.fechaVencimiento
  );
  return queCubren.length > 0 ? ordenarHistorial(queCubren).at(-1) : null;
}

/**
 * La mensualidad «actual» del cliente:
 *   1. la vigente (cubre hoy);
 *   2. si no hay, la más reciente que ya empezó (la que venció hace menos);
 *   3. si todas empiezan en el futuro, la primera que empezará;
 *   4. null si no tiene mensualidades.
 */
export function obtenerMembresiaActual(membresias, ahora = new Date()) {
  const vigente = obtenerMembresiaVigente(membresias, ahora);
  if (vigente) return vigente;

  const hoy = hoyEnBogota(ahora);
  const iniciadas = membresias.filter((m) => m.fechaInicio <= hoy);
  if (iniciadas.length > 0) return ordenarHistorial(iniciadas).at(-1);

  return ordenarHistorial(membresias)[0] ?? null;
}

/**
 * Situación de un cliente a partir de su historial. Es lo que usarán el panel
 * y la consulta pública.
 *
 * El estado y los días restantes se calculan sobre la ÚLTIMA mensualidad: si el
 * cliente renovó por adelantado, lo que le importa es cuándo termina lo ya
 * pagado. `cubiertoHoy` dice si hoy tiene una mensualidad en curso; con un
 * hueco (la anterior venció y la siguiente empieza dentro de unos días) el
 * estado puede ser «vigente» y `cubiertoHoy` falso.
 *
 * Sin mensualidades no hay estado: `estado` es null (los tres estados del
 * negocio son de mensualidades, y «sin mensualidades» no es una).
 */
export function resumirEstadoCliente(membresias, ahora = new Date()) {
  const ultima = obtenerUltimaMembresia(membresias);

  if (!ultima) {
    return {
      tieneMembresias: false,
      estado: null,
      diasRestantes: null,
      fechaVencimiento: null,
      valorRenovacion: null,
      ultima: null,
      vigente: null,
      cubiertoHoy: false,
    };
  }

  const diasRestantes = calcularDiasRestantes(ultima, ahora);
  const vigente = obtenerMembresiaVigente(membresias, ahora);

  return {
    tieneMembresias: true,
    estado: clasificarDiasRestantes(diasRestantes),
    diasRestantes,
    fechaVencimiento: ultima.fechaVencimiento,
    valorRenovacion: ultima.valorRenovacion ?? null,
    ultima,
    vigente,
    cubiertoHoy: vigente !== null,
  };
}
