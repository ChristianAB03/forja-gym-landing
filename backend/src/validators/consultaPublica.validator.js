import {
  esDocumentoValido,
  normalizarDocumento,
  sonCuatroDigitos,
} from "./client.validator.js";
import { crearErrorDeValidacion, esObjetoPlano, validarEntrada } from "./common.js";

/**
 * Lo que envía quien consulta su mensualidad desde la página pública. Es una
 * entrada ANÓNIMA con datos personales, así que se valida de forma estricta:
 *
 *   { "cedula": "1012345678", "ultimosDigitosTelefono": "4567" }
 *
 * - SOLO esos campos. Cualquier otro (un id de MongoDB, un código de cliente, un
 *   operador como `$ne`…) se rechaza con 422 y sin repetir su nombre en la
 *   respuesta: lo que manda una persona anónima no debe volver a salir.
 * - Todo debe ser TEXTO: un número perdería los ceros iniciales, y nunca un
 *   objeto o un arreglo con operadores.
 * - `cedula` es la cédula o el número de documento. Admite letras, números,
 *   espacios, puntos y guiones y tiene un largo máximo; fuera de eso se rechaza
 *   ANTES de normalizar, así que `10*12345` no se «arregla» en silencio. Se
 *   normaliza con la MISMA función con la que se guarda (`normalizarDocumento`) y
 *   debe cumplir el formato guardado (5 a 20 letras o números; las letras, porque
 *   hay pasaportes).
 * - `ultimosDigitosTelefono`: exactamente 4 dígitos.
 *
 * Los mensajes solo hablan del formato: no dicen nada de la base de datos, y lo
 * recibido no aparece en ninguno.
 */
export const MENSAJES_CONSULTA_PUBLICA = Object.freeze({
  cedulaObligatoria: "Escribe tu cédula o número de documento.",
  cedulaTipo: "El número de documento debe enviarse como texto.",
  cedulaInvalida:
    "El número de documento no tiene un formato válido. Revísalo e inténtalo de nuevo.",
  digitosObligatorios: "Escribe los últimos 4 dígitos de tu teléfono.",
  digitosTipo: "Los últimos dígitos del teléfono deben enviarse como texto.",
  digitosInvalidos: "Escribe exactamente 4 dígitos.",
  camposNoPermitidos:
    "La consulta solo admite el documento y los últimos 4 dígitos del teléfono.",
});

const M = MENSAJES_CONSULTA_PUBLICA;

// «1.012.345.678» ocupa 13 caracteres; el margen cubre espacios de más sin dejar
// pasar textos enormes. Se mide el texto TAL CUAL llega.
const LONGITUD_MAXIMA = 32;
const CARACTERES_ADMITIDOS = /^[A-Za-z0-9 .-]+$/;

/** El documento como se guarda, o "" (que nunca es válido) si el texto no es admisible. */
function normalizarCedula(valor) {
  if (valor.length > LONGITUD_MAXIMA) return "";
  const texto = valor.trim();
  if (texto.length === 0 || !CARACTERES_ADMITIDOS.test(texto)) return "";
  return normalizarDocumento(texto);
}

const CAMPOS = {
  cedula: {
    tipo: "texto",
    normalizar: normalizarCedula,
    valido: esDocumentoValido,
    mensajeRequerido: M.cedulaObligatoria,
    mensajeTipo: M.cedulaTipo,
    mensajeInvalido: M.cedulaInvalida,
  },
  ultimosDigitosTelefono: {
    tipo: "texto",
    normalizar: (valor) => valor.normalize("NFKC").trim(),
    valido: sonCuatroDigitos,
    mensajeRequerido: M.digitosObligatorios,
    mensajeTipo: M.digitosTipo,
    mensajeInvalido: M.digitosInvalidos,
  },
};

/**
 * @returns {{ cedula: string, ultimosDigitosTelefono: string }}
 *          la cédula normalizada (como se guarda) y los 4 dígitos.
 */
export function validarConsultaPublica(input) {
  if (
    esObjetoPlano(input) &&
    Object.keys(input).some((clave) => !Object.hasOwn(CAMPOS, clave))
  ) {
    throw crearErrorDeValidacion([
      { campo: "cuerpo", mensaje: M.camposNoPermitidos },
    ]);
  }
  return validarEntrada(input, {
    campos: CAMPOS,
    requeridos: ["cedula", "ultimosDigitosTelefono"],
  });
}
