import { Admin } from "../models/Admin.js";

/**
 * Acceso a la colección `administradores`. Es la ÚNICA pieza de la
 * autenticación que toca la base de datos, así que el resto (login, tokens,
 * middleware) se prueba sin MongoDB inyectando un repositorio en memoria.
 *
 * Devuelve documentos de Mongoose, no objetos planos: si alguno se serializara
 * por descuido, `toJSON` eliminaría `passwordHash`.
 */
export function createAdminRepository(Model = Admin) {
  return {
    /**
     * Para el inicio de sesión: ÚNICA consulta que trae `passwordHash`. El correo
     * debe llegar ya validado como texto y normalizado.
     */
    findByEmailWithHash(email) {
      return Model.findOne({ email }).select("+passwordHash");
    },

    /** Para cada solicitud autenticada: sin `passwordHash` (select: false). */
    findById(id) {
      return Model.findById(id);
    },

    async existsByEmail(email) {
      return (await Model.exists({ email })) !== null;
    },

    create(datos) {
      return Model.create(datos);
    },
  };
}
