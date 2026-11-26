import { AppError } from "../utils/AppError.js";

/*
 * Forma exacta del token: «Bearer » y tres segmentos base64url separados por
 * puntos (cabecera.carga.firma). Sin ambigüedad entre cuantificadores, así que
 * no hay riesgo de ReDoS. Lo que no encaje aquí ni llega a verificarse.
 */
const BEARER = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i;
const MAX_LONGITUD_CABECERA = 4096;

export const MENSAJE_AUTENTICACION_REQUERIDA = "Inicia sesión para continuar.";
const MENSAJE_TOKEN_MALFORMADO = "Sesión no válida. Inicia sesión de nuevo.";

/**
 * El token SOLO se acepta en la cabecera `Authorization: Bearer <token>`.
 * Nunca en la URL (`?token=`, `?access_token=`…): las URL acaban en historiales,
 * registros de proxies y cabeceras Referer.
 */
function leerToken(req) {
  const cabecera = req.headers.authorization;

  if (cabecera === undefined) {
    throw new AppError(401, MENSAJE_AUTENTICACION_REQUERIDA, {
      code: "AUTH_REQUIRED",
    });
  }
  const coincidencia =
    typeof cabecera === "string" && cabecera.length <= MAX_LONGITUD_CABECERA
      ? BEARER.exec(cabecera)
      : null;
  if (!coincidencia) {
    throw new AppError(401, MENSAJE_TOKEN_MALFORMADO, { code: "INVALID_TOKEN" });
  }
  return coincidencia[1];
}

/**
 * Exige una sesión de administrador válida. Si lo es, deja la identidad PÚBLICA
 * en `req.admin` ({ id, nombre, email, rol }); si no, 401 (el cliente debe
 * volver a iniciar sesión). Se reutiliza en cualquier ruta privada:
 *
 *   router.use(requireAuth, requireRole("admin"));
 *
 * Valida firma, algoritmo, emisor, audiencia y caducidad, y comprueba EN LA BASE
 * DE DATOS que la cuenta sigue existiendo y activa (ver authService.authenticate).
 *
 * @param {{ authenticate: (token: string) => Promise<object> }} authService
 */
export function createRequireAuth(authService) {
  return async function requireAuth(req, res, next) {
    try {
      req.admin = await authService.authenticate(leerToken(req));
      return next();
    } catch (err) {
      if (err instanceof AppError && err.statusCode === 401) {
        res.set("WWW-Authenticate", 'Bearer realm="forja-gym-admin"');
      }
      return next(err);
    }
  };
}
