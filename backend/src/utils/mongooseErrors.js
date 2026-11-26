import { AppError } from "./AppError.js";

const MENSAJE_INVALIDO = "El valor no tiene un formato válido.";
const MENSAJE_INMUTABLE = "Este campo no se puede modificar.";

/* Mensajes por restricción única, indexados por los campos del índice. NUNCA se
   incluye el valor duplicado (es un dato personal: documento, correo…). */
const MENSAJES_DUPLICADO = {
  documento: "Ya existe un cliente con ese documento.",
  codigoCliente: "El código de cliente generado ya existe; intenta de nuevo.",
  email: "Ya existe un administrador con ese correo.",
  "clienteId+fechaInicio":
    "El cliente ya tiene una mensualidad que empieza ese día.",
};
const MENSAJE_DUPLICADO_GENERICO = "Ya existe un registro con ese valor.";

/** Mensaje seguro para el cliente de un error de validación de un campo. */
function mensajeDeCampo(error) {
  // Los validadores propios llevan mensajes en español sin el valor recibido.
  if (error.name === "ValidatorError") return error.message;
  if (error.name === "CastError") return MENSAJE_INVALIDO;
  if (error.isImmutableError) return MENSAJE_INMUTABLE;
  return MENSAJE_INVALIDO;
}

function traducirValidacion(err) {
  const details = Object.values(err.errors).map((error) => ({
    campo: error.path,
    mensaje: mensajeDeCampo(error),
  }));
  return new AppError(422, "Los datos enviados no son válidos.", {
    code: "VALIDATION_ERROR",
    details,
  });
}

function traducirDuplicado(err) {
  const campos = Object.keys(err.keyPattern ?? err.keyValue ?? {});
  const mensaje =
    MENSAJES_DUPLICADO[[...campos].sort().join("+")] ?? MENSAJE_DUPLICADO_GENERICO;

  return new AppError(409, mensaje, {
    code: "DUPLICATE_KEY",
    details:
      campos.length > 0 ? campos.map((campo) => ({ campo, mensaje })) : undefined,
  });
}

/**
 * Convierte los errores de Mongoose y de MongoDB en errores de la API:
 *
 *   ValidationError (un campo no cumple su esquema)  ->  422 VALIDATION_ERROR
 *   CastError (p. ej. un id que no es un ObjectId)   ->  400 INVALID_VALUE
 *   E11000 (clave duplicada en un índice único)      ->  409 DUPLICATE_KEY
 *
 * Devuelve null si el error no es de ese tipo (será un 500). Las respuestas
 * llevan el NOMBRE de los campos, nunca los valores recibidos.
 */
export function translateMongooseError(err) {
  if (err?.name === "ValidationError" && err.errors) return traducirValidacion(err);

  if (err?.name === "CastError") {
    return new AppError(400, MENSAJE_INVALIDO, {
      code: "INVALID_VALUE",
      details: [{ campo: err.path, mensaje: MENSAJE_INVALIDO }],
    });
  }

  if (err?.code === 11000) return traducirDuplicado(err);

  return null;
}
