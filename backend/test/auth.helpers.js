import { randomBytes } from "node:crypto";
import { SignJWT, generateKeyPair } from "jose";
import { hashPassword } from "../src/services/password.service.js";
import { createAuthService } from "../src/services/auth.service.js";
import {
  JWT_AUDIENCE,
  JWT_ISSUER,
  createTokenService,
} from "../src/services/token.service.js";
import { TEST_JWT_SECRET } from "./helpers.js";

/** Coste mínimo de bcrypt: las pruebas verifican la LÓGICA, no la lentitud del hash. */
export const COSTE_RAPIDO = 4;

/** Contraseña aleatoria distinta en cada ejecución: no hay ninguna escrita en el repositorio. */
export const passwordAleatoria = () => randomBytes(18).toString("base64url");

const idAleatorio = () => randomBytes(12).toString("hex");

/**
 * Repositorio de administradores en memoria. Imita al real en lo que importa
 * para la seguridad: `findById` NO devuelve `passwordHash` (select: false) y
 * `findByEmailWithHash` sí. Registra las llamadas para comprobar qué se consultó.
 */
export function crearRepositorioEnMemoria(admins = []) {
  const almacen = new Map(admins.map((admin) => [admin.id, { ...admin }]));
  const llamadas = [];

  return {
    almacen,
    llamadas,

    async findByEmailWithHash(email) {
      llamadas.push(["findByEmailWithHash", email]);
      return [...almacen.values()].find((admin) => admin.email === email) ?? null;
    },

    async findById(id) {
      llamadas.push(["findById", id]);
      const admin = almacen.get(id);
      if (!admin) return null;
      const sinHash = { ...admin };
      delete sinHash.passwordHash; // como `select: false`: esta consulta nunca lo trae
      return sinHash;
    },

    async existsByEmail(email) {
      llamadas.push(["existsByEmail", email]);
      return [...almacen.values()].some((admin) => admin.email === email);
    },

    async create(datos) {
      llamadas.push(["create", datos.email]);
      const doc = { id: idAleatorio(), ...datos };
      almacen.set(doc.id, doc);
      return doc;
    },
  };
}

/**
 * Un administrador listo para insertar en el repositorio, con su contraseña en
 * claro aparte (solo para que la prueba pueda iniciar sesión).
 */
export async function crearAdminDePrueba({
  nombre = "Ana Prueba",
  email = `ana-${randomBytes(4).toString("hex")}@forja-prueba.test`,
  password = passwordAleatoria(),
  rol = "admin",
  activo = true,
} = {}) {
  const passwordHash = await hashPassword(password, { cost: COSTE_RAPIDO });
  return {
    admin: { id: idAleatorio(), nombre, email, passwordHash, rol, activo },
    password,
  };
}

/** Registro de avisos en memoria: sirve para comprobar QUÉ se escribiría en los logs. */
export function crearRegistroEspia() {
  const lineas = [];
  return { lineas, warn: (mensaje) => lineas.push(String(mensaje)) };
}

/** Todo lo necesario para probar autenticación sin MongoDB, con la criptografía REAL. */
export function crearAuth({
  admins = [],
  secret = TEST_JWT_SECRET,
  expiresInSeconds = 3600,
} = {}) {
  const repo = crearRepositorioEnMemoria(admins);
  const tokenService = createTokenService({ secret, expiresInSeconds });
  const log = crearRegistroEspia();
  const authService = createAuthService({
    adminRepository: repo,
    tokenService,
    log,
    dummyHashCost: COSTE_RAPIDO,
  });
  return { repo, tokenService, authService, log };
}

/* ---------------------------------------------------------------------- */
/* Tokens hostiles                                                         */
/* ---------------------------------------------------------------------- */

const b64url = (valor) => Buffer.from(valor).toString("base64url");

/** Un token «unsecured» (alg: none) con una carga válida: el ataque clásico. */
export function tokenSinFirma(sub, { ahora = Math.floor(Date.now() / 1000) } = {}) {
  const cabecera = b64url(JSON.stringify({ alg: "none", typ: "JWT" }));
  const carga = b64url(
    JSON.stringify({
      sub,
      iss: JWT_ISSUER,
      aud: JWT_AUDIENCE,
      jti: "x",
      iat: ahora,
      exp: ahora + 3600,
    })
  );
  return `${cabecera}.${carga}.`;
}

/**
 * Firma un token con los datos que se pidan, para fabricar casos que el
 * servicio legítimo nunca emitiría (otro algoritmo, sin `exp`, otro emisor…).
 */
export async function firmarToken({
  alg = "HS256",
  clave,
  sub,
  iss = JWT_ISSUER,
  aud = JWT_AUDIENCE,
  jti = "prueba",
  iat = Math.floor(Date.now() / 1000),
  exp = iat + 3600,
  extra = {},
  quitar = [],
}) {
  const claveFirma = clave ?? new TextEncoder().encode(TEST_JWT_SECRET);
  let jwt = new SignJWT({ ...extra }).setProtectedHeader({ alg, typ: "JWT" });
  if (sub !== undefined && !quitar.includes("sub")) jwt = jwt.setSubject(sub);
  if (iss && !quitar.includes("iss")) jwt = jwt.setIssuer(iss);
  if (aud && !quitar.includes("aud")) jwt = jwt.setAudience(aud);
  if (!quitar.includes("jti")) jwt = jwt.setJti(jti);
  if (!quitar.includes("iat")) jwt = jwt.setIssuedAt(iat);
  if (!quitar.includes("exp")) jwt = jwt.setExpirationTime(exp);
  return jwt.sign(claveFirma);
}

/** Un par de claves asimétricas (ES256 es rápido de generar) para el ataque de confusión de algoritmo. */
export const generarClaveAsimetrica = () => generateKeyPair("ES256");
