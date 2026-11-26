import { diasEntre, hoyEnBogota, sumarDias } from "./dateUtils.js";

/**
 * Estado de una mensualidad. SE CALCULA, NUNCA SE GUARDA: un estado guardado
 * quedaría desactualizado a medianoche sin que nadie lo tocara.
 *
 *   vigente     más de 5 días restantes
 *   por_vencer  de 0 a 5 días restantes (ambos incluidos)
 *   vencida     la fecha de vencimiento ya pasó (días restantes < 0)
 *
 * El día del vencimiento la mensualidad sigue valiendo (0 días restantes): el
 * vencimiento es inclusivo. Solo cuenta la fecha de vencimiento; la hora del
 * día no influye (ver dateUtils.js).
 */
export const ESTADOS_MEMBRESIA = Object.freeze({
  VIGENTE: "vigente",
  POR_VENCER: "por_vencer",
  VENCIDA: "vencida",
});

export const DIAS_POR_VENCER = 5;

/** Acepta una fecha "AAAA-MM-DD" o una mensualidad (cualquier objeto con fechaVencimiento). */
function extraerVencimiento(membresiaOFecha) {
  return typeof membresiaOFecha === "string"
    ? membresiaOFecha
    : membresiaOFecha?.fechaVencimiento;
}

/**
 * Días que le quedan hasta el vencimiento, contando desde HOY en Bogotá.
 * 0 = vence hoy; negativo = ya venció (-3 = hace tres días).
 */
export function calcularDiasRestantes(membresiaOFecha, ahora = new Date()) {
  return diasEntre(hoyEnBogota(ahora), extraerVencimiento(membresiaOFecha));
}

/** Estado según los días restantes. Es la tabla de reglas del negocio, sin fechas de por medio. */
export function clasificarDiasRestantes(diasRestantes) {
  if (!Number.isInteger(diasRestantes)) {
    throw new TypeError("Los días restantes deben ser un número entero.");
  }
  if (diasRestantes < 0) return ESTADOS_MEMBRESIA.VENCIDA;
  if (diasRestantes <= DIAS_POR_VENCER) return ESTADOS_MEMBRESIA.POR_VENCER;
  return ESTADOS_MEMBRESIA.VIGENTE;
}

export function obtenerEstadoMembresia(membresiaOFecha, ahora = new Date()) {
  return clasificarDiasRestantes(calcularDiasRestantes(membresiaOFecha, ahora));
}

/**
 * Cada estado expresado como un RANGO de fechas de vencimiento, para pedirle a
 * la base de datos solo las mensualidades de un estado sin traerlas todas. Es
 * la MISMA tabla de reglas de arriba, vista desde la fecha en lugar de desde los
 * días restantes (hay una prueba que comprueba que las dos coinciden para cada
 * día alrededor de los límites):
 *
 *   vencida     vencimiento <  hoy                       { hasta: ayer }
 *   por_vencer  hoy <= vencimiento <= hoy + 5            { desde: hoy, hasta: hoy + 5 }
 *   vigente     vencimiento >  hoy + 5                   { desde: hoy + 6 }
 *
 * Los extremos son INCLUSIVOS; una cota ausente significa «sin límite». Las
 * fechas son texto AAAA-MM-DD y ordenan cronológicamente.
 */
export function rangoDeVencimientoParaEstado(estado, ahora = new Date()) {
  const hoy = hoyEnBogota(ahora);

  switch (estado) {
    case ESTADOS_MEMBRESIA.VENCIDA:
      return { hasta: sumarDias(hoy, -1) };
    case ESTADOS_MEMBRESIA.POR_VENCER:
      return { desde: hoy, hasta: sumarDias(hoy, DIAS_POR_VENCER) };
    case ESTADOS_MEMBRESIA.VIGENTE:
      return { desde: sumarDias(hoy, DIAS_POR_VENCER + 1) };
    default:
      throw new TypeError(`Estado de mensualidad desconocido: ${String(estado)}`);
  }
}

export function estaVencida(membresiaOFecha, ahora = new Date()) {
  return calcularDiasRestantes(membresiaOFecha, ahora) < 0;
}
