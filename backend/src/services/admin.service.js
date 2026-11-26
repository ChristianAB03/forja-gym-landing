import { AppError } from "../utils/AppError.js";
import { translateMongooseError } from "../utils/mongooseErrors.js";
import { toPublicAdmin } from "../utils/publicAdmin.js";
import { ROLES_ADMIN, validarAdmin } from "../validators/admin.validator.js";
import { validarPasswordNueva } from "../validators/auth.validator.js";
import { hashPassword } from "./password.service.js";

/**
 * Alta de administradores. NO está conectada a ninguna ruta HTTP: no existe un
 * formulario ni un endpoint público para registrarse como administrador. Solo la
 * usa el comando manual `npm run admin:create` (backend/scripts/create-admin.js),
 * que ejecuta una persona con acceso a la base de datos.
 *
 * Garantías:
 *   - valida nombre y correo, y aplica la política de contraseñas;
 *   - la contraseña se cifra con bcrypt ANTES de guardarse; en la base de datos
 *     solo existe el hash;
 *   - NUNCA modifica una cuenta existente: si el correo ya está registrado,
 *     falla con 409 y no toca nada;
 *   - devuelve solo los datos públicos: el hash no sale de esta función.
 *
 * @param {object} deps
 * @param {ReturnType<import("../repositories/admin.repository.js").createAdminRepository>} deps.adminRepository
 * @param {(password: string) => Promise<string>} [deps.hash]
 */
export function createAdminService({ adminRepository, hash = hashPassword }) {
  return {
    async createAdmin({ nombre, email, password }) {
      const perfil = validarAdmin({ nombre, email });
      validarPasswordNueva(password, perfil);

      if (await adminRepository.existsByEmail(perfil.email)) {
        throw new AppError(409, "Ya existe un administrador con ese correo.", {
          code: "ADMIN_EXISTS",
        });
      }

      const passwordHash = await hash(password);

      let creado;
      try {
        creado = await adminRepository.create({
          ...perfil,
          passwordHash,
          rol: ROLES_ADMIN[0],
          activo: true,
        });
      } catch (err) {
        // Dos altas simultáneas con el mismo correo: la segunda la frena el
        // índice único de MongoDB (409) y tampoco sobrescribe nada.
        throw translateMongooseError(err) ?? err;
      }

      return toPublicAdmin(creado);
    },
  };
}
