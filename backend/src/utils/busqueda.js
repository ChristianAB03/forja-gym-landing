/**
 * Búsqueda de clientes por texto libre (nombre, documento o código).
 *
 * Es la ÚNICA definición de cómo se interpreta lo que el administrador escribe
 * en la caja de búsqueda. Lo usan el repositorio real (para armar el filtro de
 * MongoDB) y el repositorio en memoria de las pruebas (para filtrar en JS), de
 * modo que los dos entienden lo mismo.
 *
 *   - NOMBRE: sin mayúsculas ni tildes. «jose perez» encuentra «José Pérez», y
 *     «munoz» encuentra «Muñoz». Se compara contra `nombreBusqueda`, un campo
 *     derivado del nombre que mantiene el modelo (models/Client.js). Cada palabra
 *     escrita debe aparecer en el nombre, en cualquier orden: «perez ana»
 *     encuentra «Ana Pérez».
 *   - DOCUMENTO: por prefijo, sin puntos ni guiones («1.012» encuentra
 *     «1012345678»). Mínimo 3 caracteres para no listar medio gimnasio.
 *   - CÓDIGO: por prefijo, en cualquier formato («fg-k7m» encuentra «FGK7M…»).
 *     Mínimo 4 caracteres: todos los códigos empiezan por «FG».
 *
 * Un cliente coincide si cumple CUALQUIERA de las tres ramas.
 *
 * Todo lo que el administrador escribe se reduce a letras y números antes de
 * llegar a una expresión regular, y además se escapa: no se puede inyectar un
 * patrón ni un operador de MongoDB por esta vía.
 */
export const LONGITUD_MAXIMA_BUSQUEDA = 60;
const MAXIMO_PALABRAS = 5;
const MINIMO_DOCUMENTO = 3;
const MINIMO_CODIGO = 4;

/**
 * Minúsculas, sin tildes ni signos, con un solo espacio entre palabras:
 * «  José   PÉREZ-O'Brien » -> «jose perez o brien». Se aplica igual al nombre
 * guardado y a lo que se busca, así que siempre se comparan formas idénticas.
 */
export function normalizarParaBusqueda(texto) {
  if (typeof texto !== "string") return "";
  return texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Escapa los caracteres con significado en una expresión regular. */
export function escaparRegex(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** «fg-k7m3p» -> «FGK7M3P»; con tildes («José») -> «JOSE». Solo A-Z y 0-9. */
function soloAlfanumericosEnMayusculas(texto) {
  return texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/**
 * Lo que se va a buscar, ya normalizado, o null si no hay nada que buscar.
 *
 *   { palabras: ["ana", "perez"], documento: "1012" | null, codigo: "FGK7M" | null }
 */
export function interpretarBusqueda(texto) {
  if (typeof texto !== "string") return null;

  const palabras = normalizarParaBusqueda(texto)
    .split(" ")
    .filter(Boolean)
    .slice(0, MAXIMO_PALABRAS);
  const alfanumerico = soloAlfanumericosEnMayusculas(texto);

  const busqueda = {
    palabras,
    documento: alfanumerico.length >= MINIMO_DOCUMENTO ? alfanumerico : null,
    codigo: alfanumerico.length >= MINIMO_CODIGO ? alfanumerico : null,
  };
  const hayAlgo =
    busqueda.palabras.length > 0 || busqueda.documento || busqueda.codigo;
  return hayAlgo ? busqueda : null;
}

/**
 * Filtro de MongoDB para una búsqueda interpretada. `prefijo` permite aplicarlo
 * a un cliente anidado (en una agregación: «cliente.»). Devuelve null si no hay
 * búsqueda.
 */
export function filtroDeBusqueda(busqueda, { prefijo = "" } = {}) {
  if (!busqueda) return null;

  const ramas = [];
  if (busqueda.palabras.length > 0) {
    ramas.push({
      $and: busqueda.palabras.map((palabra) => ({
        [`${prefijo}nombreBusqueda`]: new RegExp(escaparRegex(palabra)),
      })),
    });
  }
  if (busqueda.documento) {
    ramas.push({
      [`${prefijo}documento`]: new RegExp(`^${escaparRegex(busqueda.documento)}`),
    });
  }
  if (busqueda.codigo) {
    ramas.push({
      [`${prefijo}codigoCliente`]: new RegExp(`^${escaparRegex(busqueda.codigo)}`),
    });
  }
  return ramas.length === 1 ? ramas[0] : { $or: ramas };
}

/**
 * La misma búsqueda en JavaScript, para el repositorio en memoria de las
 * pruebas. Debe dar exactamente los mismos resultados que `filtroDeBusqueda`
 * (hay una prueba de contrato que lo comprueba contra MongoDB real).
 */
export function coincideConBusqueda(busqueda, cliente) {
  if (!busqueda) return true;

  const { palabras, documento, codigo } = busqueda;
  const nombre = cliente.nombreBusqueda ?? normalizarParaBusqueda(cliente.nombre);

  return (
    (palabras.length > 0 &&
      palabras.every((palabra) => nombre.includes(palabra))) ||
    (documento !== null && String(cliente.documento ?? "").startsWith(documento)) ||
    (codigo !== null && String(cliente.codigoCliente ?? "").startsWith(codigo))
  );
}
