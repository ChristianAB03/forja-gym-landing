import mongoose from "../config/mongoose.js";
import { Client } from "../models/Client.js";
import { filtroDeBusqueda } from "../utils/busqueda.js";
import { idsValidos } from "./ids.js";

/**
 * Acceso a la colección `clientes`. Con el repositorio de mensualidades, es lo
 * ÚNICO del panel que toca la base de datos: los servicios se prueban sin MongoDB
 * inyectando una réplica en memoria con exactamente este contrato
 * (test/fakes/repositorios.js), y el contrato se comprueba también contra un
 * MongoDB real (test/mongo/).
 *
 * Devuelve objetos PLANOS con la forma de un «registro de cliente»:
 *
 *   { id, nombre, documento?, codigoCliente, telefono, email, activo,
 *     createdAt, updatedAt }
 *
 * `documento` solo viene cuando se pide (el panel lo muestra; la consulta pública
 * NO lo pide jamás: usa `buscarParaConsultaPublica`, que solo lee id, nombre,
 * activo y teléfono). Nada de documentos de Mongoose: así ninguna serialización
 * descuidada puede filtrar un campo interno.
 *
 * Los cambios de un cliente se hacen cargándolo y guardándolo (`save()`), no con
 * `updateOne`: así se ejecutan los normalizadores, los validadores y el gancho
 * que mantiene `nombreBusqueda`.
 */
const ORDENES = Object.freeze({
  // Orden alfabético sin tildes ni mayúsculas (por el campo derivado). `_id`
  // desempata: sin un orden total, la paginación podría repetir o saltarse filas.
  nombre_asc: { nombreBusqueda: 1, _id: 1 },
  nombre_desc: { nombreBusqueda: -1, _id: -1 },
  recientes: { createdAt: -1, _id: -1 },
});

// Las claves de ORDENES son las de config/listados.js (ORDENES_DE_CLIENTES): una
// prueba de contrato recorre esa lista y comprueba que el repositorio las acepta.

function aRegistro(doc) {
  return {
    id: String(doc._id),
    nombre: doc.nombre,
    ...(doc.documento === undefined ? {} : { documento: doc.documento }),
    codigoCliente: doc.codigoCliente,
    telefono: doc.telefono ?? null,
    email: doc.email ?? null,
    activo: doc.activo,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function createClientRepository({ Model = Client } = {}) {
  return {
    /** Crea un cliente. Un documento o código repetido lanza E11000 (lo traduce el servicio). */
    async crear(datos) {
      const creado = await Model.create(datos);
      return aRegistro(creado.toObject());
    },

    async buscarPorId(id) {
      const doc = await Model.findById(id).select("+documento").lean();
      return doc ? aRegistro(doc) : null;
    },

    /**
     * Para la consulta PÚBLICA, por documento: solo lo que esa consulta necesita
     * (id, nombre, si el cliente está activo y su teléfono). El teléfono se lee
     * únicamente para compararlo con los 4 dígitos escritos y nunca sale en una
     * respuesta; el documento y el correo ni siquiera se leen. El documento llega
     * ya validado y normalizado; si no es un texto lanza TypeError (nunca un objeto
     * con operadores: `sanitizeFilter` es la segunda barrera, no la primera).
     *
     * El documento es único (índice `documento_unico`). Aun así se leen como mucho
     * dos filas y, si hubiera más de un cliente con él (índice ausente, datos
     * cargados a mano), NO se elige ninguno: una consulta ambigua no devuelve datos
     * de nadie.
     */
    async buscarParaConsultaPublica(documento) {
      if (typeof documento !== "string") {
        throw new TypeError("El documento debe ser texto.");
      }
      const docs = await Model.find({ documento })
        .select("nombre activo telefono")
        .limit(2)
        .lean();
      if (docs.length !== 1) return null;
      const [doc] = docs;
      return {
        id: String(doc._id),
        nombre: doc.nombre,
        activo: doc.activo,
        telefono: doc.telefono ?? null,
      };
    },

    async buscarPorIds(ids) {
      if (ids.length === 0) return [];
      const docs = await Model.find({
        _id: mongoose.trusted({ $in: idsValidos(ids) }),
      })
        .select("+documento")
        .lean();
      return docs.map(aRegistro);
    },

    /** Aplica los cambios con save(). Devuelve null si el cliente no existe. */
    async actualizar(id, cambios) {
      const doc = await Model.findById(id).select("+documento");
      if (!doc) return null;
      doc.set(cambios);
      await doc.save();
      return aRegistro(doc.toObject());
    },

    /**
     * Una página de clientes.
     *   busqueda   resultado de interpretarBusqueda() (utils/busqueda.js) o null
     *   activo     true | false | undefined (todos)
     *   orden      una clave de ORDENES_DE_CLIENTES
     *   pagina     1, 2, 3…       limite   filas por página
     */
    async listar({
      busqueda = null,
      activo,
      orden = "nombre_asc",
      pagina,
      limite,
    }) {
      // hasOwn: «constructor» o «__proto__» existen en cualquier objeto.
      if (typeof orden !== "string" || !Object.hasOwn(ORDENES, orden)) {
        throw new TypeError(`Orden de clientes desconocido: ${String(orden)}`);
      }
      const clave = ORDENES[orden];

      const filtro = { ...(filtroDeBusqueda(busqueda) ?? {}) };
      if (activo !== undefined) filtro.activo = activo;

      const [docs, total] = await Promise.all([
        Model.find(filtro)
          .select("+documento")
          .sort(clave)
          .skip((pagina - 1) * limite)
          .limit(limite)
          .lean(),
        Model.countDocuments(filtro),
      ]);
      return { items: docs.map(aRegistro), total };
    },

    async contar({ activo } = {}) {
      return Model.countDocuments(activo === undefined ? {} : { activo });
    },
  };
}
