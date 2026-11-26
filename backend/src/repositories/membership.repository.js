import mongoose from "../config/mongoose.js";
import { esModalidadValida } from "../config/tarifas.js";
import { Client } from "../models/Client.js";
import { Membership } from "../models/Membership.js";
import { filtroDeBusqueda } from "../utils/busqueda.js";
import { idsValidos } from "./ids.js";

/**
 * Acceso a la colección `mensualidades`. Devuelve objetos PLANOS:
 *
 *   { id, clienteId, modalidad|null, duracionMeses|null, secuencia|null,
 *     fechaInicio, fechaVencimiento, valor, valorRenovacion, createdAt, updatedAt }
 *
 * Una mensualidad anterior a la etapa 5 trae `modalidad`, `duracionMeses` y
 * `secuencia` en null: es «de modalidad desconocida» (docs/modelo-de-datos.md).
 *
 * LA ÚLTIMA MENSUALIDAD DE UN CLIENTE es la que termina más tarde (a igual
 * vencimiento, la que empieza más tarde): la misma definición de
 * `obtenerUltimaMembresia` (services/membership.service.js). Los listados y los
 * contadores la sacan en la propia base de datos con una agregación para poder
 * filtrar, ordenar y paginar sin traer todo:
 *
 *   $sort por cliente y vencimiento ↓  →  $group con $first  →  la última de cada cliente
 *   $match del estado (rango de fechas de vencimiento) y de la modalidad
 *   $lookup del cliente  →  solo clientes ACTIVOS (+ búsqueda por nombre/código)
 *
 * SEGURIDAD: una agregación NO pasa por el saneado de filtros de Mongoose
 * (sanitizeFilter solo protege find/update…). Por eso aquí NADA llega a la
 * agregación sin comprobarse: la modalidad es un texto del catálogo, el rango
 * son textos AAAA-MM-DD y la búsqueda son expresiones regulares ya construidas
 * a partir de letras y números escapados (utils/busqueda.js).
 */
const ORDENES = Object.freeze({
  vencimiento_asc: { fechaVencimiento: 1, "cliente.nombreBusqueda": 1, _id: 1 },
  vencimiento_desc: { fechaVencimiento: -1, "cliente.nombreBusqueda": 1, _id: 1 },
  nombre_asc: { "cliente.nombreBusqueda": 1, _id: 1 },
});

// Las claves de ORDENES son las de config/listados.js (ORDENES_DE_MENSUALIDADES):
// una prueba de contrato recorre esa lista y comprueba que el repositorio las acepta.

const TEXTO_FECHA = /^\d{4}-\d{2}-\d{2}$/;

