import mongoose from "../config/mongoose.js";
import { normalizarParaBusqueda } from "../utils/busqueda.js";
import {
  esCodigoClienteValido,
  generarCodigoCliente,
  normalizarCodigoCliente,
} from "../utils/codigoCliente.js";
import {
  MENSAJES_CLIENTE as M,
  esDocumentoValido,
  esTelefonoValido,
  normalizarDocumento,
  normalizarTelefono,
} from "../validators/client.validator.js";
import {
  esEmailValido,
  esNombrePersonaValido,
  normalizarEmail,
  normalizarNombrePersona,
  vacioAUndefined,
} from "../validators/common.js";

/**
 * Cliente del gimnasio. Colección: `clientes`.
 *
 * Datos personales mínimos: nombre, documento y, si se tienen, teléfono y
 * correo. Nada más (ni dirección, ni fecha de nacimiento, ni foto).
 *
 * - `documento` es TEXTO (un número perdería los ceros iniciales), único, y
 *   `select: false`: no sale en ninguna consulta si no se pide con
 *   `.select("+documento")`. Así un `find()` descuidado no lo filtra.
 * - `codigoCliente` es un identificador interno (panel, carné): lo genera el
 *   sistema con un generador criptográfico y no se puede cambiar (`immutable`).
 *   NO es el documento. La consulta pública no lo usa: pide el documento y los
 *   últimos 4 dígitos del teléfono (sin teléfono registrado no se puede consultar).
 * - Un cliente no se borra: se desactiva (`activo: false`) y conserva su
 *   historial de mensualidades. Su documento sigue ocupado: para volver, se
 *   reactiva, no se registra de nuevo.
 *
 * Los setters normalizan al guardar Y al buscar: `Client.findOne({ documento:
 * "1.012.345.678" })` encuentra "1012345678".
 *
 * `strict: "throw"`: una propiedad que no está en el esquema lanza error en
 * lugar de ignorarse en silencio.
 */
const clienteSchema = new mongoose.Schema(
  {
    nombre: {
      type: String,
      required: [true, M.nombreObligatorio],
      set: normalizarNombrePersona,
      validate: { validator: esNombrePersonaValido, message: M.nombreInvalido },
    },
    documento: {
      type: String,
      required: [true, M.documentoObligatorio],
      set: normalizarDocumento,
      validate: { validator: esDocumentoValido, message: M.documentoInvalido },
      select: false,
    },
    codigoCliente: {
      type: String,
      required: [true, M.codigoObligatorio],
      // Función flecha: Mongoose llama a `default` pasándole el documento, y
      // generarCodigoCliente espera otro argumento.
      default: () => generarCodigoCliente(),
      set: normalizarCodigoCliente,
      validate: { validator: esCodigoClienteValido, message: M.codigoInvalido },
      immutable: true,
    },
    telefono: {
      type: String,
      set: (valor) => vacioAUndefined(normalizarTelefono(valor)),
      validate: { validator: esTelefonoValido, message: M.telefonoInvalido },
    },
    email: {
      type: String,
      set: (valor) => vacioAUndefined(normalizarEmail(valor)),
      validate: { validator: esEmailValido, message: M.emailInvalido },
    },
    activo: { type: Boolean, default: true },
    // Derivado de `nombre` (sin tildes ni mayúsculas) para buscar «jose» y
    // encontrar «José». Lo mantiene el gancho de abajo; no es un dato del
    // cliente y nunca sale en una respuesta (select: false).
    nombreBusqueda: { type: String, select: false },
  },
  {
    collection: "clientes",
    timestamps: true,
    strict: "throw",
    versionKey: false,
  }
);

/* Se recalcula al crear y cada vez que cambia el nombre. Funciona con save() y
   create(); un updateOne() no ejecuta este gancho, por eso los cambios de un
   cliente se hacen siempre cargándolo y llamando a save(). */
clienteSchema.pre("validate", function derivarNombreDeBusqueda() {
  if (this.isNew || this.isModified("nombre")) {
    this.nombreBusqueda = normalizarParaBusqueda(this.nombre);
  }
});

/* Restricciones de unicidad: las garantiza MongoDB, no Mongoose. Sin el índice
   no hay restricción, por eso server.js construye los índices al arrancar
   (initModels) antes de abrir el puerto. */
clienteSchema.index({ documento: 1 }, { unique: true, name: "documento_unico" });
clienteSchema.index(
  { codigoCliente: 1 },
  { unique: true, name: "codigo_cliente_unico" }
);
// No se indexa el nombre: buscar «contiene» no puede usar un índice, y con
// cientos o miles de clientes (un gimnasio) el recorrido es trivial. El
// documento y el código se buscan por PREFIJO, y para eso sí sirven los índices
// únicos de arriba. Si el negocio llegara a decenas de miles de clientes habría
// que pasar a Atlas Search (ver docs/panel-administrativo.md).

export const Client = mongoose.model("Client", clienteSchema);
