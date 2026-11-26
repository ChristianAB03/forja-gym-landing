import { esObjectIdValido } from "../validators/common.js";

/**
 * Los repositorios usan `$in` con identificadores, y con `sanitizeFilter` un
 * operador solo se acepta si el propio código lo marca con `mongoose.trusted()`.
 * Marcarlo equivale a decir «esto no viene del usuario»: por eso, antes, se
 * comprueba que cada elemento sea exactamente un ObjectId (24 caracteres
 * hexadecimales). Lo que no lo sea (un objeto, un operador, un texto cualquiera)
 * lanza TypeError. Se devuelven TEXTOS: es lo que acaba en la consulta.
 */
export function idsValidos(ids) {
  if (!Array.isArray(ids)) {
    throw new TypeError("Lista de identificadores no válida.");
  }
  const lista = ids.map((id) => (typeof id === "string" ? id : String(id)));
  if (!lista.every(esObjectIdValido)) {
    throw new TypeError("Lista de identificadores no válida.");
  }
  return lista;
}
