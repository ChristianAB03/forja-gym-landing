import mongoose from "../config/mongoose.js";
import {
  MODALIDADES,
  duracionDeModalidad,
  esModalidadValida,
} from "../config/tarifas.js";
import { calcularVencimiento, esFechaCalendario } from "../utils/dateUtils.js";
import {
  MENSAJES_MEMBRESIA as M,
  esMontoValido,
} from "../validators/membership.validator.js";
import { Client } from "./Client.js";

/**
 * Mensualidad. Colección: `mensualidades`.
 *
 * Cada renovación es un REGISTRO NUEVO: el anterior no se toca. El historial
 * de un cliente es el conjunto de sus mensualidades, ordenadas por fechaInicio.
 *
 * Fechas: días del calendario como texto "AAAA-MM-DD" (ver utils/dateUtils.js).
 * Dinero: pesos enteros, de 1 en adelante (no hay mensualidades gratuitas).
 *
 * NO se guardan datos que se puedan derivar:
 *   - el estado (vigente / por vencer / vencida) se calcula con la fecha de
 *     vencimiento y el día de hoy en Bogotá; guardado, caducaría a medianoche;
 *   - cuál es la mensualidad actual o la última: se deduce de las fechas.
 *
 * CAMPOS DE LA ETAPA 5 (modalidad, duración, secuencia):
 *
 *   modalidad       mensual | semestral | anual (config/tarifas.js)
 *   duracionMeses   1 | 6 | 12: los MESES CALENDARIO contratados
 *   secuencia       número de orden de la mensualidad dentro del cliente
 *                   (1, 2, 3…). Es la pieza que impide que dos operaciones
 *                   simultáneas creen períodos superpuestos: ver más abajo.
 *
 * Son OBLIGATORIOS en las mensualidades NUEVAS y opcionales al LEER una
 * anterior: una mensualidad guardada antes de la etapa 5 (sin modalidad) se
 * sigue leyendo y calculando con normalidad. Quien la lea debe tratar la
 * modalidad como «desconocida»; no se le inventa ninguna. Ver
 * docs/modelo-de-datos.md.
 *
 * Una mensualidad NUEVA además debe ser coherente consigo misma: la duración es
 * la de su modalidad y el vencimiento es el que resulta de sumar esos meses
 * calendario a la fecha de inicio. Así ni un error de programación puede
 * guardar un vencimiento que no corresponda al plan.
 *
 * `valor` y `valorRenovacion` van separados a propósito:
 *   - `valor`: lo cobrado por ESTA mensualidad. Es historia: inmutable. Es una
 *     fotografía de la tarifa del momento: cambiar una tarifa no lo toca.
 *   - `valorRenovacion`: el precio de referencia para la SIGUIENTE renovación,
 *     tal como estaba al registrarla.
 *
 * Inmutables (`immutable`): `clienteId`, `valor`, `modalidad`, `duracionMeses` y
 * `secuencia`. Asignarlos en un documento ya guardado hace fallar el `save()`;
 * en `updateOne` se descartan en silencio. Para editar, usa `doc.save()`.
 *
 * Lo que un esquema NO puede garantizar: que dos períodos de un cliente no se
 * solapen. Eso lo comprueba renewal.service.js (validarPeriodo) y, frente a
 * operaciones SIMULTÁNEAS, el índice único (clienteId, secuencia): ver
 * services/mensualidad.service.js y docs/panel-administrativo.md.
 */
async function existeElCliente(id) {
  // En un documento ya guardado solo se vuelve a comprobar si cambia el
  // cliente: Mongoose reejecuta los validadores de los campos obligatorios en
  // cada save(), y no hay motivo para otra consulta por cada edición.
  if (this && this.isNew === false && !this.isModified("clienteId")) return true;
  return (await Client.exists({ _id: id })) !== null;
}

/** Los campos de la etapa 5 son obligatorios solo al CREAR (ver arriba). */
function soloSiEsNueva() {
  return this.isNew === true;
}

const campoFecha = (mensajeObligatorio) => ({
  type: String,
  required: [true, mensajeObligatorio],
  validate: { validator: esFechaCalendario, message: M.fechaInvalida },
});

const campoMonto = (mensajeObligatorio) => ({
  type: Number,
  required: [true, mensajeObligatorio],
  validate: { validator: esMontoValido, message: M.montoInvalido },
});

