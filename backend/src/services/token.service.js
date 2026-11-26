import { randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { JWT_SECRET_MIN_LENGTH } from "../config/env.js";
import { AppError } from "../utils/AppError.js";
import { esObjectIdValido } from "../validators/common.js";

/*
 * Tokens de sesión (JWT).
 *
 * - Algoritmo FIJO: HS256. Al verificar se pasa `algorithms: ["HS256"]`, así que
 *   un token con `alg: none`, HS512 o RS256 se rechaza aunque la firma sea
 *   «correcta» (ataque de confusión de algoritmo).
 * - Se exigen y comprueban `iss`, `aud`, `exp`, `iat`, `sub` y `jti`: un token
 *   sin caducidad no es válido.
 * - El payload NO lleva datos personales ni el rol. Solo el id del
 *   administrador (`sub`). El rol y el estado de la cuenta se leen de la base
 *   de datos en cada solicitud: el cliente no puede influir en ellos y un
 *   administrador desactivado pierde el acceso al instante.
 * - Sin estado: no hay lista de tokens revocados. Para cortar una sesión se
 *   desactiva la cuenta, o se cambia JWT_SECRET (invalida TODAS las sesiones).
 */
export const JWT_ALGORITHM = "HS256";
export const JWT_ISSUER = "forja-gym-api";
export const JWT_AUDIENCE = "forja-gym-admin";

const MENSAJE_TOKEN_INVALIDO = "Sesión no válida. Inicia sesión de nuevo.";

/** Convierte un error de `jose` en un 401. Lo que no es de `jose` (un bug) NO se disfraza. */
function traducirErrorDeToken(err) {
  if (err instanceof AppError) return err;

  const code = err?.code;
  if (code === "ERR_JWT_EXPIRED") {
    return new AppError(401, "Tu sesión expiró. Inicia sesión de nuevo.", {
      code: "TOKEN_EXPIRED",
    });
  }
  // Todos los errores de jose empiezan por ERR_J (JWS, JWT, JOSE).
  if (typeof code === "string" && code.startsWith("ERR_J")) {
    return new AppError(401, MENSAJE_TOKEN_INVALIDO, { code: "INVALID_TOKEN" });
  }
  return err;
}

/**
 * @param {{ secret: string, expiresInSeconds: number }} opciones
 * `now` (un Date) se puede fijar en las pruebas para firmar y verificar en
 * cualquier instante sin esperar.
 */
export function createTokenService({ secret, expiresInSeconds }) {
  if (typeof secret !== "string" || secret.length < JWT_SECRET_MIN_LENGTH) {
    throw new RangeError(
      `El secreto JWT debe tener al menos ${JWT_SECRET_MIN_LENGTH} caracteres aleatorios.`
    );
  }
  if (!Number.isInteger(expiresInSeconds) || expiresInSeconds < 1) {
    throw new RangeError(
      "La duración de la sesión debe ser un número entero de segundos."
    );
  }

  const key = new TextEncoder().encode(secret);

  return {
    expiresInSeconds,

    /** Firma un token para el administrador. Devuelve el token y su fecha de expiración. */
    async sign(adminId, { now = new Date() } = {}) {
      if (!esObjectIdValido(String(adminId))) {
        throw new TypeError("El id del administrador no es un ObjectId válido.");
      }
      const emitido = Math.floor(now.getTime() / 1000);
      const expira = emitido + expiresInSeconds;

      const token = await new SignJWT({})
        .setProtectedHeader({ alg: JWT_ALGORITHM, typ: "JWT" })
        .setSubject(String(adminId))
        .setIssuer(JWT_ISSUER)
        .setAudience(JWT_AUDIENCE)
        .setJti(randomUUID())
        .setIssuedAt(emitido)
        .setExpirationTime(expira)
        .sign(key);

      return { token, expiresAt: new Date(expira * 1000) };
    },

    /**
     * Verifica firma, algoritmo, emisor, audiencia y caducidad. Devuelve el id
     * del administrador o lanza un 401 (TOKEN_EXPIRED o INVALID_TOKEN) sin
     * detalles internos.
     */
    async verify(token, { now = new Date() } = {}) {
      let payload;
      try {
        ({ payload } = await jwtVerify(token, key, {
          algorithms: [JWT_ALGORITHM],
          issuer: JWT_ISSUER,
          audience: JWT_AUDIENCE,
          requiredClaims: ["exp", "iat", "sub", "jti"],
          currentDate: now,
        }));
      } catch (err) {
        throw traducirErrorDeToken(err);
      }

      if (!esObjectIdValido(payload.sub)) {
        throw new AppError(401, MENSAJE_TOKEN_INVALIDO, { code: "INVALID_TOKEN" });
      }
      return {
        adminId: payload.sub,
        jti: payload.jti,
        expiresAt: new Date(payload.exp * 1000),
      };
    },
  };
}
