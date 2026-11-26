import { existsSync } from "node:fs";
import { isIP } from "node:net";
import { fileURLToPath } from "node:url";

const ENVIRONMENTS = ["development", "production", "test"];
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const DEFAULT_ENV_FILE = fileURLToPath(new URL("../../.env", import.meta.url));

/**
 * Error de configuración: agrupa TODOS los problemas detectados para que se
 * corrijan de una sola vez. Los mensajes nombran la variable y el motivo, pero
 * nunca repiten el valor de MONGODB_URI.
 */
export class ConfigError extends Error {
  constructor(problems) {
    super(
      "Configuración inválida del servidor:\n" +
        problems.map((p) => `  - ${p}`).join("\n") +
        "\nRevisa backend/.env.example y la sección «Variables de entorno» de backend/README.md."
    );
    this.name = "ConfigError";
    this.problems = problems;
  }
}

/**
 * Carga backend/.env si existe (uso local). Las variables que ya estén definidas
 * en el entorno tienen prioridad, así que en Render mandan las del panel.
 * Usa la función nativa de Node (>= 20.12): no hace falta la dependencia dotenv.
 */
export function loadEnvFile(path = DEFAULT_ENV_FILE) {
  if (!existsSync(path)) return false;
  process.loadEnvFile(path);
  return true;
}

/** Valor sin espacios; una variable vacía cuenta como no definida. */
function read(env, key) {
  const value = env[key];
  if (value === undefined || value === null) return undefined;
  const trimmed = String(value).trim();
  return trimmed === "" ? undefined : trimmed;
}

function parseNodeEnv(raw, problems) {
  if (!raw) {
    problems.push(
      `NODE_ENV: obligatoria. Valores válidos: ${ENVIRONMENTS.join(", ")}.`
    );
    return undefined;
  }
  if (!ENVIRONMENTS.includes(raw)) {
    problems.push(
      `NODE_ENV: «${raw}» no es válido. Valores válidos: ${ENVIRONMENTS.join(", ")}.`
    );
    return undefined;
  }
  return raw;
}

function parsePort(raw, problems) {
  if (raw === undefined) return 3000;
  const port = Number(raw);
  if (!/^\d+$/.test(raw) || port < 1 || port > 65535) {
    problems.push(`PORT: «${raw}» no es un puerto válido (1-65535).`);
    return 3000;
  }
  return port;
}

function parseHost(raw, problems) {
  if (raw === undefined) return "0.0.0.0";
  if (raw === "localhost" || isIP(raw)) return raw;
  problems.push(
    `HOST: «${raw}» debe ser una dirección IP (0.0.0.0, 127.0.0.1…) o «localhost».`
  );
  return "0.0.0.0";
}

function parseMongoUri(raw, problems) {
  if (!raw) {
    problems.push(
      "MONGODB_URI: obligatoria. Es la cadena de conexión de MongoDB Atlas."
    );
    return "";
  }
  if (/[<>]/.test(raw)) {
    problems.push(
      "MONGODB_URI: aún contiene marcadores de posición (<db_username>, <db_password>…). " +
        "Sustitúyelos por los valores reales de Atlas."
    );
    return "";
  }
  if (!/^mongodb(\+srv)?:\/\/\S+$/.test(raw)) {
    problems.push(
      "MONGODB_URI: debe empezar por mongodb:// o mongodb+srv:// y no contener espacios."
    );
    return "";
  }
  return raw;
}

/**
 * FRONTEND_URL admite varios orígenes separados por comas. Se normalizan a
 * `origin` (sin barra final ni ruta) porque eso es lo que envía el navegador en
 * la cabecera Origin. Sin comodines: cada origen permitido se declara a mano.
 */
function parseOrigins(raw, isProduction, problems) {
  if (!raw) {
    problems.push(
      "FRONTEND_URL: obligatoria. URL del frontend (varias, separadas por comas)."
    );
    return [];
  }

  const origins = new Set();
  const items = raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  for (const item of items) {
    if (item.includes("*")) {
      problems.push(
        `FRONTEND_URL: no se admiten comodines («${item}»). Declara cada origen explícitamente.`
      );
      continue;
    }

    let url;
    try {
      url = new URL(item);
    } catch {
      problems.push(
        `FRONTEND_URL: «${item}» no es una URL válida (ej. https://mi-sitio.vercel.app).`
      );
      continue;
    }

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      problems.push(`FRONTEND_URL: «${item}» debe empezar por http:// o https://.`);
      continue;
    }

    if (
      isProduction &&
      url.protocol !== "https:" &&
      !LOCAL_HOSTS.has(url.hostname)
    ) {
      problems.push(
        `FRONTEND_URL: en producción «${item}» debe usar https:// (solo localhost puede usar http://).`
      );
      continue;
    }

    origins.add(url.origin);
  }

  return [...origins];
}

