import { esModalidadValida, obtenerTarifa } from "../config/tarifas.js";
import {
  calcularDiasRestantes,
  obtenerEstadoMembresia,
} from "../utils/membershipStatus.js";
import { esMontoValido } from "../validators/membership.validator.js";

/**
 * Lo que la página PÚBLICA recibe al consultar una mensualidad. Se construye
 * CAMPO A CAMPO (lista blanca): si un modelo gana un campo, no sale por aquí hasta
 * que se añada a propósito. Es un presentador APARTE del del panel para que nada
 * pensado para el administrador (documento, teléfono, correo, ids, historial…)
 * pueda colarse en una respuesta anónima.
 *
 *   {
 *     cliente:     { nombre }                       «Juan P.», nunca el nombre completo
 *     mensualidad: { estado, fechaVencimiento, diasRestantes,
 *                    modalidad, modalidadNombre, valorRenovacion }
 *   }
 *
 * El estado y los días restantes se CALCULAN aquí con las funciones de la etapa 3
 * y el día de hoy en Bogotá: el frontend solo los muestra.
 */

/* ------------------------------ nombre ------------------------------ */

// Palabras que unen partes de un apellido («de la Cruz», «del Valle»): el
// apellido empieza en la palabra siguiente.
const PARTICULAS = new Set([
  "de",
  "del",
  "la",
  "las",
  "los",
  "y",
  "san",
  "santa",
  "da",
  "das",
  "do",
  "dos",
  "di",
  "du",
  "van",
  "von",
  "der",
  "den",
]);

const sinTildes = (texto) => texto.normalize("NFD").replace(/\p{M}/gu, "");

/** Una palabra en formato «Nombre» si venía TODA en mayúsculas o TODA en minúsculas; si no, tal cual. */
function capitalizar(palabra) {
  const letras = palabra.replace(/[^\p{L}]/gu, "");
  const mixta =
    letras !== letras.toLocaleUpperCase("es") &&
    letras !== letras.toLocaleLowerCase("es");
  if (mixta) return palabra;
  return palabra
    .toLocaleLowerCase("es")
    .replace(
      /(^|[-'’])(\p{L})/gu,
      (_, separador, letra) => separador + letra.toLocaleUpperCase("es")
    );
}

/**
 * «Juan Carlos Pérez Gómez» -> «Juan P.»: el primer nombre y la inicial del primer
 * apellido. Es lo único del nombre que sale en la consulta pública.
 *
 * LIMITACIÓN CONOCIDA: el sistema guarda UN solo campo «nombre»; no distingue
 * nombres de apellidos. Se sigue la convención más habitual:
 *   - 1 palabra: solo esa palabra.
 *   - 2 o 3 palabras: nombre + apellido(s); el primer apellido es la 2.ª palabra.
 *   - 4 o más: dos nombres + apellidos; el primer apellido es la 3.ª palabra.
 *   - las partículas («de», «del», «la»…) no cuentan: el apellido empieza después.
 * Con tres palabras la convención puede equivocarse («Ana María Pérez» -> «Ana M.»):
 * es solo una inicial del propio nombre del cliente, no un dato de nadie más.
 */
export function abreviarNombre(nombreCompleto) {
  const palabras = String(nombreCompleto ?? "")
    .split(/\s+/)
    .filter((palabra) => /\p{L}/u.test(palabra));
  if (palabras.length === 0) return "";

  const primerNombre = capitalizar(palabras[0]);
  if (palabras.length === 1) return primerNombre;

  let i = palabras.length >= 4 ? 2 : 1;
  while (
    i < palabras.length - 1 &&
    PARTICULAS.has(sinTildes(palabras[i]).toLocaleLowerCase("es"))
  ) {
    i++;
  }
  const inicial = Array.from(palabras[i].replace(/^[^\p{L}]+/u, ""))[0];
  return inicial
    ? `${primerNombre} ${inicial.toLocaleUpperCase("es")}.`
    : primerNombre;
}

/* ------------------------------ valor ------------------------------ */

/**
 * Cuánto cuesta renovar. Regla comercial vigente:
 *
 *   - Mensualidad con modalidad: la TARIFA ACTUAL de esa modalidad (semestral:
 *     $350.000), no el importe que quedó guardado en aquel registro. Así, si una
 *     tarifa cambia, quien consulta ve el precio con el que va a renovar.
 *   - Mensualidad anterior a las modalidades (sin modalidad): el valor de
 *     renovación guardado, si es un importe válido. Si no lo hay, null: no se
 *     inventa ningún precio.
 *
 * Los registros históricos NO se modifican: esto solo decide qué se muestra.
 */
export function valorDeRenovacion(mensualidad) {
  if (esModalidadValida(mensualidad.modalidad)) {
    return obtenerTarifa(mensualidad.modalidad).valor;
  }
  return esMontoValido(mensualidad.valorRenovacion)
    ? mensualidad.valorRenovacion
    : null;
}

/* ---------------------------- respuesta ----------------------------- */

/**
 * @param {{ cliente: { nombre: string }, mensualidad: object, ahora: Date }} datos
 *   `mensualidad` es la ÚLTIMA del cliente (la que termina más tarde).
 */
export function presentarConsultaPublica({ cliente, mensualidad, ahora }) {
  const modalidad = esModalidadValida(mensualidad.modalidad)
    ? mensualidad.modalidad
    : null;

  return {
    cliente: { nombre: abreviarNombre(cliente.nombre) },
    mensualidad: {
      estado: obtenerEstadoMembresia(mensualidad, ahora),
      fechaVencimiento: mensualidad.fechaVencimiento,
      diasRestantes: calcularDiasRestantes(mensualidad, ahora),
      modalidad,
      modalidadNombre: modalidad === null ? null : obtenerTarifa(modalidad).nombre,
      valorRenovacion: valorDeRenovacion(mensualidad),
    },
  };
}
