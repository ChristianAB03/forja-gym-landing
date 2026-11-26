import { randomBytes } from "node:crypto";
import { AppError } from "../utils/AppError.js";
import { logger } from "../utils/logger.js";
import { toPublicAdmin } from "../utils/publicAdmin.js";
import { BCRYPT_COST, hashPassword, verifyPassword } from "./password.service.js";

/** Mensaje ÚNICO para cualquier fallo de credenciales. Ver `login`. */
export const MENSAJE_CREDENCIALES_INVALIDAS = "Correo o contraseña incorrectos.";
export const MENSAJE_SESION_INVALIDA = "Sesión no válida. Inicia sesión de nuevo.";

const credencialesInvalidas = () =>
  new AppError(401, MENSAJE_CREDENCIALES_INVALIDAS, {
    code: "INVALID_CREDENTIALS",
  });
const sesionInvalida = () =>
  new AppError(401, MENSAJE_SESION_INVALIDA, { code: "INVALID_TOKEN" });

/*
 * Hash de una contraseña aleatoria que NADIE conoce. Sirve para que un inicio
 * de sesión con un correo inexistente gaste el mismo tiempo de bcrypt que uno
 * con un correo real: sin él, «correo inexistente» respondería en 1 ms y
 * «contraseña incorrecta» en 60 ms, y esa diferencia delataría qué correos
 * existen. Se calcula una sola vez por coste y por proceso.
 */
const hashesFalsos = new Map();
function hashFalso(cost) {
  let promesa = hashesFalsos.get(cost);
  if (!promesa) {
    promesa = hashPassword(randomBytes(24).toString("base64url"), { cost });
    hashesFalsos.set(cost, promesa);
    // Con un manejador adjunto el rechazo no cuenta como «sin manejar»; y se
    // olvida, para reintentar en el siguiente inicio de sesión.
    promesa.catch(() => hashesFalsos.delete(cost));
  }
  return promesa;
}

/**
 * Inicio de sesión y verificación de sesiones de los administradores.
 *
 * Todo lo externo llega por parámetro (repositorio, tokens, registro), así que
 * la lógica se prueba sin base de datos y sin escribir en la consola.
 *
 * @param {object} deps
 * @param {ReturnType<import("../repositories/admin.repository.js").createAdminRepository>} deps.adminRepository
 * @param {ReturnType<import("./token.service.js").createTokenService>} deps.tokenService
 * @param {{ warn: (mensaje: string) => void }} [deps.log]
 * @param {number} [deps.dummyHashCost] coste del hash de relleno (el de producción por defecto)
 */
export function createAuthService({
  adminRepository,
  tokenService,
  log = logger,
  dummyHashCost = BCRYPT_COST,
}) {
  // Arranca el cálculo ya, sin esperarlo: el primer inicio de sesión lo encuentra hecho.
  hashFalso(dummyHashCost);

  return {
    /**
     * Comprueba correo y contraseña y emite un token.
     *
     * Recibe los datos YA validados (correo normalizado, contraseña de ≤ 72
     * bytes). Cualquier fallo de credenciales, sea cual sea, produce
     * EXACTAMENTE la misma respuesta (401 INVALID_CREDENTIALS):
     *
     *   - el correo no existe        → mismo mensaje, mismo código
     *   - la contraseña no coincide  → mismo mensaje, mismo código
     *   - la cuenta está desactivada → mismo mensaje, mismo código
     *
     * y en los tres casos se ejecuta UNA comparación bcrypt, para que el tiempo
     * de respuesta tampoco los distinga. En el registro del servidor queda solo
     * el motivo, nunca el correo, la contraseña ni el token.
     */
    async login({ email, password }) {
      const admin = await adminRepository.findByEmailWithHash(email);

      const hash =
        typeof admin?.passwordHash === "string"
          ? admin.passwordHash
          : await hashFalso(dummyHashCost);
      const coincide = await verifyPassword(password, hash);

      if (!admin) {
        log.warn("Inicio de sesión rechazado (motivo: cuenta inexistente).");
        throw credencialesInvalidas();
      }
      if (!coincide) {
        log.warn("Inicio de sesión rechazado (motivo: contraseña incorrecta).");
        throw credencialesInvalidas();
      }
      if (admin.activo !== true) {
        log.warn("Inicio de sesión rechazado (motivo: cuenta desactivada).");
        throw credencialesInvalidas();
      }

      const { token, expiresAt } = await tokenService.sign(toPublicAdmin(admin).id);
      return {
        token,
        expiresAt,
        expiresIn: tokenService.expiresInSeconds,
        admin: toPublicAdmin(admin),
      };
    },

    /**
     * Valida un token y devuelve la identidad pública del administrador.
     *
     * Aparte de la firma y la caducidad, CONSULTA la base de datos en cada
     * llamada: si la cuenta ya no existe o se desactivó, el token deja de
     * servir al instante aunque no haya caducado.
     */
    async authenticate(token) {
      const { adminId } = await tokenService.verify(token);
      const admin = await adminRepository.findById(adminId);

      if (!admin || admin.activo !== true) {
        log.warn("Sesión rechazada (motivo: cuenta inexistente o desactivada).");
        throw sesionInvalida();
      }
      return toPublicAdmin(admin);
    },
  };
}
