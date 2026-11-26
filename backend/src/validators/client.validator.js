import {
  MENSAJE_EMAIL_INVALIDO,
  MENSAJE_NOMBRE_INVALIDO,
  esEmailValido,
  esNombrePersonaValido,
  normalizarEmail,
  normalizarNombrePersona,
  validarEntrada,
} from "./common.js";

export const MENSAJES_CLIENTE = Object.freeze({
  nombreObligatorio: "El nombre es obligatorio.",
  nombreTipo: "El nombre debe ser texto.",
  nombreInvalido: MENSAJE_NOMBRE_INVALIDO,
  documentoObligatorio: "El documento es obligatorio.",
  documentoTipo:
    "El documento debe enviarse como texto, no como número (se perderían los ceros iniciales).",
  documentoInvalido:
    "El documento debe tener entre 5 y 20 caracteres y contener solo letras y números.",
  telefonoTipo: "El teléfono debe ser texto.",
  telefonoInvalido: "El teléfono debe tener entre 7 y 15 dígitos.",
  emailTipo: "El correo electrónico debe ser texto.",
  emailInvalido: MENSAJE_EMAIL_INVALIDO,
  activoTipo: "«activo» debe ser verdadero o falso.",
  estadoObligatorio: "Indica si el cliente queda activo (true) o inactivo (false).",
  estadoAparte:
    "El estado no se cambia aquí: usa la operación de activar o desactivar al cliente.",
  codigoObligatorio: "El código de cliente es obligatorio.",
  codigoInvalido: "El código de cliente no tiene un formato válido.",
  codigoNoEditable:
    "El código de cliente lo genera el sistema; no se puede enviar ni modificar.",
});

/**
 * Documento de identidad (cédula, extranjería, pasaporte…): SIEMPRE texto.
 * Como número perdería los ceros iniciales y la precisión. Se guardan
 * mayúsculas sin espacios, puntos ni guiones, para que "1.012.345.678" y
 * "1012345678" sean el mismo documento y la restricción de unicidad funcione.
 */
export function normalizarDocumento(valor) {
  if (typeof valor !== "string") return valor;
  return valor
    .normalize("NFKC")
    .trim()
    .toUpperCase()
    .replace(/[\s.-]/g, "");
}

export function esDocumentoValido(valor) {
  return typeof valor === "string" && /^[A-Z0-9]{5,20}$/.test(valor);
}

/**
 * Teléfono: solo dígitos. Se quitan espacios, guiones, puntos, paréntesis y el
 * «+» inicial. No se añade ningún indicativo de país por su cuenta.
 */
export function normalizarTelefono(valor) {
  if (typeof valor !== "string") return valor;
  return valor
    .normalize("NFKC")
    .trim()
    .replace(/^\+/, "")
    .replace(/[\s().-]/g, "");
}

export function esTelefonoValido(valor) {
  return typeof valor === "string" && /^\d{7,15}$/.test(valor);
}

/** Los 4 dígitos con los que se comprueba la identidad en la consulta pública. */
export function sonCuatroDigitos(valor) {
  return typeof valor === "string" && /^\d{4}$/.test(valor);
}

/**
 * ¿Esos 4 dígitos son el final del teléfono registrado? Solo cuenta un teléfono
 * que cumpla la misma regla con la que se guarda (7 a 15 dígitos, tras la misma
 * normalización): sin teléfono, o con uno que no la cumpla, NADA coincide.
 */
export function coincidenUltimosDigitos(telefonoGuardado, digitos) {
  const telefono = normalizarTelefono(telefonoGuardado);
  return (
    esTelefonoValido(telefono) &&
    sonCuatroDigitos(digitos) &&
    telefono.endsWith(digitos)
  );
}

const M = MENSAJES_CLIENTE;

const CAMPOS = {
  nombre: {
    tipo: "texto",
    normalizar: normalizarNombrePersona,
    valido: esNombrePersonaValido,
    mensajeRequerido: M.nombreObligatorio,
    mensajeTipo: M.nombreTipo,
    mensajeInvalido: M.nombreInvalido,
  },
  documento: {
    tipo: "texto",
    normalizar: normalizarDocumento,
    valido: esDocumentoValido,
    mensajeRequerido: M.documentoObligatorio,
    mensajeTipo: M.documentoTipo,
    mensajeInvalido: M.documentoInvalido,
  },
  telefono: {
    tipo: "texto",
    anulable: true,
    normalizar: normalizarTelefono,
    valido: esTelefonoValido,
    mensajeTipo: M.telefonoTipo,
    mensajeInvalido: M.telefonoInvalido,
  },
  email: {
    tipo: "texto",
    anulable: true,
    normalizar: normalizarEmail,
    valido: esEmailValido,
    mensajeTipo: M.emailTipo,
    mensajeInvalido: M.emailInvalido,
  },
  activo: {
    tipo: "booleano",
    mensajeTipo: M.activoTipo,
  },
};

/**
 * Valida los datos de un cliente que llegan de la red.
 *
 *   validarCliente(cuerpo)                      // alta: nombre y documento obligatorios
 *   validarCliente(cuerpo, { parcial: true })   // modificación: al menos un campo
 *
 * `codigoCliente` se rechaza siempre: lo genera el sistema. Si un cliente
 * pudiera elegirlo, podría fijar uno predecible. Para borrar el teléfono o el
 * correo se envía null o texto vacío (sale como null).
 */
export function validarCliente(input, { parcial = false, conEstado = true } = {}) {
  const sinEstado = Object.fromEntries(
    Object.entries(CAMPOS).filter(([nombre]) => nombre !== "activo")
  );
  return validarEntrada(input, {
    campos: conEstado ? CAMPOS : sinEstado,
    requeridos: parcial ? [] : ["nombre", "documento"],
    minimoUno: parcial,
    motivos: { codigoCliente: M.codigoNoEditable, activo: M.estadoAparte },
  });
}

/**
 * Activar o desactivar: `{ "activo": true | false }` y nada más. Va en su propia
 * operación (PATCH /api/admin/clientes/:id/estado), no mezclada con la edición de
 * datos, para que una baja sea siempre un gesto deliberado.
 */
export function validarEstadoDeCliente(input) {
  return validarEntrada(input, {
    campos: {
      activo: {
        tipo: "booleano",
        mensajeRequerido: M.estadoObligatorio,
        mensajeTipo: M.activoTipo,
      },
    },
    requeridos: ["activo"],
  });
}
