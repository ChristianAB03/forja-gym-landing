import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

/*
 * Guardia de CABLEADO de server.js, a nivel de código fuente.
 *
 * El arranque completo (conectar, construir índices, abrir el puerto) solo se
 * puede ejercitar con un MongoDB real. Pero hay una secuencia que no debe
 * romperse nunca sin que nadie lo note: las restricciones de unicidad (documento,
 * código de cliente, correo, inicio de cada mensualidad) son índices de MongoDB.
 * Si server.js dejara de construirlos antes de abrir el puerto, el sistema
 * arrancaría sin esas restricciones y aceptaría duplicados.
 *
 * Es una comprobación del texto, no del comportamiento; el comportamiento se
 * comprueba en test/integration/ cuando se dispone de MongoDB.
 */
const fuente = readFileSync(new URL("../src/server.js", import.meta.url), "utf8");
const posicion = (texto) => fuente.indexOf(texto);

describe("server.js: secuencia de arranque", () => {
  it("importa initModels de models/index.js", () => {
    assert.match(fuente, /import \{ initModels \} from "\.\/models\/index\.js"/);
  });

  it("conecta, DESPUÉS construye los índices y SOLO ENTONCES abre el puerto", () => {
    const conectar = posicion("await connectDatabase(");
    const indices = posicion("await initModels()");
    const escuchar = posicion("server.listen(");

    assert.ok(conectar > -1, "falta `await connectDatabase(`");
    assert.ok(indices > -1, "falta `await initModels()`");
    assert.ok(escuchar > -1, "falta `server.listen(`");
    assert.ok(
      conectar < indices,
      "los índices deben construirse después de conectar"
    );
    assert.ok(
      indices < escuchar,
      "el puerto no puede abrirse antes de que existan los índices"
    );
  });

  it("si los índices fallan, termina con error en lugar de arrancar sin integridad", () => {
    const bloque = fuente.slice(
      posicion("await initModels()"),
      posicion("server.listen(")
    );
    assert.match(bloque, /catch \(err\)/);
    assert.match(bloque, /exitSoon\(1\)/);
  });
});
