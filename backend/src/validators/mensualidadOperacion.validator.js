import { esModalidadValida } from "../config/tarifas.js";
import { esFechaCalendario } from "../utils/dateUtils.js";
import { MENSAJES_MEMBRESIA as M } from "./membership.validator.js";
import { esObjectIdValido, validarEntrada } from "./common.js";

/**
 * Lo que el administrador envía para registrar, renovar o previsualizar una
 * mensualidad. SOLO tres datos:
 *
 *   clienteId    a quién
 *   modalidad    mensual | semestral | anual
 *   fechaInicio  opcional: cuándo empieza (si falta, la fija la regla de renovación)
 *   tipo         solo en la vista previa: "registro" (por defecto) | "renovacion"
 *
 * NADA MÁS. En particular NO se aceptan:
 *   valor / valorRenovacion   los pone la tarifa de la modalidad (config/tarifas.js)
 *   fechaVencimiento          se calcula con los meses calendario de la modalidad
 *   duracionMeses, secuencia  los pone el sistema
 *   estado, diasRestantes     se calculan
 *
 * Si llegan, la respuesta es un 422 que nombra el campo. Así un formulario
 * manipulado no puede cobrar un precio inventado ni crear una mensualidad
 * gratuita o de una duración distinta: el backend es la autoridad.
 */
const MOTIVO_LO_CALCULA_EL_SISTEMA =
  "Este dato lo calcula el sistema a partir de la modalidad; no se puede enviar.";

const MOTIVOS = {
  valor: M.valorLoDefineLaTarifa,
  valorRenovacion: M.valorLoDefineLaTarifa,
  fechaVencimiento: MOTIVO_LO_CALCULA_EL_SISTEMA,
  duracionMeses: MOTIVO_LO_CALCULA_EL_SISTEMA,
  secuencia: MOTIVO_LO_CALCULA_EL_SISTEMA,
  estado: MOTIVO_LO_CALCULA_EL_SISTEMA,
  diasRestantes: MOTIVO_LO_CALCULA_EL_SISTEMA,
};

const CAMPOS = {
  clienteId: {
    tipo: "texto",
    valido: esObjectIdValido,
    mensajeRequerido: M.clienteObligatorio,
    mensajeTipo: M.clienteTipo,
    mensajeInvalido: M.clienteInvalido,
  },
  modalidad: {
    tipo: "texto",
    valido: esModalidadValida,
    mensajeRequerido: M.modalidadObligatoria,
    mensajeTipo: M.modalidadTipo,
    mensajeInvalido: M.modalidadInvalida,
  },
  fechaInicio: {
    tipo: "texto",
    valido: esFechaCalendario,
    mensajeTipo: M.fechaTipo,
    mensajeInvalido: M.fechaInvalida,
  },
};

const TIPOS_DE_OPERACION = ["registro", "renovacion"];

const CAMPO_TIPO = {
  tipo: "texto",
  valido: (valor) => TIPOS_DE_OPERACION.includes(valor),
  mensajeTipo: "El tipo de operación debe ser texto.",
  mensajeInvalido: "El tipo de operación debe ser «registro» o «renovacion».",
};

/** Registrar o renovar. @returns {{ clienteId, modalidad, fechaInicio? }} */
export function validarOperacionDeMensualidad(input) {
  return validarEntrada(input, {
    campos: CAMPOS,
    requeridos: ["clienteId", "modalidad"],
    motivos: MOTIVOS,
  });
}

/** Vista previa. @returns {{ clienteId, modalidad, fechaInicio?, tipo }} */
export function validarVistaPreviaDeMensualidad(input) {
  const datos = validarEntrada(input, {
    campos: { ...CAMPOS, tipo: CAMPO_TIPO },
    requeridos: ["clienteId", "modalidad"],
    motivos: MOTIVOS,
  });
  return { ...datos, tipo: datos.tipo ?? "registro" };
}