const membresiaSchema = new mongoose.Schema(
  {
    clienteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: Client.modelName,
      required: [true, M.clienteObligatorio],
      immutable: true,
      validate: { validator: existeElCliente, message: M.clienteInexistente },
    },
    modalidad: {
      type: String,
      required: [soloSiEsNueva, M.modalidadObligatoria],
      enum: { values: MODALIDADES, message: M.modalidadInvalida },
      immutable: true,
    },
    duracionMeses: {
      type: Number,
      required: [soloSiEsNueva, M.duracionObligatoria],
      immutable: true,
      validate: {
        validator: function duracionDeLaModalidad(valor) {
          // Solo se exige en las nuevas; con una modalidad ya inválida, la
          // reporta el campo `modalidad`.
          if (this?.isNew !== true || !esModalidadValida(this.modalidad)) {
            return Number.isInteger(valor) && valor >= 1;
          }
          return valor === duracionDeModalidad(this.modalidad);
        },
        message: M.duracionInvalida,
      },
    },
    secuencia: {
      type: Number,
      required: [soloSiEsNueva, M.secuenciaObligatoria],
      immutable: true,
      validate: {
        validator: (valor) => Number.isSafeInteger(valor) && valor >= 1,
        message: M.secuenciaInvalida,
      },
    },
    fechaInicio: campoFecha(M.fechaInicioObligatoria),
    fechaVencimiento: {
      ...campoFecha(M.fechaVencimientoObligatoria),
      validate: [
        { validator: esFechaCalendario, message: M.fechaInvalida },
        {
          // El vencimiento no puede ser anterior al inicio. El mismo día vale
          // (una mensualidad de un solo día). Si falta o es inválida una de
          // las dos, ya la reporta su propio validador.
          validator: function vencimientoNoAnteriorAlInicio(valor) {
            const inicio = this?.fechaInicio;
            return (
              !esFechaCalendario(inicio) ||
              !esFechaCalendario(valor) ||
              valor >= inicio
            );
          },
          message: M.vencimientoAnterior,
        },
        {
          // En una mensualidad NUEVA, el vencimiento es el que corresponde a
          // la duración contratada (meses calendario, no 30/180/365 días).
          validator: function vencimientoDeLaModalidad(valor) {
            if (this?.isNew !== true) return true;
            const { fechaInicio, duracionMeses } = this;
            if (
              !esFechaCalendario(fechaInicio) ||
              !esFechaCalendario(valor) ||
              !Number.isInteger(duracionMeses) ||
              duracionMeses < 1
            ) {
              return true; // ya lo reporta el campo que falla
            }
            return valor === calcularVencimiento(fechaInicio, duracionMeses);
          },
          message: M.vencimientoNoCoincide,
        },
      ],
    },
    valor: { ...campoMonto(M.valorObligatorio), immutable: true },
    valorRenovacion: campoMonto(M.valorRenovacionObligatorio),
  },
  {
    collection: "mensualidades",
    timestamps: true,
    strict: "throw",
    versionKey: false,
  }
);

/* Historial de un cliente (ordenado por inicio). Único: un cliente no puede
   tener dos mensualidades que empiecen el mismo día, así que un doble clic o un
   reintento no crea un duplicado. */
membresiaSchema.index(
  { clienteId: 1, fechaInicio: 1 },
  { unique: true, name: "cliente_inicio_unico" }
);

/* CONCURRENCIA. Cada mensualidad nueva reclama el número de orden siguiente al
   último que vio el servicio (secuencia = máximo + 1). Si dos operaciones
   parten del MISMO historial reclaman el MISMO número, y MongoDB rechaza la
   segunda con E11000: una de las dos gana, la otra recibe un 409 y no se crea un
   período superpuesto. El índice es PARCIAL porque las mensualidades anteriores
   a la etapa 5 no tienen `secuencia`, y varias sin el campo chocarían entre sí. */
membresiaSchema.index(
  { clienteId: 1, secuencia: 1 },
  {
    unique: true,
    name: "cliente_secuencia_unica",
    partialFilterExpression: { secuencia: { $gte: 1 } },
  }
);

/* La última mensualidad de cada cliente (la que termina más tarde, a igual
   vencimiento la que empieza más tarde): sirve la ordenación de la agregación de
   los listados y del panel sin ordenar en memoria. */
membresiaSchema.index(
  { clienteId: 1, fechaVencimiento: -1, fechaInicio: -1 },
  { name: "cliente_ultima" }
);

/* Listados del panel por estado (vencidas, por vencer, vigentes): rangos sobre
   la fecha de vencimiento en todas las mensualidades. */
membresiaSchema.index({ fechaVencimiento: 1 }, { name: "vencimiento" });

export const Membership = mongoose.model("Membership", membresiaSchema);
