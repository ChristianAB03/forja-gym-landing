import {
  MENSAJE_EMAIL_INVALIDO,
  crearErrorDeValidacion,
  esEmailValido,
  normalizarEmail,
  validarEntrada,
} from "./common.js";

/*
 * Contraseñas: formato del inicio de sesión y POLÍTICA de las nuevas.
 *
 * bcrypt solo procesa los primeros 72 BYTES. Más allá se ignora en silencio:
 * una contraseña de 80 caracteres autentica contra el hash de sus primeros 72.
 * Por eso se rechaza todo lo que pase de 72 bytes (en el inicio de sesión y al
 * crear), en lugar de truncarlo y dejar que dos textos distintos valgan igual.
 * Un carácter con tilde o la «ñ» ocupan 2 bytes.
 */
export const PASSWORD_MIN_CARACTERES = 12;
export const PASSWORD_MAX_BYTES = 72;

export const MENSAJES_AUTH = Object.freeze({
  emailObligatorio: "Ingresa tu correo electrónico.",
  emailTipo: "El correo electrónico debe ser texto.",
  emailInvalido: MENSAJE_EMAIL_INVALIDO,
  passwordObligatoria: "Ingresa tu contraseña.",
  passwordTipo: "La contraseña debe ser texto.",
  passwordInvalida: "La contraseña no es válida.",
});

/**
 * NFKC: el mismo texto escrito de dos formas (una «é» compuesta o una «e» más un
 * acento suelto, según el teclado o el sistema) da los mismos bytes. Se aplica
 * al crear y al comprobar, siempre.
 */
export function normalizarPassword(valor) {
  return typeof valor === "string" ? valor.normalize("NFKC") : valor;
}

export const bytesDe = (texto) => Buffer.byteLength(texto, "utf8");
const tieneControles = (texto) => /\p{Cc}/u.test(texto);

/** Para el INICIO DE SESIÓN: solo lo imprescindible. La política completa se exige al crearla. */
export function esPasswordDeLoginValida(valor) {
  return (
    typeof valor === "string" &&
    valor.length > 0 &&
    bytesDe(valor) <= PASSWORD_MAX_BYTES &&
    !tieneControles(valor)
  );
}

const CAMPOS_LOGIN = {
  email: {
    tipo: "texto",
    normalizar: normalizarEmail,
    valido: esEmailValido,
    mensajeRequerido: MENSAJES_AUTH.emailObligatorio,
    mensajeTipo: MENSAJES_AUTH.emailTipo,
    mensajeInvalido: MENSAJES_AUTH.emailInvalido,
  },
  password: {
    tipo: "texto",
    normalizar: normalizarPassword,
    valido: esPasswordDeLoginValida,
    mensajeRequerido: MENSAJES_AUTH.passwordObligatoria,
    mensajeTipo: MENSAJES_AUTH.passwordTipo,
    mensajeInvalido: MENSAJES_AUTH.passwordInvalida,
  },
};

/**
 * Valida el cuerpo del inicio de sesión: SOLO `email` y `password`. Cualquier
 * otro campo (`rol`, `passwordHash`, `contraseña`…) se rechaza por su nombre, y
 * los valores que no son texto (p. ej. `{ "$ne": null }`) no llegan a la
 * consulta: este es el primer filtro frente a la inyección NoSQL.
 */
export function validarLogin(input) {
  return validarEntrada(input, {
    campos: CAMPOS_LOGIN,
    requeridos: ["email", "password"],
  });
}

/* ---------------------------------------------------------------------- */
/* Política de contraseñas NUEVAS                                          */
/* ---------------------------------------------------------------------- */

/* Bloqueo mínimo de contraseñas muy conocidas de 12 o más caracteres,
   comparadas sin mayúsculas ni separadores. No sustituye a una comprobación
   contra filtraciones reales (no se usa ningún servicio externo). */
const COMUNES = new Set([
  "password1234",
  "password12345",
  "contrasena123",
  "contrasena1234",
  "contraseña123",
  "contraseña1234",
  "123456789012",
  "1234567890123",
  "qwertyuiop12",
  "administrador",
  "adminadmin12",
  "adminadmin123",
  "forjagym1234",
  "forjagymadmin",
  "iloveyou1234",
  "letmein12345",
  "welcome12345",
  "changeme1234",
  "passw0rd1234",
]);

