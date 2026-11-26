import { esFechaCalendario } from "../utils/dateUtils.js";
import { esObjectIdValido, validarEntrada } from "./common.js";

/**
 * Dinero: PESOS COLOMBIANOS ENTEROS. El peso no se usa con centavos, y un
 * entero evita los errores de redondeo de los decimales binarios (0,1 + 0,2).
 * El tope (cien millones) no es una regla del negocio: atrapa errores de
 * tipeo como añadir ceros de más.
 *
 * El mínimo es 1 peso: NO existen mensualidades gratuitas, de cortesía ni de
 * valor cero (regla de la etapa 5; la etapa 3 admitía 0).
 */
export const MONTO_MINIMO = 1;
export const MONTO_MAXIMO = 100_000_000;

export function esMontoValido(valor) {
  return (
    Number.isSafeInteger(valor) && valor >= MONTO_MINIMO && valor <= MONTO_MAXIMO
  );
}

const MAXIMO_TEXTO = MONTO_MAXIMO.toLocaleString("es-CO");

export const MENSAJES_MEMBRESIA = Object.freeze({
  clienteObligatorio: "La mensualidad debe pertenecer a un cliente.",
  clienteTipo: "El identificador del cliente debe ser texto.",
  clienteInvalido: "El identificador del cliente no es válido.",
  clienteInexistente: "El cliente indicado no existe.",
  fechaInicioObligatoria: "La fecha de inicio es obligatoria.",
  fechaVencimientoObligatoria: "La fecha de vencimiento es obligatoria.",
  fechaTipo: "La fecha debe enviarse como texto AAAA-MM-DD.",
  fechaInvalida:
    "La fecha debe tener el formato AAAA-MM-DD, ser un día real del calendario y estar entre los años 2000 y 2100.",
  vencimientoAnterior:
    "La fecha de vencimiento no puede ser anterior a la fecha de inicio.",
  valorObligatorio: "El valor de la mensualidad es obligatorio.",
  valorRenovacionObligatorio: "El valor de renovación es obligatorio.",
  montoTipo: "El importe debe ser un número.",
  montoInvalido: `El importe debe ser un número entero de pesos entre ${MONTO_MINIMO} y ${MAXIMO_TEXTO}.`,
  noModificable:
    "Este campo no se puede modificar: es parte del historial. Registra una nueva mensualidad.",
  modalidadObligatoria: "La modalidad es obligatoria.",
  modalidadTipo: "La modalidad debe ser texto.",
  modalidadInvalida: "La modalidad debe ser mensual, semestral o anual.",
  duracionObligatoria: "La duración en meses es obligatoria.",
  duracionInvalida: "La duración en meses no corresponde a la modalidad.",
  secuenciaObligatoria: "El número de orden de la mensualidad es obligatorio.",
  secuenciaInvalida:
    "El número de orden de la mensualidad debe ser un entero mayor o igual a 1.",
  vencimientoNoCoincide:
    "La fecha de vencimiento no corresponde a la modalidad: debe ser el último día de los meses calendario contratados.",
  valorLoDefineLaTarifa:
    "El valor lo define la tarifa de la modalidad; no se puede enviar.",
});

const M = MENSAJES_MEMBRESIA;

const CAMPOS = {
  clienteId: {
    tipo: "texto",
    valido: esObjectIdValido,
    mensajeRequerido: M.clienteObligatorio,
    mensajeTipo: M.clienteTipo,
    mensajeInvalido: M.clienteInvalido,
  },
  fechaInicio: {
    tipo: "texto",
    valido: esFechaCalendario,
    mensajeRequerido: M.fechaInicioObligatoria,
    mensajeTipo: M.fechaTipo,
    mensajeInvalido: M.fechaInvalida,
  },
  fechaVencimiento: {
    tipo: "texto",
    valido: esFechaCalendario,
    mensajeRequerido: M.fechaVencimientoObligatoria,
    mensajeTipo: M.fechaTipo,
    mensajeInvalido: M.fechaInvalida,
  },
  valor: {
    tipo: "numero",
    valido: esMontoValido,
    mensajeRequerido: M.valorObligatorio,
    mensajeTipo: M.montoTipo,
    mensajeInvalido: M.montoInvalido,
  },
  valorRenovacion: {
    tipo: "numero",
    valido: esMontoValido,
    mensajeRequerido: M.valorRenovacionObligatorio,
    mensajeTipo: M.montoTipo,
    mensajeInvalido: M.montoInvalido,
  },
};

function escoger(...nombres) {
  return Object.fromEntries(nombres.map((nombre) => [nombre, CAMPOS[nombre]]));
}

/** Si vienen las dos fechas, el vencimiento no puede ser anterior al inicio. */
function verificarOrdenDeFechas(datos, errores) {
  const { fechaInicio, fechaVencimiento } = datos;
  if (fechaInicio && fechaVencimiento && fechaVencimiento < fechaInicio) {
    errores.push({ campo: "fechaVencimiento", mensaje: M.vencimientoAnterior });
  }
}

/**
 * Tres modos, según quién envía los datos y para qué:
 *
 *   crear       registro completo: clienteId, fechaInicio, fechaVencimiento y
 *               valor obligatorios; valorRenovacion opcional.
 *   renovar     el cliente va aparte (en la URL). Solo fechaVencimiento y valor
 *               son obligatorios: si falta fechaInicio, la calcula la regla de
 *               renovación (renewal.service.js).
 *   actualizar  solo se pueden cambiar fechaInicio, fechaVencimiento y
 *               valorRenovacion. `valor` y `clienteId` son historial: se
 *               rechazan con un mensaje claro. (El panel de la etapa 5 NO
 *               expone este modo: no modifica mensualidades ya registradas.)
 *
 * El panel de la etapa 5 no usa estos modos para recibir datos de la red: el
 * administrador elige una MODALIDAD y el backend fija el valor y el
 * vencimiento (services/mensualidad.service.js). Aquí siguen sirviendo de
 * comprobación final de lo que planifica `planificarRenovacion`.
 *
 * valorRenovacion es opcional aquí: si no viene, se toma el valor de la
 * mensualidad (renewal.service.js). El esquema de Mongoose sí lo exige.
 */
const MODOS = {
  crear: {
    campos: escoger(
      "clienteId",
      "fechaInicio",
      "fechaVencimiento",
      "valor",
      "valorRenovacion"
    ),
    requeridos: ["clienteId", "fechaInicio", "fechaVencimiento", "valor"],
  },
  renovar: {
    campos: escoger("fechaInicio", "fechaVencimiento", "valor", "valorRenovacion"),
    requeridos: ["fechaVencimiento", "valor"],
  },
  actualizar: {
    campos: escoger("fechaInicio", "fechaVencimiento", "valorRenovacion"),
    requeridos: [],
    minimoUno: true,
    motivos: { valor: M.noModificable, clienteId: M.noModificable },
  },
};

export function validarMembresia(input, { modo = "crear" } = {}) {
  const reglas = MODOS[modo];
  if (!reglas) throw new TypeError(`Modo de validación desconocido: ${modo}`);

  return validarEntrada(input, {
    ...reglas,
    verificaciones: [verificarOrdenDeFechas],
  });
}
