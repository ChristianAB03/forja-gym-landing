import {
  LIMITE_MAXIMO,
  LIMITE_POR_DEFECTO,
  ORDENES_DE_CLIENTES,
  ORDENES_DE_MENSUALIDADES,
  ORDEN_DE_CLIENTES_POR_DEFECTO,
  ORDEN_DE_MENSUALIDADES_POR_DEFECTO,
  PAGINA_MAXIMA,
} from "../config/listados.js";
import { MODALIDADES } from "../config/tarifas.js";
import { AppError } from "../utils/AppError.js";
import {
  LONGITUD_MAXIMA_BUSQUEDA,
  interpretarBusqueda,
} from "../utils/busqueda.js";
import { ESTADOS_MEMBRESIA } from "../utils/membershipStatus.js";
import { esObjectIdValido, validarEntrada } from "./common.js";

/*
 * Validación de lo que llega por la URL de los listados del panel:
 *
 *   GET /api/admin/clientes?q=ana&activo=true&orden=nombre_asc&pagina=2&limite=20
 *   GET /api/admin/mensualidades?q=ana&estado=por_vencer&modalidad=anual&orden=vencimiento_asc
 *
 * El frontend NO manda filtros de MongoDB: manda parámetros de una lista blanca,
 * y el backend construye la consulta. Todo lo que no esté en la lista, se rechaza
 * por su nombre (un parámetro desconocido es un error, no se ignora), y cada
 * parámetro debe venir UNA sola vez y como texto (`?q=a&q=b` se rechaza).
 */

const MENSAJE_TEXTO = "Este parámetro debe enviarse una sola vez, como texto.";

const enumerado = (valores, nombre) => ({
  tipo: "texto",
  valido: (valor) => valores.includes(valor),
  mensajeTipo: MENSAJE_TEXTO,
  mensajeInvalido: `«${nombre}» debe ser uno de: ${valores.join(", ")}.`,
});

const entero = (maximo, nombre) => ({
  tipo: "texto",
  valido: (valor) =>
    /^\d{1,9}$/.test(valor) && Number(valor) >= 1 && Number(valor) <= maximo,
  mensajeTipo: MENSAJE_TEXTO,
  mensajeInvalido: `«${nombre}» debe ser un número entero entre 1 y ${maximo}.`,
});

const CAMPOS_COMUNES = {
  q: {
    tipo: "texto",
    normalizar: (valor) => valor.trim(),
    valido: (valor) => valor.length <= LONGITUD_MAXIMA_BUSQUEDA,
    mensajeTipo: MENSAJE_TEXTO,
    mensajeInvalido: `La búsqueda admite hasta ${LONGITUD_MAXIMA_BUSQUEDA} caracteres.`,
  },
  pagina: entero(PAGINA_MAXIMA, "pagina"),
  limite: entero(LIMITE_MAXIMO, "limite"),
};

const CAMPOS_DE_CLIENTES = {
  ...CAMPOS_COMUNES,
  activo: enumerado(["true", "false"], "activo"),
  orden: enumerado(ORDENES_DE_CLIENTES, "orden"),
};

const CAMPOS_DE_MENSUALIDADES = {
  ...CAMPOS_COMUNES,
  estado: enumerado(Object.values(ESTADOS_MEMBRESIA), "estado"),
  modalidad: enumerado(MODALIDADES, "modalidad"),
  orden: enumerado(ORDENES_DE_MENSUALIDADES, "orden"),
};

const aEntero = (valor, porDefecto) =>
  valor === undefined ? porDefecto : Number(valor);

/** @returns {{ busqueda, activo, orden, pagina, limite }} */
export function validarListadoDeClientes(query) {
  const datos = validarEntrada(query ?? {}, { campos: CAMPOS_DE_CLIENTES });
  return {
    busqueda: interpretarBusqueda(datos.q ?? ""),
    activo: datos.activo === undefined ? undefined : datos.activo === "true",
    orden: datos.orden ?? ORDEN_DE_CLIENTES_POR_DEFECTO,
    pagina: aEntero(datos.pagina, 1),
    limite: aEntero(datos.limite, LIMITE_POR_DEFECTO),
  };
}

/** @returns {{ busqueda, estado, modalidad, orden, pagina, limite }} */
export function validarListadoDeMensualidades(query) {
  const datos = validarEntrada(query ?? {}, { campos: CAMPOS_DE_MENSUALIDADES });
  return {
    busqueda: interpretarBusqueda(datos.q ?? ""),
    estado: datos.estado,
    modalidad: datos.modalidad,
    orden: datos.orden ?? ORDEN_DE_MENSUALIDADES_POR_DEFECTO,
    pagina: aEntero(datos.pagina, 1),
    limite: aEntero(datos.limite, LIMITE_POR_DEFECTO),
  };
}

/**
 * Un identificador de la URL (`/clientes/:id`). Lanza 400 INVALID_ID si no es un
 * ObjectId: así una URL manipulada ni llega a la base de datos.
 */
export function validarId(valor) {
  if (!esObjectIdValido(valor)) {
    throw new AppError(400, "El identificador no es válido.", {
      code: "INVALID_ID",
    });
  }
  return valor;
}
