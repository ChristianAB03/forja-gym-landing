import mongoose from "mongoose";

/**
 * Instancia única de Mongoose con los ajustes de seguridad ya aplicados.
 *
 * Los modelos (etapa 3) deben importar Mongoose DESDE AQUÍ y no desde
 * "mongoose": así los ajustes quedan activos antes de definir ningún esquema.
 *
 *   import mongoose from "../config/mongoose.js";
 *
 * - strictQuery "throw": un filtro con un campo que no existe en el esquema
 *   lanza error. Con `true`, Mongoose lo descartaría en silencio y un typo en
 *   la consulta pública (por documento) podría devolver a CUALQUIER cliente.
 * - sanitizeFilter: un valor como { "$ne": null } enviado por el usuario se
 *   trata como dato y no como operador (inyección NoSQL). Los filtros que el
 *   propio código construya con operadores ($gt, $lt…) se marcan con
 *   `mongoose.trusted({ ... })`.
 */
mongoose.set("strictQuery", "throw");
mongoose.set("sanitizeFilter", true);

export default mongoose;
