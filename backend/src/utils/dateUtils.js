/**
 * Fechas calendario de las mensualidades.
 *
 * CONVENCIÓN (léela antes de tocar fechas en este proyecto):
 *
 *   El gimnasio opera en Colombia (America/Bogota, UTC-5, sin horario de verano).
 *   Una fecha de mensualidad es un DÍA DEL CALENDARIO, no un instante. Se
 *   representa SIEMPRE como texto "AAAA-MM-DD" (p. ej. "2027-01-31") y así se
 *   guarda en MongoDB. Nunca como Date.
 *
 * Por qué texto y no Date:
 *   - Un Date es un instante. "31 de enero" guardado como medianoche UTC se lee
 *     como "30 de enero, 7 p. m." en Bogotá: el clásico error de un día.
 *   - Con texto, lo que se guarda, se envía por JSON y se muestra es idéntico
 *     en cualquier zona horaria. No hay conversiones que puedan fallar.
 *   - El texto ISO ordena cronológicamente: los índices y las comparaciones
 *     ($lt, $gte, ordenar) funcionan directamente.
 *
 * "Hoy" es el día calendario de Bogotá en el instante `ahora` (hoyEnBogota). Los
 * días entre dos fechas se calculan con NÚMEROS ENTEROS DE DÍA, no con la
 * diferencia en milisegundos de dos instantes: así un vencimiento "hoy" da 0
 * días a las 00:00 y a las 23:59 por igual, y nada cambia con la zona horaria
 * del servidor (Render usa UTC).
 *
 * Rango admitido: años 2000 a 2100, para atrapar errores de tipeo como 2072 o 0227.
 */

export const ZONA_HORARIA = "America/Bogota";
export const ANIO_MINIMO = 2000;
export const ANIO_MAXIMO = 2100;

const MS_POR_DIA = 86_400_000;
const FORMATO = /^(\d{4})-(\d{2})-(\d{2})$/;

const formatoBogota = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONA_HORARIA,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Medianoche UTC, en milisegundos, de un texto que ya cumple FORMATO. */
function aMilisegundos(fecha) {
  const [, anio, mes, dia] = FORMATO.exec(fecha);
  return Date.UTC(Number(anio), Number(mes) - 1, Number(dia));
}

function describir(valor) {
  return typeof valor === "string"
    ? JSON.stringify(valor.slice(0, 30))
    : typeof valor;
}

/**
 * ¿Es un día real del calendario en formato AAAA-MM-DD estricto?
 * Rechaza "2027-02-30" (Date lo desbordaría a marzo), "2027-1-5", horas,
 * objetos Date y cualquier cosa que no sea texto.
 */
export function esFechaCalendario(valor) {
  if (typeof valor !== "string") return false;
  const partes = FORMATO.exec(valor);
  if (!partes) return false;

  const anio = Number(partes[1]);
  if (anio < ANIO_MINIMO || anio > ANIO_MAXIMO) return false;

  return new Date(aMilisegundos(valor)).toISOString().slice(0, 10) === valor;
}

/** Igual que esFechaCalendario, pero lanza si no lo es. Devuelve la misma fecha. */
export function exigirFechaCalendario(valor, nombre = "La fecha") {
  if (!esFechaCalendario(valor)) {
    throw new TypeError(
      `${nombre} debe ser una fecha calendario AAAA-MM-DD válida (se recibió ${describir(valor)}).`
    );
  }
  return valor;
}

/** Número entero de días desde 1970-01-01 hasta esa fecha. */
export function numeroDeDia(fecha) {
  return aMilisegundos(exigirFechaCalendario(fecha)) / MS_POR_DIA;
}

export function fechaDesdeNumeroDeDia(numero) {
  if (!Number.isInteger(numero)) {
    throw new TypeError("El número de día debe ser un entero.");
  }
  return new Date(numero * MS_POR_DIA).toISOString().slice(0, 10);
}

/** Suma (o resta, si es negativo) un número entero de días a una fecha calendario. */
export function sumarDias(fecha, dias) {
  if (!Number.isInteger(dias))
    throw new TypeError("Los días a sumar deben ser un entero.");
  return fechaDesdeNumeroDeDia(numeroDeDia(fecha) + dias);
}

/** Días de `desde` a `hasta`: positivo si `hasta` es posterior, negativo si es anterior. */
export function diasEntre(desde, hasta) {
  return numeroDeDia(hasta) - numeroDeDia(desde);
}

