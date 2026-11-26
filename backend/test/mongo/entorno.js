import { connectDatabase, disconnectDatabase } from "../../src/config/database.js";
import { loadEnvFile } from "../../src/config/env.js";
import { Admin, Client, Membership, initModels } from "../../src/models/index.js";

/**
 * Entorno de las pruebas contra un MongoDB REAL.
 *
 * Se activan con UNA de estas dos opciones (si no, las suites se OMITEN solas y
 * `npm test` no descarga ni arranca nada):
 *
 *   MONGODB_URI_TEST=...   una base ya existente (p. ej. un clúster de Atlas de
 *                          pruebas) cuyo nombre contenga «test»;
 *   FORJA_TEST_MONGO=1     arranca un MongoDB efímero en memoria con
 *                          `mongodb-memory-server-core` (devDependency). La
 *                          PRIMERA vez descarga el binario de MongoDB a
 *                          ~/.cache/mongodb-binaries. Más cómodo: `npm run test:mongo`.
 *
 * ⚠️ Estas suites BORRAN las colecciones `clientes`, `mensualidades` y
 * `administradores` de esa base. Por eso se niegan a correr si su nombre no
 * contiene «test»: nunca las apuntes a la base real.
 */
loadEnvFile();

export const URI_DE_PRUEBA = process.env.MONGODB_URI_TEST;
export const EN_MEMORIA = process.env.FORJA_TEST_MONGO === "1";
export const HAY_MONGO = Boolean(URI_DE_PRUEBA) || EN_MEMORIA;
export const MOTIVO_DE_OMISION =
  "define MONGODB_URI_TEST o ejecuta `npm run test:mongo` (ver backend/README.md)";

const MODELOS_A_LIMPIAR = [Membership, Client, Admin];

/**
 * Conecta, construye los índices (como hace server.js al arrancar) y devuelve
 * `limpiar()` y `cerrar()`.
 */
export async function abrirBaseDePrueba() {
  let servidor = null;
  let uri = URI_DE_PRUEBA;

  if (!uri) {
    // Import dinámico: la devDependency solo se carga si de verdad se usa.
    const { MongoMemoryServer } = await import("mongodb-memory-server-core");
    servidor = await MongoMemoryServer.create({
      instance: { dbName: "forja-test" },
    });
    uri = servidor.getUri("forja-test");
  }

  const nombre = uri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/)?.[1] ?? "";
  if (!/test/i.test(nombre)) {
    await servidor?.stop();
    throw new Error(
      `La base de datos de pruebas debe llevar «test» en el nombre (se recibió «${nombre}»): estas pruebas borran las colecciones.`
    );
  }

  await connectDatabase(uri);
  await initModels();

  const limpiar = async () => {
    await Promise.all(MODELOS_A_LIMPIAR.map((modelo) => modelo.deleteMany({})));
  };
  await limpiar();

  return {
    /** La dirección de esta base de pruebas (para las que la desconectan y vuelven). */
    uri,
    limpiar,
    async cerrar() {
      await limpiar();
      await disconnectDatabase();
      await servidor?.stop();
    },
  };
}
