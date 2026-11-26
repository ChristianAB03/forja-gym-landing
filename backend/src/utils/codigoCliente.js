import { randomInt } from "node:crypto";

/**
 * Código de cliente: identificador interno que se ve en el panel (búsqueda,
 * carné). NO es la cédula. La consulta pública de mensualidad ya no lo usa: se
 * consulta con el documento y los últimos 4 dígitos del teléfono.
 *
 *   FG-K7M3P-9XQ2R   (se muestra así)   ·   FGK7M3P9XQ2R   (se guarda así)
 *
 * - 10 caracteres aleatorios de un alfabeto de 30 símbolos: 30^10 ≈ 5,9 × 10^14
 *   combinaciones (~49 bits). El prefijo «FG» solo ayuda a reconocerlo.
 * - Se genera con crypto.randomInt (generador criptográficamente seguro y sin
 *   sesgo de módulo). Math.random no sirve: es predecible.
 * - No es secuencial ni se deriva de ningún dato del cliente.
 * - El alfabeto excluye 0/O, 1/I/L y U, que se confunden al leerlos o dictarlos.
 * - Se guarda en forma canónica (mayúsculas, sin guiones ni espacios) y se
 *   normaliza igual al buscar, así "fg-k7m3p-9xq2r" y "FGK7M3P9XQ2R" son el mismo.
 *
 * La unicidad la garantiza el índice único de MongoDB, no este generador. Con
 * ese espacio una colisión es prácticamente imposible, pero si ocurriera el
 * insert falla con E11000 y quien crea el cliente solo debe reintentar.
 */
export const CODIGO_PREFIJO = "FG";
export const CODIGO_ALFABETO = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
export const CODIGO_LONGITUD_ALEATORIA = 10;

const FORMATO_CANONICO = new RegExp(
  `^${CODIGO_PREFIJO}[${CODIGO_ALFABETO}]{${CODIGO_LONGITUD_ALEATORIA}}$`
);

/** `entero` se puede sustituir en las pruebas; en producción es crypto.randomInt. */
export function generarCodigoCliente(entero = randomInt) {
  let sufijo = "";
  for (let i = 0; i < CODIGO_LONGITUD_ALEATORIA; i++) {
    sufijo += CODIGO_ALFABETO[entero(CODIGO_ALFABETO.length)];
  }
  return CODIGO_PREFIJO + sufijo;
}

/** Forma canónica: mayúsculas y solo letras y números. Lo que no es texto se devuelve igual. */
export function normalizarCodigoCliente(valor) {
  if (typeof valor !== "string") return valor;
  return valor.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function esCodigoClienteValido(valor) {
  return typeof valor === "string" && FORMATO_CANONICO.test(valor);
}

/** Para mostrarlo o imprimirlo en un carné: FGK7M3P9XQ2R -> FG-K7M3P-9XQ2R. */
export function formatearCodigoCliente(codigo) {
  return `${codigo.slice(0, 2)}-${codigo.slice(2, 7)}-${codigo.slice(7)}`;
}
