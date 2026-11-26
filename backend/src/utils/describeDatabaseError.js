import { redactSecrets } from "./redact.js";

const AUTH_FAILED = /authentication failed|bad auth|AuthenticationFailed/i;
const DNS_FAILED = /querySrv|ENOTFOUND|EAI_AGAIN|DNSHostNotFound/i;
const NOT_AUTHORIZED = /not authorized|Unauthorized/i;
const DUPLICATE_KEY = /E11000|duplicate key/i;

/**
 * Convierte un error de MongoDB (de conexión o de preparación de índices) en un
 * mensaje accionable.
 *
 * Los errores del driver son crípticos ("Server selection timed out…"); aquí
 * se traducen a la causa probable y a qué revisar en Atlas o en la red. El
 * detalle técnico se añade al final, siempre pasando por redactSecrets: este
 * texto nunca incluye la URI ni las credenciales. Tampoco el valor duplicado de
 * un error E11000 (`dup key: { documento: "…" }`), que es un dato personal.
 */
export function describeDatabaseError(err) {
  const name = err?.name ?? "Error";
  const message = String(err?.message ?? err ?? "");
  const detail = redactSecrets(message.split("\n")[0])
    .replace(/dup key:.*$/i, "dup key: {…}")
    .slice(0, 300);
  const technical = `[${name}: ${detail}]`;

  if (name === "MongoParseError") {
    return (
      "MONGODB_URI tiene un formato inválido. Pega la cadena completa de Atlas y " +
      "codifica en %XX los caracteres especiales de la contraseña (@ : / ? # [ ] %). " +
      technical
    );
  }

  if (AUTH_FAILED.test(message)) {
    return (
      "Autenticación fallida: revisa el usuario y la contraseña del usuario de " +
      "base de datos en Atlas (Database Access). Si la contraseña tiene " +
      "caracteres especiales, deben ir codificados (%XX) dentro de la URI. " +
      technical
    );
  }

  if (DNS_FAILED.test(message)) {
    return (
      "No se pudo resolver el host del clúster (DNS). Causas habituales: el " +
      "clúster está pausado (Atlas pausa los gratuitos tras 30 días sin " +
      "conexiones), tu red bloquea las consultas SRV (usa la cadena estándar " +
      "mongodb:// de Atlas, con «SRV» desactivado) o no hay internet. " +
      technical
    );
  }

  // El driver lanza MongoServerSelectionError y Mongoose lo reenvía envuelto
  // como MongooseServerSelectionError: se aceptan los dos nombres.
  if (/ServerSelectionError$/.test(name)) {
    return (
      "No se pudo contactar con el clúster. Causas habituales: la IP desde la " +
      "que se conecta (tu equipo o Render) no está en Network Access de Atlas, " +
      "el clúster está pausado o no hay conexión a internet. " +
      technical
    );
  }

  if (NOT_AUTHORIZED.test(message)) {
    return (
      "El usuario de la base de datos no tiene permisos suficientes. Concédele el " +
      "rol readWrite sobre la base de datos (Atlas > Database Access): lo necesita " +
      "para crear las colecciones y los índices. " +
      technical
    );
  }

  if (DUPLICATE_KEY.test(message)) {
    return (
      "Hay datos duplicados que impiden crear un índice único. Revisa en el " +
      "detalle qué colección e índice son, y elimina o corrige los duplicados. " +
      technical
    );
  }

  return `No se pudo completar la conexión con MongoDB. ${technical}`;
}
