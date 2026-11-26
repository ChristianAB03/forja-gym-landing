/**
 * Reglas de los listados del panel (paginación y órdenes permitidos). Las usan
 * los validadores de entrada y los repositorios, para que ambos hablen de lo
 * mismo.
 */
export const LIMITE_POR_DEFECTO = 20;
export const LIMITE_MAXIMO = 50;
/** Tope de la página: evita un `skip` absurdo (y costoso) por un número tecleado a mano. */
export const PAGINA_MAXIMA = 10_000;

export const ORDENES_DE_CLIENTES = Object.freeze([
  "nombre_asc",
  "nombre_desc",
  "recientes",
]);
export const ORDEN_DE_CLIENTES_POR_DEFECTO = "nombre_asc";

export const ORDENES_DE_MENSUALIDADES = Object.freeze([
  "vencimiento_asc",
  "vencimiento_desc",
  "nombre_asc",
]);
export const ORDEN_DE_MENSUALIDADES_POR_DEFECTO = "vencimiento_asc";
