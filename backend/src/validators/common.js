import { AppError } from "../utils/AppError.js";

/*
 * Piezas compartidas por los validadores de entrada y por los esquemas de Mongoose.
 *
 * Los validadores son la PRIMERA barrera: reciben lo que llegó de la red (JSON
 * sin confiar en nada), comprueban el TIPO de cada dato, rechazan campos que no
 * se esperan y normalizan. Lo que sale es un objeto limpio, construido solo con
 * los campos permitidos. Los esquemas de Mongoose son la última barrera.
 */

export const MENSAJE_VALIDACION = "Los datos enviados no son válidos.";

/** Error 422 con la lista de problemas: [{ campo, mensaje }]. */
export function crearErrorDeValidacion(errores, mensaje = MENSAJE_VALIDACION) {
  return new AppError(422, mensaje, { code: "VALIDATION_ERROR", details: errores });
}

/** Un objeto de JSON: ni null, ni arreglo, ni instancia de otra clase. */
export function esObjetoPlano(valor) {
  if (valor === null || typeof valor !== "object" || Array.isArray(valor))
    return false;
  const prototipo = Object.getPrototypeOf(valor);
  return prototipo === Object.prototype || prototipo === null;
}

/* ---------------------------------------------------------------------- */
/* Identificadores                                                         */
/* ---------------------------------------------------------------------- */

/** 24 caracteres hexadecimales. No se usa isValidObjectId: acepta cadenas de 12 caracteres. */
export function esObjectIdValido(valor) {
  return typeof valor === "string" && /^[0-9a-f]{24}$/i.test(valor);
}

/* ---------------------------------------------------------------------- */
/* Texto                                                                   */
/* ---------------------------------------------------------------------- */

/** Unicode normalizado (NFC), sin espacios sobrantes y con un solo espacio entre palabras. */
export function limpiarEspacios(valor) {
  if (typeof valor !== "string") return valor;
  return valor.normalize("NFC").trim().replace(/\s+/g, " ");
}

/** Un valor vacío o null equivale a «sin valor»: así un campo opcional no se guarda vacío. */
export function vacioAUndefined(valor) {
  return valor === null || valor === "" ? undefined : valor;
}

/* Nombres de persona: letras de cualquier alfabeto, espacios, puntos, apóstrofes
   y guiones (María-José, O'Brien, Jr.). Sin dígitos ni símbolos: así tampoco
   entran `<script>` ni similares. */
export const MENSAJE_NOMBRE_INVALIDO =
  "El nombre debe tener entre 2 y 100 caracteres y contener solo letras, espacios, puntos, apóstrofes o guiones.";

export const normalizarNombrePersona = limpiarEspacios;

export function esNombrePersonaValido(valor) {
  return (
    typeof valor === "string" &&
    valor.length >= 2 &&
    valor.length <= 100 &&
    /^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u.test(valor)
  );
}

/* ---------------------------------------------------------------------- */
/* Correo electrónico                                                      */
/* ---------------------------------------------------------------------- */

export const MENSAJE_EMAIL_INVALIDO = "El correo electrónico no es válido.";

/** Minúsculas y sin espacios: "  Ana@Correo.COM " y "ana@correo.com" son el mismo correo. */
export function normalizarEmail(valor) {
  if (typeof valor !== "string") return valor;
  return valor.normalize("NFC").trim().toLowerCase();
}

/* Comprobación práctica, no la gramática completa del RFC: solo ASCII, un único
   «@», dominio con al menos un punto, local ≤ 64 y total ≤ 254 caracteres. */
export function esEmailValido(valor) {
  return (
    typeof valor === "string" &&
    valor.length <= 254 &&
    valor.indexOf("@") <= 64 &&
    /^[a-z0-9._%+'-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(
      valor
    )
  );
}

/* ---------------------------------------------------------------------- */
/* Motor de validación de entrada                                          */
/* ---------------------------------------------------------------------- */

const TIPOS = {
  texto: (valor) => typeof valor === "string",
  numero: (valor) => typeof valor === "number",
  booleano: (valor) => typeof valor === "boolean",
};

/**
 * Valida y normaliza un objeto de entrada según una definición de campos.
 *
 *   campos       { nombre: { tipo, normalizar?, valido?, anulable?,
 *                            mensajeRequerido, mensajeTipo, mensajeInvalido } }
 *   requeridos   campos que deben venir
 *   minimoUno    (para actualizaciones) exige al menos un campo
 *   motivos      mensaje propio para campos que se rechazan por nombre
 *   verificaciones  reglas entre campos: (datos, errores) => void
 *
 * Reglas:
 *   - Todo campo que no esté en `campos` se rechaza con su nombre (no se ignora).
 *   - El tipo se comprueba ANTES de normalizar: un número no es un texto.
 *   - Un campo `anulable` acepta null o texto vacío y lo devuelve como null
 *     («borrar el valor»).
 *   - La salida se construye solo con los campos permitidos: ninguna otra
 *     propiedad del objeto de entrada llega más lejos.
 *
 * Lanza un AppError 422 con TODOS los problemas a la vez.
 */
export function validarEntrada(
  input,
  { campos, requeridos = [], minimoUno = false, motivos = {}, verificaciones = [] }
) {
  if (!esObjetoPlano(input)) {
    throw crearErrorDeValidacion([
      { campo: "cuerpo", mensaje: "Se esperaba un objeto con los datos." },
    ]);
  }

  const errores = [];
  const datos = {};

  for (const clave of Object.keys(input)) {
    if (!Object.hasOwn(campos, clave)) {
      errores.push({
        campo: clave,
        mensaje: Object.hasOwn(motivos, clave)
          ? motivos[clave]
          : "Este campo no está permitido.",
      });
    }
  }

  for (const [nombre, definicion] of Object.entries(campos)) {
    const bruto = Object.hasOwn(input, nombre) ? input[nombre] : undefined;

    if (bruto === undefined) {
      if (requeridos.includes(nombre)) {
        errores.push({ campo: nombre, mensaje: definicion.mensajeRequerido });
      }
      continue;
    }

    if (
      definicion.anulable &&
      (bruto === null || (typeof bruto === "string" && bruto.trim() === ""))
    ) {
      datos[nombre] = null;
      continue;
    }

    if (!TIPOS[definicion.tipo](bruto)) {
      errores.push({ campo: nombre, mensaje: definicion.mensajeTipo });
      continue;
    }

    const valor = definicion.normalizar ? definicion.normalizar(bruto) : bruto;
    if (definicion.valido && !definicion.valido(valor)) {
      errores.push({ campo: nombre, mensaje: definicion.mensajeInvalido });
      continue;
    }

    datos[nombre] = valor;
  }

  for (const verificar of verificaciones) verificar(datos, errores);

  if (minimoUno && errores.length === 0 && Object.keys(datos).length === 0) {
    errores.push({
      campo: "cuerpo",
      mensaje: "No se indicó ningún campo para modificar.",
    });
  }

  if (errores.length > 0) throw crearErrorDeValidacion(errores);
  return datos;
}
