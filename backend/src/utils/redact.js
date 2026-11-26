/**
 * Oculta los secretos que puedan aparecer dentro de un texto: credenciales de
 * una cadena de conexión de MongoDB, tokens JWT, cabeceras `Bearer` y campos
 * sensibles de un JSON.
 *
 * Los errores del driver o de terceros pueden arrastrar la URI completa, y un
 * descuido podría imprimir una cabecera o un cuerpo. Todo lo que se escribe en
 * los logs pasa por aquí, por si acaso: es la última red de seguridad, no la
 * primera (el código no debería registrar nunca cuerpos ni cabeceras).
 */
const URI_CREDENTIALS = /(mongodb(?:\+srv)?:\/\/)[^/\s]*@/gi;
const BEARER = /(bearer\s+)[A-Za-z0-9._~+/-]+=*/gi;
const JWT = /eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g;
// El valor admite comillas escapadas (\"): con `[^"]*` se cortaría en la primera y
// el resto de la contraseña quedaría a la vista.
const CAMPO_SENSIBLE =
  /("(?:password|passwordHash|contraseña|token|authorization|jwt_secret)"\s*:\s*")(?:[^"\\]|\\.)*/gi;

export function redactSecrets(text) {
  return String(text)
    .replace(URI_CREDENTIALS, "$1***:***@")
    .replace(BEARER, "$1***")
    .replace(JWT, "[JWT]")
    .replace(CAMPO_SENSIBLE, "$1***");
}