/**
 * Número de proxies de confianza delante de la app (Express `trust proxy`).
 * Por defecto 1 en producción (el balanceador de Render) y 0 en local. Se
 * rechaza `true`: haría confiar en la primera IP de X-Forwarded-For, que el
 * cliente puede falsificar para esquivar el límite de solicitudes.
 */
function parseTrustProxy(raw, isProduction, problems) {
  if (raw === undefined) return isProduction ? 1 : 0;
  if (/^\d+$/.test(raw)) return Number(raw);
  problems.push(
    `TRUST_PROXY: «${raw}» no es válido. Usa el número de proxies de confianza (0, 1, 2…); ` +
      "no se admite «true» porque permite falsificar la IP del cliente."
  );
  return 0;
}

function parseInteger(raw, { key, fallback, min }, problems) {
  if (raw === undefined) return fallback;
  if (!/^\d+$/.test(raw) || Number(raw) < min) {
    problems.push(
      `${key}: «${raw}» debe ser un número entero mayor o igual a ${min}.`
    );
    return fallback;
  }
  return Number(raw);
}

/* HS256 exige una clave de al menos 256 bits. 43 caracteres base64url son
   256 bits (32 bytes). La librería firmaría con una clave de 5 bytes sin
   quejarse: la longitud hay que exigirla aquí. */
export const JWT_SECRET_MIN_LENGTH = 43;

/**
 * Secreto con el que se firman las sesiones. Los mensajes dicen QUÉ falla, nunca
 * repiten el valor. Se rechazan los marcadores de posición y los secretos sin
 * variedad (una frase, «aaaa…»): tiene que ser aleatorio de verdad.
 */
function parseJwtSecret(raw, problems) {
  if (!raw) {
    problems.push(
      "JWT_SECRET: obligatoria. Es el secreto con el que se firman las sesiones; genera uno aleatorio (ver backend/.env.example)."
    );
    return "";
  }
  if (/[<>]/.test(raw)) {
    problems.push(
      "JWT_SECRET: aún contiene un marcador de posición. Genera un valor aleatorio (ver backend/.env.example)."
    );
    return "";
  }
  if (raw.length < JWT_SECRET_MIN_LENGTH) {
    problems.push(
      `JWT_SECRET: es demasiado corta; debe tener al menos ${JWT_SECRET_MIN_LENGTH} caracteres aleatorios.`
    );
    return "";
  }
  if (new Set(raw).size < 12) {
    problems.push(
      "JWT_SECRET: tiene muy poca variedad de caracteres; debe ser aleatoria (no una frase ni caracteres repetidos)."
    );
    return "";
  }
  return raw;
}

const SEGUNDOS_POR_UNIDAD = { s: 1, m: 60, h: 3600, d: 86400 };
const JWT_MIN_SEGUNDOS = 60;
const JWT_MAX_SEGUNDOS = 24 * 3600;

/**
 * Duración de la sesión: un número y una unidad (30m, 2h, 1d). Entre 1 minuto y
 * 24 horas. No hay renovación de sesión, así que un tope bajo limita lo que
 * podría hacer un token robado.
 */
function parseJwtExpiresIn(raw, problems) {
  const fallback = { text: "2h", seconds: 2 * 3600 };
  if (raw === undefined) return fallback;

  const partes = /^(\d+)([smhd])$/.exec(raw);
  const seconds = partes ? Number(partes[1]) * SEGUNDOS_POR_UNIDAD[partes[2]] : NaN;

  if (!(seconds >= JWT_MIN_SEGUNDOS && seconds <= JWT_MAX_SEGUNDOS)) {
    problems.push(
      `JWT_EXPIRES_IN: «${raw}» no es válido. Usa un número y una unidad (30m, 2h, 1d), entre 1m y 24h.`
    );
    return fallback;
  }
  return { text: raw, seconds };
}

