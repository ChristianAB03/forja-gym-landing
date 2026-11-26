/**
 * `npm run test:mongo`: ejecuta las pruebas que necesitan un MongoDB REAL
 * (test/mongo/ y test/integration/) contra un MongoDB efímero en memoria.
 *
 *   - Activa FORJA_TEST_MONGO=1 para que se ejecuten en vez de omitirse.
 *   - La PRIMERA vez, `mongodb-memory-server-core` descarga el binario de
 *     MongoDB (unos 780 MB de descarga; el binario ocupa 74 MB) a
 *     ~/.cache/mongodb-binaries. Después es instantáneo.
 *   - Si ya tienes MONGODB_URI_TEST definida, se usa esa base en lugar del
 *     MongoDB efímero.
 *
 * Es un script aparte (y no `FORJA_TEST_MONGO=1 node --test` en package.json)
 * porque esa sintaxis no funciona en Windows.
 *
 * Su nombre NO empieza por «test-» a propósito: `node --test` (sin argumentos)
 * ejecuta como prueba cualquier archivo `test-*.js` aunque esté fuera de test/, y
 * este script arranca MongoDB. Una prueba (scripts.descubrimiento.test.js) lo vigila.
 */
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

/* Los archivos se listan aquí uno a uno: desde Node 22, `node --test` ya no
   acepta carpetas como argumento (las trata como un archivo y falla). */
const archivos = ["test/mongo", "test/integration"].flatMap((carpeta) =>
  readdirSync(new URL(`../${carpeta}/`, import.meta.url))
    .filter((nombre) => nombre.endsWith(".test.js"))
    .map((nombre) => `${carpeta}/${nombre}`)
);

const resultado = spawnSync(
  process.execPath,
  ["--test", "--test-concurrency=1", ...archivos],
  {
    cwd: new URL("../", import.meta.url),
    stdio: "inherit",
    env: { ...process.env, FORJA_TEST_MONGO: "1" },
  }
);

process.exit(resultado.status ?? 1);
