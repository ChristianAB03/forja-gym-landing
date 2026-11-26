/*
 * Lectura segura de los parámetros de la URL de las listas (?q=…&estado=…&pagina=…).
 *
 * La URL la puede escribir cualquiera (un enlace, el historial, a mano): se trata
 * como NO confiable. Aquí solo se aceptan los valores de una lista blanca y el
 * resto se descarta; a la API solo llega lo que pasó por este filtro.
 */
export const LONGITUD_MAXIMA_BUSQUEDA = 60;

/** Un entero ≥ 1 (la página); cualquier otra cosa es 1. */
export function leerPagina(valor) {
  return /^\d{1,6}$/.test(valor ?? "") && Number(valor) >= 1 ? Number(valor) : 1;
}

/** El texto de búsqueda, recortado y con el largo máximo que admite la API. */
export function leerBusqueda(valor) {
  return typeof valor === "string"
    ? valor.trim().slice(0, LONGITUD_MAXIMA_BUSQUEDA)
    : "";
}

/** Devuelve `valor` solo si está en la lista permitida; si no, `undefined`. */
export function leerOpcion(valor, permitidos) {
  return permitidos.includes(valor) ? valor : undefined;
}

/**
 * Copia los parámetros actuales aplicándoles los cambios. Un valor vacío,
 * nulo o indefinido BORRA el parámetro. Salvo que se indique la página, cualquier
 * cambio de filtro vuelve a la primera.
 */
export function conCambios(parametros, cambios) {
  const siguiente = new URLSearchParams(parametros);
  for (const [clave, valor] of Object.entries(cambios)) {
    if (valor === undefined || valor === null || valor === "")
      siguiente.delete(clave);
    else siguiente.set(clave, String(valor));
  }
  if (!Object.hasOwn(cambios, "pagina")) siguiente.delete("pagina");
  if (siguiente.get("pagina") === "1") siguiente.delete("pagina");
  return siguiente;
}