function aRegistro(doc) {
  return {
    id: String(doc._id),
    clienteId: String(doc.clienteId),
    modalidad: doc.modalidad ?? null,
    duracionMeses: doc.duracionMeses ?? null,
    secuencia: doc.secuencia ?? null,
    fechaInicio: doc.fechaInicio,
    fechaVencimiento: doc.fechaVencimiento,
    valor: doc.valor,
    valorRenovacion: doc.valorRenovacion,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/** Lo único que se muestra del cliente en un listado de mensualidades. */
function aClienteResumido(cliente) {
  return {
    id: String(cliente._id),
    nombre: cliente.nombre,
    codigoCliente: cliente.codigoCliente,
    activo: cliente.activo,
  };
}

/** El rango de vencimiento es { desde?, hasta? } y solo admite textos AAAA-MM-DD. */
export function exigirRango(rango) {
  if (rango === undefined) return;
  for (const clave of Object.keys(rango)) {
    if (clave !== "desde" && clave !== "hasta") {
      throw new TypeError(`Rango de vencimiento no válido: ${clave}`);
    }
    if (typeof rango[clave] !== "string" || !TEXTO_FECHA.test(rango[clave])) {
      throw new TypeError(`El rango «${clave}» debe ser una fecha AAAA-MM-DD.`);
    }
  }
}

/**
 * Las etapas comunes de los listados y de los contadores. Solo clientes ACTIVOS:
 * un cliente dado de baja no cuenta como «vencido» a quien perseguir.
 */
function etapasDeUltimas(ClientModel, { busqueda, rango, modalidad }) {
  exigirRango(rango);
  if (modalidad !== undefined && !esModalidadValida(modalidad)) {
    throw new TypeError("Modalidad no válida.");
  }

  const etapas = [
    { $sort: { clienteId: 1, fechaVencimiento: -1, fechaInicio: -1 } },
    { $group: { _id: "$clienteId", ultima: { $first: "$$ROOT" } } },
    { $replaceRoot: { newRoot: "$ultima" } },
  ];

  const deLaMensualidad = {};
  if (rango && (rango.desde !== undefined || rango.hasta !== undefined)) {
    deLaMensualidad.fechaVencimiento = {
      ...(rango.desde === undefined ? {} : { $gte: rango.desde }),
      ...(rango.hasta === undefined ? {} : { $lte: rango.hasta }),
    };
  }
  if (modalidad !== undefined) deLaMensualidad.modalidad = modalidad;
  if (Object.keys(deLaMensualidad).length > 0)
    etapas.push({ $match: deLaMensualidad });

  etapas.push(
    {
      $lookup: {
        from: ClientModel.collection.collectionName,
        localField: "clienteId",
        foreignField: "_id",
        as: "cliente",
      },
    },
    { $unwind: "$cliente" },
    {
      $match: {
        "cliente.activo": true,
        ...(filtroDeBusqueda(busqueda, { prefijo: "cliente." }) ?? {}),
      },
    }
  );
  return etapas;
}

export function createMembershipRepository({
  Model = Membership,
  ClientModel = Client,
} = {}) {
  return {
    /**
     * Guarda una mensualidad nueva. Si otra operación reclamó el mismo número de
     * orden (o el mismo día de inicio) para el cliente, MongoDB lanza E11000: lo
     * interpreta el servicio como un conflicto de concurrencia (409).
     */
    async crear(datos) {
      const creada = await Model.create(datos);
      return aRegistro(creada.toObject());
    },

    async buscarPorId(id) {
      const doc = await Model.findById(id).lean();
      return doc ? aRegistro(doc) : null;
    },

    /**
     * La ÚLTIMA mensualidad de un cliente (null si no tiene ninguna): la que termina
     * más tarde y, a igual vencimiento, la que empieza más tarde. Lee UNA sola fila
     * (índice `cliente_ultima`): es lo que necesita la consulta pública, que no debe
     * traer ni exponer el historial. `clienteId` debe ser un ObjectId (si no, TypeError).
     */
    async ultimaDeCliente(clienteId) {
      const [id] = idsValidos([clienteId]);
      const doc = await Model.findOne({ clienteId: id })
        .sort({ fechaVencimiento: -1, fechaInicio: -1 })
        .lean();
      return doc ? aRegistro(doc) : null;
    },

    /** El historial de un cliente, de la más antigua a la más reciente. */
    async historialDeCliente(clienteId) {
      const docs = await Model.find({ clienteId }).sort({ fechaInicio: 1 }).lean();
      return docs.map(aRegistro);
    },

    /** El historial de varios clientes a la vez (una sola consulta). */
    async historialDeClientes(clienteIds) {
      if (clienteIds.length === 0) return [];
      const docs = await Model.find({
        clienteId: mongoose.trusted({ $in: idsValidos(clienteIds) }),
      })
        .sort({ clienteId: 1, fechaInicio: 1 })
        .lean();
      return docs.map(aRegistro);
    },

    /**
     * La última mensualidad de cada cliente ACTIVO, con su cliente, filtrada y
     * paginada en la base de datos.
     *
     *   rango      { desde?, hasta? } sobre fechaVencimiento (ver rangoDeVencimientoParaEstado)
     *   modalidad  una modalidad del catálogo
     *   busqueda   resultado de interpretarBusqueda() o null
     *   orden      una clave de ORDENES_DE_MENSUALIDADES
     */
    async listarUltimas({
      busqueda = null,
      rango,
      modalidad,
      orden = "vencimiento_asc",
      pagina,
      limite,
    }) {
      // hasOwn: «constructor» o «__proto__» existen en cualquier objeto.
      if (typeof orden !== "string" || !Object.hasOwn(ORDENES, orden)) {
        throw new TypeError(`Orden de mensualidades desconocido: ${String(orden)}`);
      }
      const clave = ORDENES[orden];

      const comunes = etapasDeUltimas(ClientModel, { busqueda, rango, modalidad });

      const [filas, conteo] = await Promise.all([
        Model.aggregate([
          ...comunes,
          { $sort: clave },
          { $skip: (pagina - 1) * limite },
          { $limit: limite },
          {
            $project: {
              clienteId: 1,
              modalidad: 1,
              duracionMeses: 1,
              secuencia: 1,
              fechaInicio: 1,
              fechaVencimiento: 1,
              valor: 1,
              valorRenovacion: 1,
              createdAt: 1,
              updatedAt: 1,
              "cliente._id": 1,
              "cliente.nombre": 1,
              "cliente.codigoCliente": 1,
              "cliente.activo": 1,
            },
          },
        ]),
        Model.aggregate([...comunes, { $count: "total" }]),
      ]);

      return {
        items: filas.map((fila) => ({
          mensualidad: aRegistro(fila),
          cliente: aClienteResumido(fila.cliente),
        })),
        total: conteo[0]?.total ?? 0,
      };
    },

    /** Cuántos clientes activos tienen su última mensualidad en el rango. */
    async contarUltimas({ rango, modalidad } = {}) {
      const comunes = etapasDeUltimas(ClientModel, { rango, modalidad });
      const conteo = await Model.aggregate([...comunes, { $count: "total" }]);
      return conteo[0]?.total ?? 0;
    },
  };
}