/**
 * Solo la cadena de conexión: lo usan los scripts que no arrancan el servidor
 * (p. ej. crear el primer administrador) y no deben exigir el resto de variables.
 */
export function loadMongoUri(env = process.env) {
  const problems = [];
  const uri = parseMongoUri(read(env, "MONGODB_URI"), problems);
  if (problems.length > 0) throw new ConfigError(problems);
  return uri;
}

/**
 * Lee y valida las variables de entorno. Es una función PURA (recibe el
 * entorno como argumento), por eso se puede probar sin tocar process.env.
 *
 * Lanza ConfigError con todos los problemas a la vez; si todo es correcto,
 * devuelve la configuración ya tipada e inmutable.
 */
export function loadConfig(env = process.env) {
  const problems = [];

  const nodeEnv = parseNodeEnv(read(env, "NODE_ENV"), problems);
  const isProduction = nodeEnv === "production";

  const port = parsePort(read(env, "PORT"), problems);
  const host = parseHost(read(env, "HOST"), problems);
  const mongodbUri = parseMongoUri(read(env, "MONGODB_URI"), problems);
  const frontendOrigins = parseOrigins(
    read(env, "FRONTEND_URL"),
    isProduction,
    problems
  );
  const trustProxy = parseTrustProxy(
    read(env, "TRUST_PROXY"),
    isProduction,
    problems
  );
  const windowMs = parseInteger(
    read(env, "RATE_LIMIT_WINDOW_MS"),
    { key: "RATE_LIMIT_WINDOW_MS", fallback: 15 * 60 * 1000, min: 1000 },
    problems
  );
  const limit = parseInteger(
    read(env, "RATE_LIMIT_MAX"),
    { key: "RATE_LIMIT_MAX", fallback: 300, min: 1 },
    problems
  );
  const jwtSecret = parseJwtSecret(read(env, "JWT_SECRET"), problems);
  const jwtExpiresIn = parseJwtExpiresIn(read(env, "JWT_EXPIRES_IN"), problems);
  const loginWindowMs = parseInteger(
    read(env, "LOGIN_RATE_LIMIT_WINDOW_MS"),
    { key: "LOGIN_RATE_LIMIT_WINDOW_MS", fallback: 15 * 60 * 1000, min: 1000 },
    problems
  );
  const loginLimit = parseInteger(
    read(env, "LOGIN_RATE_LIMIT_MAX"),
    { key: "LOGIN_RATE_LIMIT_MAX", fallback: 10, min: 1 },
    problems
  );
  const lookupWindowMs = parseInteger(
    read(env, "PUBLIC_LOOKUP_RATE_LIMIT_WINDOW_MS"),
    {
      key: "PUBLIC_LOOKUP_RATE_LIMIT_WINDOW_MS",
      fallback: 15 * 60 * 1000,
      min: 1000,
    },
    problems
  );
  const lookupLimit = parseInteger(
    read(env, "PUBLIC_LOOKUP_RATE_LIMIT_MAX"),
    { key: "PUBLIC_LOOKUP_RATE_LIMIT_MAX", fallback: 30, min: 1 },
    problems
  );

  if (problems.length > 0) throw new ConfigError(problems);

  const config = {
    env: nodeEnv,
    isProduction,
    port,
    host,
    frontendOrigins,
    trustProxy,
    rateLimit: { windowMs, limit },
    // Intentos de inicio de sesión FALLIDOS por IP y ventana (los correctos no cuentan).
    loginRateLimit: { windowMs: loginWindowMs, limit: loginLimit },
    // Consultas públicas de mensualidad por IP y ventana: cuentan TODAS (encontradas o no).
    publicLookupRateLimit: { windowMs: lookupWindowMs, limit: lookupLimit },
    jwt: { expiresIn: jwtExpiresIn.text, expiresInSeconds: jwtExpiresIn.seconds },
    jsonBodyLimit: "10kb",
  };

  // La URI lleva la contraseña de la base de datos y el secreto firma las
  // sesiones: se definen NO enumerables para que JSON.stringify(config) o
  // console.log(config) nunca los impriman.
  Object.defineProperty(config, "mongodbUri", {
    value: mongodbUri,
    enumerable: false,
  });
  Object.defineProperty(config, "jwtSecret", {
    value: jwtSecret,
    enumerable: false,
  });

  return Object.freeze(config);
}
