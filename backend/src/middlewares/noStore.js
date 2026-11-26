/**
 * Las respuestas de la API son dinámicas (y desde la etapa 6 con datos
 * personales): ningún navegador, proxy ni CDN debe guardarlas en caché.
 */
export function noStore(req, res, next) {
  res.set("Cache-Control", "no-store");
  next();
}
