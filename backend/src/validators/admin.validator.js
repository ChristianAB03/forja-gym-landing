import {
  MENSAJE_EMAIL_INVALIDO,
  MENSAJE_NOMBRE_INVALIDO,
  esEmailValido,
  esNombrePersonaValido,
  normalizarEmail,
  normalizarNombrePersona,
  validarEntrada,
} from "./common.js";

/**
 * Roles administrativos. Hoy hay uno. Si algún día hace falta distinguir
 * (p. ej. recepción vs. administración), se amplía aquí: el esquema, el
 * validador, `requireRole` y las pruebas lo leen de esta lista. Los roles los
 * define SOLO el backend: nunca se toman de lo que envíe el cliente.
 */
export const ROLES_ADMIN = Object.freeze(["admin"]);

export const MENSAJES_ADMIN = Object.freeze({
  nombreObligatorio: "El nombre es obligatorio.",
  nombreTipo: "El nombre debe ser texto.",
  nombreInvalido: MENSAJE_NOMBRE_INVALIDO,
  emailObligatorio: "El correo electrónico es obligatorio.",
  emailTipo: "El correo electrónico debe ser texto.",
  emailInvalido: MENSAJE_EMAIL_INVALIDO,
  rolTipo: "El rol debe ser texto.",
  rolInvalido: `El rol no es válido. Valores permitidos: ${ROLES_ADMIN.join(", ")}.`,
  activoTipo: "«activo» debe ser verdadero o falso.",
  passwordHashObligatorio: "La contraseña cifrada es obligatoria.",
  passwordHashInvalido:
    "La contraseña no está cifrada: se esperaba un hash bcrypt, nunca la contraseña en texto plano.",
  passwordNoPermitida:
    "La contraseña no se envía aquí: se cifra con bcrypt antes de guardarla (etapa 4).",
});

/*
 * Un hash bcrypt tiene siempre esta forma: $2a$ / $2b$ / $2y$, dos dígitos de
 * coste (04-31) y 53 caracteres (22 de sal + 31 de hash), 60 en total.
 *
 * Comprobarlo en el esquema es una red de seguridad: si por error alguien
 * asigna la contraseña tal cual a `passwordHash`, el guardado falla en lugar
 * de dejar una contraseña en texto plano en la base de datos.
 */
export function esHashBcryptValido(valor) {
  return (
    typeof valor === "string" &&
    /^\$2[aby]\$(?:0[4-9]|[12]\d|3[01])\$[./A-Za-z0-9]{53}$/.test(valor)
  );
}

const M = MENSAJES_ADMIN;

const CAMPOS = {
  nombre: {
    tipo: "texto",
    normalizar: normalizarNombrePersona,
    valido: esNombrePersonaValido,
    mensajeRequerido: M.nombreObligatorio,
    mensajeTipo: M.nombreTipo,
    mensajeInvalido: M.nombreInvalido,
  },
  email: {
    tipo: "texto",
    normalizar: normalizarEmail,
    valido: esEmailValido,
    mensajeRequerido: M.emailObligatorio,
    mensajeTipo: M.emailTipo,
    mensajeInvalido: M.emailInvalido,
  },
  rol: {
    tipo: "texto",
    valido: (valor) => ROLES_ADMIN.includes(valor),
    mensajeTipo: M.rolTipo,
    mensajeInvalido: M.rolInvalido,
  },
  activo: {
    tipo: "booleano",
    mensajeTipo: M.activoTipo,
  },
};

/**
 * Valida el PERFIL de un administrador (nombre, correo, rol, estado). La
 * contraseña no pasa por aquí: `services/admin.service.js` la valida (política
 * de `auth.validator.js`), la cifra con bcrypt y solo entonces se guarda el
 * hash. Se rechaza `password` y `passwordHash` para que nadie intente colarlos
 * por esta vía.
 */
export function validarAdmin(input, { parcial = false } = {}) {
  return validarEntrada(input, {
    campos: CAMPOS,
    requeridos: parcial ? [] : ["nombre", "email"],
    minimoUno: parcial,
    motivos: {
      password: M.passwordNoPermitida,
      passwordHash: M.passwordNoPermitida,
    },
  });
}