/** Cuántos días tiene el mes `mes` (1-12) del año `anio`. */
function diasDelMes(anio, mes) {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

/**
 * Suma `meses` MESES CALENDARIO a una fecha (negativo resta). Si el día no existe
 * en el mes de llegada, queda en el ÚLTIMO día de ese mes:
 *
 *   2027-01-31 + 1 mes   ->  2027-02-28   (y NO 2027-03-03, como hace setMonth)
 *   2028-01-31 + 1 mes   ->  2028-02-29   (bisiesto)
 *   2027-08-31 + 6 meses ->  2028-02-29
 *   2028-02-29 + 12 meses -> 2029-02-28
 *
 * No encadena: suma de una sola vez desde la fecha original. Lanza si el
 * resultado queda fuera de los años 2000-2100.
 */
export function sumarMeses(fecha, meses) {
  if (!Number.isInteger(meses)) {
    throw new TypeError("Los meses a sumar deben ser un entero.");
  }
  const [, anioTexto, mesTexto, diaTexto] = FORMATO.exec(
    exigirFechaCalendario(fecha)
  );

  const totalMeses = Number(anioTexto) * 12 + (Number(mesTexto) - 1) + meses;
  const anio = Math.floor(totalMeses / 12);
  const mes = totalMeses - anio * 12 + 1;
  const dia = Math.min(Number(diaTexto), diasDelMes(anio, mes));

  const resultado = [
    String(anio).padStart(4, "0"),
    String(mes).padStart(2, "0"),
    String(dia).padStart(2, "0"),
  ].join("-");
  return exigirFechaCalendario(resultado, "La fecha resultante");
}

/**
 * Último día (INCLUIDO) de una mensualidad de `duracionMeses` meses calendario
 * que empieza en `fechaInicio`.
 *
 * Un período va de inicio a vencimiento con ambos días incluidos y el siguiente
 * empieza el día SIGUIENTE al vencimiento (ver renewal.service.js). Para que
 * los períodos encadenados no dejen huecos ni se desplacen un día cada mes, el
 * vencimiento es el día anterior al «aniversario» de la fecha de inicio:
 *
 *   inicio 2027-01-01, 1 mes   ->  2027-01-31     (siguiente: 2027-02-01)
 *   inicio 2027-02-01, 1 mes   ->  2027-02-28     (siguiente: 2027-03-01)
 *   inicio 2027-01-15, 1 mes   ->  2027-02-14     (siguiente: 2027-02-15)
 *   inicio 2027-01-15, 6 meses ->  2027-07-14
 *   inicio 2027-01-01, 12 meses -> 2027-12-31
 *
 * Si el día de inicio NO EXISTE en el mes de llegada (el 29, 30 o 31 en un mes
 * más corto), la mensualidad llega hasta el último día de ese mes y la siguiente
 * empieza el día 1:
 *
 *   inicio 2027-01-31, 1 mes   ->  2027-02-28     (siguiente: 2027-03-01)
 *   inicio 2027-08-31, 6 meses ->  2028-02-29     (siguiente: 2028-03-01)
 *
 * Los inicios en los días 1 a 28 mantienen su día de corte indefinidamente.
 */
export function calcularVencimiento(fechaInicio, duracionMeses) {
  if (!Number.isInteger(duracionMeses) || duracionMeses < 1) {
    throw new TypeError(
      "La duración debe ser un número entero de meses (mínimo 1)."
    );
  }
  const aniversario = sumarMeses(fechaInicio, duracionMeses);
  const diaInicio = Number(fechaInicio.slice(8, 10));
  const diaAniversario = Number(aniversario.slice(8, 10));

  // El día de inicio no existe en el mes de llegada: se llega a su último día.
  if (diaAniversario < diaInicio) return aniversario;
  return sumarDias(aniversario, -1);
}

/**
 * El día calendario de Bogotá en el instante `ahora`, como "AAAA-MM-DD".
 *
 * `ahora` es un instante (Date). No depende de la zona horaria del proceso:
 * 2027-02-01T03:00:00Z (medianoche pasada en UTC) sigue siendo 31 de enero en
 * Bogotá, y una mensualidad que vence el 31 todavía está vigente.
 */
export function hoyEnBogota(ahora = new Date()) {
  if (!(ahora instanceof Date) || Number.isNaN(ahora.getTime())) {
    throw new TypeError("`ahora` debe ser un Date válido.");
  }
  const partes = Object.fromEntries(
    formatoBogota.formatToParts(ahora).map((parte) => [parte.type, parte.value])
  );
  return `${partes.year}-${partes.month}-${partes.day}`;
}
