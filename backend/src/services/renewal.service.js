import { AppError } from "../utils/AppError.js";
import {
  exigirFechaCalendario,
  hoyEnBogota,
  sumarDias,
} from "../utils/dateUtils.js";
import { obtenerEstadoMembresia } from "../utils/membershipStatus.js";
import {
  MENSAJES_MEMBRESIA,
  validarMembresia,
} from "../validators/membership.validator.js";
import { obtenerUltimaMembresia } from "./membership.service.js";

/*
 * Reglas de RENOVACIÓN y de períodos.
 *
 * Funciones puras (sin base de datos ni Express). Una renovación NO modifica
 * nada: calcula los datos de la mensualidad NUEVA y devuelve un objeto. Quien
 * la guarde (etapa 5) hace `Membership.create(plan.datos)`. La mensualidad
 * anterior no se toca nunca, así que el historial se conserva.
 *
 * Un período va de fechaInicio a fechaVencimiento, ambos días INCLUIDOS. Dos
 * períodos se superponen si comparten al menos un día. Uno que termina el 31 y
 * otro que empieza el 1 NO se superponen: son consecutivos.
 *
 * No hay duración fija: el llamador indica la fecha de vencimiento (7 días, un
 * mes, un año…). Aquí solo se validan los períodos.
 */

export const SITUACIONES_PREVIAS = Object.freeze({
  SIN_MENSUALIDADES: "sin_mensualidades",
  VIGENTE: "vigente",
  POR_VENCER: "por_vencer",
  VENCIDA: "vencida",
});

/** ¿Comparten los dos períodos al menos un día? Ambos extremos incluidos. */
export function periodosSeSuperponen(a, b) {
  return a.fechaInicio <= b.fechaVencimiento && b.fechaInicio <= a.fechaVencimiento;
}

/** La primera mensualidad que se superpone con el período, o null. */
export function buscarSuperposicion(periodo, membresias, { ignorarId } = {}) {
  return (
    membresias.find(
      (membresia) =>
        (ignorarId === undefined || String(membresia._id) !== String(ignorarId)) &&
        periodosSeSuperponen(periodo, membresia)
    ) ?? null
  );
}

/**
 * Comprueba que un período sea coherente y no se superponga con el historial.
 * Sirve para altas, renovaciones y también para EDITAR una mensualidad: en ese
 * caso pasa su _id en `ignorarId` para que no choque consigo misma.
 *
 * Lanza AppError: 422 si el vencimiento es anterior al inicio; 409 si se
 * superpone con otra mensualidad. Devuelve el período si es válido.
 */
export function validarPeriodo(periodo, membresias, { ignorarId } = {}) {
  exigirFechaCalendario(periodo?.fechaInicio, "fechaInicio");
  exigirFechaCalendario(periodo?.fechaVencimiento, "fechaVencimiento");

  if (periodo.fechaVencimiento < periodo.fechaInicio) {
    throw new AppError(422, "Los datos enviados no son válidos.", {
      code: "VALIDATION_ERROR",
      details: [
        {
          campo: "fechaVencimiento",
          mensaje: `${MENSAJES_MEMBRESIA.vencimientoAnterior} (inicio: ${periodo.fechaInicio}).`,
        },
      ],
    });
  }

  const choque = buscarSuperposicion(periodo, membresias, { ignorarId });
  if (choque) {
    throw new AppError(
      409,
      "El período se superpone con otra mensualidad del cliente.",
      {
        code: "MEMBERSHIP_OVERLAP",
        details: [
          {
            campo: "fechaInicio",
            mensaje: `Se superpone con la mensualidad del ${choque.fechaInicio} al ${choque.fechaVencimiento}.`,
          },
        ],
      }
    );
  }

  return periodo;
}

/**
 * Cuándo debería empezar la próxima mensualidad si el llamador no lo indica:
 *
 *   sin mensualidades            -> hoy
 *   la última sigue vigente      -> el día siguiente a su vencimiento
 *   (incluye «por vencer» y «vence hoy»)
 *   la última ya venció          -> hoy (la fecha de renovación)
 *
 * «Última» es la que termina más tarde; así, con una renovación anticipada ya
 * registrada, la nueva empieza después de ella y no se solapa con ninguna.
 * Devuelve también la situación previa del cliente.
 */
export function calcularInicioDeRenovacion(membresias, ahora = new Date()) {
  const hoy = hoyEnBogota(ahora);
  const ultima = obtenerUltimaMembresia(membresias);

  if (!ultima) {
    return {
      fechaInicio: hoy,
      situacionPrevia: SITUACIONES_PREVIAS.SIN_MENSUALIDADES,
    };
  }

  const situacionPrevia = obtenerEstadoMembresia(ultima, ahora);
  const sigueVigente = ultima.fechaVencimiento >= hoy;

  return {
    fechaInicio: sigueVigente ? sumarDias(ultima.fechaVencimiento, 1) : hoy,
    situacionPrevia,
  };
}

/**
 * Un cliente inactivo no puede recibir mensualidades hasta que se reactive.
 * Lanza AppError 409 CLIENT_INACTIVE. Se usa aquí y en el servicio del panel
 * (mensualidad.service.js) para que el mensaje y el código sean uno solo.
 */
export function exigirClienteActivo(cliente) {
  if (cliente?.activo === false) {
    throw new AppError(
      409,
      "El cliente está inactivo. Reactívalo antes de registrar una mensualidad.",
      { code: "CLIENT_INACTIVE" }
    );
  }
}

/**
 * Planifica una renovación (o el primer alta) de un cliente.
 *
 *   planificarRenovacion({
 *     cliente,            // { _id, activo } — activo:false se rechaza
 *     membresias,         // historial actual del cliente (por defecto, vacío)
 *     fechaInicio,        // opcional: si falta, se calcula (ver arriba)
 *     fechaVencimiento,   // obligatoria: la duración la decide quien renueva
 *     valor,              // obligatorio: pesos enteros cobrados
 *     valorRenovacion,    // opcional: por defecto, igual a `valor`
 *     ahora,              // instante actual (se puede fijar en pruebas)
 *   })
 *
 * Devuelve:
 *   {
 *     datos,              // lo que se guarda como mensualidad nueva (incluye clienteId si hay cliente._id)
 *     situacionPrevia,    // sin_mensualidades | vigente | por_vencer | vencida
 *     inicioCalculado,    // true si fechaInicio no se indicó y la fijó la regla
 *   }
 *
 * Lanza AppError: 409 si el cliente está inactivo o el período se superpone;
 * 422 si los datos no son válidos. No modifica `membresias`.
 */
export function planificarRenovacion({
  cliente,
  membresias = [],
  ahora = new Date(),
  ...entrada
}) {
  exigirClienteActivo(cliente);

  const campos = validarMembresia(entrada, { modo: "renovar" });
  const { fechaInicio: inicioPorDefecto, situacionPrevia } =
    calcularInicioDeRenovacion(membresias, ahora);

  const periodo = {
    fechaInicio: campos.fechaInicio ?? inicioPorDefecto,
    fechaVencimiento: campos.fechaVencimiento,
  };
  validarPeriodo(periodo, membresias);

  return {
    datos: {
      ...(cliente?._id === undefined ? {} : { clienteId: cliente._id }),
      ...periodo,
      valor: campos.valor,
      valorRenovacion: campos.valorRenovacion ?? campos.valor,
    },
    situacionPrevia,
    inicioCalculado: campos.fechaInicio === undefined,
  };
}
