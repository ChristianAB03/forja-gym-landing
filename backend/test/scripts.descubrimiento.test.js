import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, parse } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

/*
 * `node --test` sin argumentos (lo que ejecuta `npm test`) no solo corre lo que
 * hay en test/: también ejecuta como prueba cualquier archivo cuyo nombre sea
 * `test`, empiece por `test-` o termine en `.test`, `-test` o `_test`, esté donde
 * esté. Un script de `scripts/` con uno de esos nombres se ejecutaría en cada
 * `npm test`; `run-mongo-tests` arranca MongoDB, así que se llama de otro modo.
 *
 * Esta guardia evita que alguien lo renombre sin saberlo.
 */
const RAIZ = fileURLToPath(new URL("..", import.meta.url));

const loDescubreNodeTest = (archivo) => {
  const nombre = parse(archivo).name;
  return nombre === "test" || /^test-./.test(nombre) || /.[.\-_]test$/.test(nombre);
};

function* archivosDe(directorio) {
  for (const entrada of readdirSync(directorio)) {
    if (entrada === "node_modules") continue;
    const ruta = join(directorio, entrada);
    if (statSync(ruta).isDirectory()) yield* archivosDe(ruta);
    else yield ruta;
  }
}

describe("scripts/: nada que `node --test` ejecute por error", () => {
  it("ningún archivo de scripts/ ni de src/ tiene un nombre que `node --test` descubra", () => {
    const descubiertos = [
      ...archivosDe(join(RAIZ, "scripts")),
      ...archivosDe(join(RAIZ, "src")),
    ]
      .filter(loDescubreNodeTest)
      .map((ruta) => ruta.slice(RAIZ.length));
    assert.deepEqual(descubiertos, []);
  });

  it("el criterio detecta los nombres que Node descubre (la guardia no está vacía)", () => {
    for (const nombre of [
      "test.js",
      "test-mongo.js",
      "mongo.test.js",
      "mongo-test.mjs",
      "mongo_test.js",
    ]) {
      assert.equal(loDescubreNodeTest(nombre), true, nombre);
    }
    for (const nombre of [
      "run-mongo-tests.js",
      "create-admin.js",
      "latest.js",
      "contest.js",
    ]) {
      assert.equal(loDescubreNodeTest(nombre), false, nombre);
    }
  });

  it("cada script `node scripts/…` de package.json apunta a un archivo que existe", () => {
    const { scripts } = JSON.parse(
      readFileSync(join(RAIZ, "package.json"), "utf8")
    );
    const rutas = Object.values(scripts)
      .map((orden) => /node (scripts\/\S+)/.exec(orden)?.[1])
      .filter(Boolean);
    assert.ok(rutas.length >= 2, "se esperaban al menos admin:create y test:mongo");
    for (const ruta of rutas) {
      assert.equal(existsSync(join(RAIZ, ruta)), true, `${ruta} no existe`);
    }
  });
});
