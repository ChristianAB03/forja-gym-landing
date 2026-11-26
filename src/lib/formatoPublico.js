/*
 * Formato de lo que la consulta pública de mensualidad muestra. SOLO presentación:
 * ninguna regla del negocio vive aquí. El estado, los días restantes, la fecha de
 * vencimiento y el valor de renovación los calcula SIEMPRE el backend; el
 * frontend únicamente les da forma de texto.
 *
 * Las fechas llegan como «AAAA-MM-DD» y se formatean partiendo el texto, SIN
 * crear un Date: así no hay desfase de un día por la zona horaria del navegador.
 *
 * (Es el mismo formato que usa el panel de gestión, pero el sitio público no
 * puede cargar código del panel, así que las pocas funciones que hacen falta
 * viven aquí.)
 */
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

/** "2027-03-10" -> "10 de marzo de 2027". Lo que no es una fecha AAAA-MM-DD se muestra como «—». */
export function formatearFechaLarga(fecha) {
  const partes = typeof fecha === "string" ? FECHA.exec(fecha) : null;
  if (!partes) return "—";
  const [, anio, mes, dia] = partes;
  const nombreDelMes = MESES_LARGOS[Number(mes) - 1];
  if (!nombreDelMes) return "—";
  return `${Number(dia)} de ${nombreDelMes} de ${anio}`;
}

const formatoNumero = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });

/** 350000 -> "$350.000 COP". Sin un importe válido devuelve null: no se inventa ninguno. */
export function formatearPesos(valor) {
  return Number.isSafeInteger(valor) && valor > 0
    ? `$${formatoNumero.format(valor)} COP`
    : null;
}

/**
 * Los días que le quedan, dichos como una persona: «30 días», «1 día», «Vence
 * hoy», «Venció ayer», «Venció hace 3 días». Lo que no es un entero se deja vacío.
 */
export function textoDeDiasRestantes(dias) {
  if (!Number.isInteger(dias)) return "";
  if (dias === 0) return "Vence hoy";
  if (dias === 1) return "1 día";
  if (dias > 1) return `${formatoNumero.format(dias)} días`;
  if (dias === -1) return "Venció ayer";
  return `Venció hace ${formatoNumero.format(-dias)} días`;
}

export const ETIQUETAS_DE_ESTADO = Object.freeze({
  vigente: "Vigente",
  por_vencer: "Por vencer",
  vencida: "Vencida",
});