const FILAS_DE_TECLADO = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890"];
const VENTANA_TECLADO = 8;

function esSecuencia(caracteres) {
  const codigos = caracteres.map((c) => c.codePointAt(0));
  const paso = codigos[1] - codigos[0];
  return (
    Math.abs(paso) === 1 &&
    codigos.every((c, i) => i === 0 || c - codigos[i - 1] === paso)
  );
}

function contieneFilaDeTeclado(minusculas) {
  for (const fila of FILAS_DE_TECLADO) {
    for (const candidata of [fila, [...fila].reverse().join("")]) {
      for (let i = 0; i + VENTANA_TECLADO <= candidata.length; i++) {
        if (minusculas.includes(candidata.slice(i, i + VENTANA_TECLADO)))
          return true;
      }
    }
  }
  return false;
}

/**
 * Evalúa una contraseña NUEVA y devuelve la lista de problemas (vacía si es
 * aceptable). Criterio (basado en NIST SP 800-63B: longitud antes que reglas de
 * composición, y rechazo de lo evidentemente débil):
 *
 *   - de 12 caracteres a 72 bytes, sin caracteres de control;
 *   - no un solo carácter repetido, ni una secuencia (abcdef…, 123456…), ni un
 *     patrón repetido (abcabcabc…), ni una fila del teclado (qwertyuio…);
 *   - no una de las contraseñas más conocidas;
 *   - no contener el correo ni el nombre del administrador.
 */
export function evaluarPasswordNueva(password, { email = "", nombre = "" } = {}) {
  if (typeof password !== "string") return ["La contraseña debe ser texto."];

  const texto = normalizarPassword(password);
  const caracteres = [...texto];
  const problemas = [];

  if (tieneControles(texto)) {
    problemas.push(
      "No puede contener caracteres de control (tabulaciones, saltos de línea…)."
    );
  }
  if (bytesDe(texto) > PASSWORD_MAX_BYTES) {
    problemas.push(
      `No puede superar ${PASSWORD_MAX_BYTES} bytes: bcrypt ignora el resto (la «ñ» y las vocales con tilde ocupan 2).`
    );
  }
  if (caracteres.length < PASSWORD_MIN_CARACTERES) {
    problemas.push(`Debe tener al menos ${PASSWORD_MIN_CARACTERES} caracteres.`);
  }
  if (problemas.length > 0) return problemas;

  const minusculas = texto.toLowerCase();
  const alfanumerica = minusculas.replace(/[^\p{L}\p{N}]/gu, "");

  if (new Set(caracteres).size === 1) {
    problemas.push("No puede ser un mismo carácter repetido.");
  } else if (esSecuencia(caracteres)) {
    problemas.push("No puede ser una secuencia (abcdef…, 123456…).");
  } else if (/^(.{1,4})\1+$/u.test(texto)) {
    problemas.push("No puede ser un patrón repetido (abcabcabc…).");
  } else if (contieneFilaDeTeclado(minusculas)) {
    problemas.push(
      "No puede contener una fila del teclado (qwertyuiop…, asdfghjk…)."
    );
  } else if (COMUNES.has(alfanumerica)) {
    problemas.push("Es una de las contraseñas más conocidas. Elige otra.");
  }

  const local = String(email).split("@")[0].toLowerCase();
  if (local.length >= 4 && minusculas.includes(local)) {
    problemas.push("No puede contener tu correo electrónico.");
  }
  const palabrasDelNombre = String(nombre)
    .toLowerCase()
    .split(/\s+/)
    .filter((palabra) => palabra.length >= 4);
  if (palabrasDelNombre.some((palabra) => minusculas.includes(palabra))) {
    problemas.push("No puede contener tu nombre.");
  }

  return problemas;
}

/** Como evaluarPasswordNueva, pero lanza un 422 con un detalle por cada problema. */
export function validarPasswordNueva(password, contexto) {
  const problemas = evaluarPasswordNueva(password, contexto);
  if (problemas.length > 0) {
    throw crearErrorDeValidacion(
      problemas.map((mensaje) => ({ campo: "password", mensaje }))
    );
  }
}
