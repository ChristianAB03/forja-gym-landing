/*
 * Formato de lo que el panel muestra. SOLO presentación: ninguna regla del
 * negocio vive aquí. Los estados, los días restantes, los importes y las fechas
 * de vencimiento los calcula SIEMPRE el backend; el frontend únicamente les da
 * forma de texto.
 *
 * Las fechas llegan como «AAAA-MM-DD» y se formatean partiendo el texto, SIN
 * crear un Date: así no hay desfase de un día por la zona horaria del navegador.
 */
const MESES = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];
const MESES_LARGOS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "2027-03-10" -> "10 mar 2027". Lo que no es una fecha AAAA-MM-DD se muestra como «—». */
export function formatearFecha(fecha) {
  const partes = typeof fecha === "string" ? FECHA.exec(fecha) : null;
  if (!partes) return "—";
  const [, anio, mes, dia] = partes;
  return `${Number(dia)} ${MESES[Number(mes) - 1] ?? "?"} ${anio}`;
}

/** "2027-03-10" -> "10 de marzo de 2027". */
export function formatearFechaLarga(fecha) {
  const partes = typeof fecha === "string" ? FECHA.exec(fecha) : null;
  if (!partes) return "—";
  const [, anio, mes, dia] = partes;
  return `${Number(dia)} de ${MESES_LARGOS[Number(mes) - 1] ?? "?"} de ${anio}`;
}

const formatoNumero = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });

/** 70000 -> "$70.000" (pesos colombianos, sin decimales). */
export function formatearPesos(valor) {
  return Number.isFinite(valor) ? `$${formatoNumero.format(valor)}` : "—";
}

/** Un número entero con separador de miles: 1250 -> "1.250". */
export function formatearEntero(valor) {
  return Number.isFinite(valor) ? formatoNumero.format(valor) : "—";
}

/** FGK7M3P9XQ2R -> FG-K7M3P-9XQ2R (como se imprime en el carné). */
export function formatearCodigo(codigo) {
  if (typeof codigo !== "string" || codigo.length !== 12) return codigo ?? "—";
  return `${codigo.slice(0, 2)}-${codigo.slice(2, 7)}-${codigo.slice(7)}`;
}

export const ETIQUETAS_DE_ESTADO = Object.freeze({
  vigente: "Vigente",
  por_vencer: "Por vencer",
  vencida: "Vencida",
});

/** Cómo era el cliente antes de la nueva mensualidad (lo devuelve la vista previa). */
export const ETIQUETAS_DE_SITUACION = Object.freeze({
  sin_mensualidades: "Sin mensualidades anteriores",
  vigente: "Con una mensualidad vigente",
  por_vencer: "Con una mensualidad por vencer",
  vencida: "Con la mensualidad vencida",
});

/** «Vence hoy», «Vence en 3 días», «Venció hace 2 días»… a partir de los días que calcula el backend. */
export function textoDeDias(diasRestantes) {
  if (!Number.isInteger(diasRestantes)) return "";
  if (diasRestantes === 0) return "Vence hoy";
  if (diasRestantes === 1) return "Vence mañana";
  if (diasRestantes > 1) return `Vence en ${formatearEntero(diasRestantes)} días`;
  if (diasRestantes === -1) return "Venció ayer";
  return `Venció hace ${formatearEntero(-diasRestantes)} días`;
}

/**
 * Nombre de una modalidad. Una mensualidad anterior a la etapa 5 no tiene
 * modalidad (la API la devuelve null): se dice tal cual, sin inventar una.
 */
export function nombreDeModalidad(modalidad, nombreDeLaApi) {
  if (nombreDeLaApi) return nombreDeLaApi;
  return modalidad ? modalidad : "Anterior (sin modalidad)";
}

/** «1 mes», «6 meses», «12 meses». */
export function textoDeDuracion(meses) {
  if (!Number.isInteger(meses)) return "";
  return meses === 1 ? "1 mes" : `${meses} meses`;
}
