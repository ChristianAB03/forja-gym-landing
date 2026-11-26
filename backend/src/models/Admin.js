import mongoose from "../config/mongoose.js";
import {
  MENSAJES_ADMIN as M,
  ROLES_ADMIN,
  esHashBcryptValido,
} from "../validators/admin.validator.js";
import {
  esEmailValido,
  esNombrePersonaValido,
  normalizarEmail,
  normalizarNombrePersona,
} from "../validators/common.js";

/**
 * Administrador del panel. Colección: `administradores`.
 *
 * Lo usa la autenticación de la etapa 4 (`repositories/admin.repository.js`):
 *
 * - `passwordHash` guarda SOLO un hash bcrypt. El esquema comprueba la forma
 *   del hash: si alguien asigna una contraseña en texto plano, falla.
 * - `passwordHash` tiene `select: false`: ninguna consulta lo devuelve salvo
 *   que se pida (`.select("+passwordHash")`, solo para comparar al iniciar
 *   sesión). Y `toJSON` lo elimina siempre, aunque se hubiera cargado, para
 *   que no pueda salir en una respuesta por descuido.
 * - El correo es el usuario: se guarda en minúsculas y es único.
 * - Las cuentas no se borran: se desactivan (`activo: false`).
 *
 * `toObject()` no elimina el hash: es para código interno. Para responder a un
 * cliente HTTP usa siempre toJSON() (o res.json(doc)).
 */
function ocultarPasswordHash(doc, ret) {
  delete ret.passwordHash;
  return ret;
}

const adminSchema = new mongoose.Schema(
  {
    nombre: {
      type: String,
      required: [true, M.nombreObligatorio],
      set: normalizarNombrePersona,
      validate: { validator: esNombrePersonaValido, message: M.nombreInvalido },
    },
    email: {
      type: String,
      required: [true, M.emailObligatorio],
      set: normalizarEmail,
      validate: { validator: esEmailValido, message: M.emailInvalido },
    },
    passwordHash: {
      type: String,
      required: [true, M.passwordHashObligatorio],
      validate: { validator: esHashBcryptValido, message: M.passwordHashInvalido },
      select: false,
    },
    rol: {
      type: String,
      required: [true, M.rolInvalido],
      enum: { values: [...ROLES_ADMIN], message: M.rolInvalido },
      default: ROLES_ADMIN[0],
    },
    activo: { type: Boolean, default: true },
  },
  {
    collection: "administradores",
    timestamps: true,
    strict: "throw",
    versionKey: false,
    toJSON: { transform: ocultarPasswordHash },
  }
);

adminSchema.index({ email: 1 }, { unique: true, name: "email_unico" });

export const Admin = mongoose.model("Admin", adminSchema);
