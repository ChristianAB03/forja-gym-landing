/**
 * Los únicos datos de un administrador que salen del servidor: nada de
 * `passwordHash`, de marcas de tiempo ni de campos internos de MongoDB (`__v`,
 * `_id`). Se construye campo a campo (lista blanca): si el modelo gana un campo
 * nuevo, NO se expone hasta que se añada aquí a propósito.
 *
 * Acepta un documento de Mongoose (`id` es el `_id` como texto) o un objeto
 * plano (pruebas).
 */
export function toPublicAdmin(doc) {
  return {
    id: String(doc.id ?? doc._id),
    nombre: doc.nombre,
    email: doc.email,
    rol: doc.rol,
  };
}
