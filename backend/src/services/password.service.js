import bcrypt from "bcryptjs";
import {
  PASSWORD_MAX_BYTES,
  bytesDe,
  normalizarPassword,
} from "../validators/auth.validator.js";

/**
 * Coste de bcrypt: 10 (el mínimo que recomienda OWASP).
 *
 * Con 10, una verificación tarda ~60 ms en un equipo normal. Render Free
 * reparte una fracción de CPU (~0,1), así que allí puede acercarse a 1 s: es
 * aceptable para un inicio de sesión. Con 12 el tiempo se cuadruplica y podría
 * rozar los 2-3 s. El coste va DENTRO de cada hash, así que quien crea el
 * administrador desde un equipo potente NO debe subirlo: la verificación se
 * hace después en el servidor, con el coste con el que se creó.
 */
export const BCRYPT_COST = 10;

/** Genera el hash bcrypt de una contraseña (ya aprobada por la política). */
export async function hashPassword(password, { cost = BCRYPT_COST } = {}) {
  const texto = normalizarPassword(password);
  // Red de seguridad: bcrypt truncaría en silencio y quedaría una contraseña
  // más corta de lo que cree quien la eligió.
  if (typeof texto !== "string" || bytesDe(texto) > PASSWORD_MAX_BYTES) {
    throw new RangeError(
      `La contraseña no puede superar ${PASSWORD_MAX_BYTES} bytes.`
    );
  }
  return bcrypt.hash(texto, cost);
}

/**
 * ¿Coincide la contraseña con el hash? Nunca lanza: cualquier problema (hash
 * malformado, coste ilegal, contraseña demasiado larga) es simplemente «no».
 *
 * Una contraseña de más de 72 bytes se rechaza en lugar de compararse: bcrypt
 * la truncaría y autenticaría contra el hash de sus primeros 72 bytes.
 */
export async function verifyPassword(password, hash) {
  const texto = normalizarPassword(password);
  if (typeof texto !== "string" || typeof hash !== "string") return false;
  if (bytesDe(texto) > PASSWORD_MAX_BYTES) return false;

  try {
    return await bcrypt.compare(texto, hash);
  } catch {
    return false;
  }
}
