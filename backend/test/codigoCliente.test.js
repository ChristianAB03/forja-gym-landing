import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  CODIGO_ALFABETO,
  CODIGO_LONGITUD_ALEATORIA,
  CODIGO_PREFIJO,
  esCodigoClienteValido,
  formatearCodigoCliente,
  generarCodigoCliente,
  normalizarCodigoCliente,
} from "../src/utils/codigoCliente.js";

describe("generarCodigoCliente", () => {
  it("genera el formato esperado: prefijo + 10 caracteres del alfabeto", () => {
    for (let i = 0; i < 200; i++) {
      const codigo = generarCodigoCliente();
      assert.match(codigo, /^FG[ABCDEFGHJKMNPQRSTVWXYZ23456789]{10}$/);
      assert.equal(esCodigoClienteValido(codigo), true);
      assert.equal(
        codigo.length,
        CODIGO_PREFIJO.length + CODIGO_LONGITUD_ALEATORIA
      );
    }
  });

  it("el alfabeto tiene 30 símbolos distintos y excluye los que se confunden", () => {
    assert.equal(CODIGO_ALFABETO.length, 30);
    assert.equal(new Set(CODIGO_ALFABETO).size, 30);
    for (const confuso of ["0", "O", "1", "I", "L", "U"]) {
      assert.ok(!CODIGO_ALFABETO.includes(confuso), `incluye ${confuso}`);
    }
  });

  it("20.000 códigos seguidos son todos distintos", () => {
    const codigos = new Set();
    for (let i = 0; i < 20_000; i++) codigos.add(generarCodigoCliente());
    assert.equal(codigos.size, 20_000);
  });

  it("no es secuencial ni predecible: cualquier posición recorre todo el alfabeto", () => {
    const vistos = Array.from(
      { length: CODIGO_LONGITUD_ALEATORIA },
      () => new Set()
    );
    for (let i = 0; i < 2_000; i++) {
      const sufijo = generarCodigoCliente().slice(CODIGO_PREFIJO.length);
      [...sufijo].forEach((caracter, posicion) => vistos[posicion].add(caracter));
    }
    for (const [posicion, conjunto] of vistos.entries()) {
      assert.equal(
        conjunto.size,
        30,
        `la posición ${posicion} no recorrió el alfabeto`
      );
    }
  });

  it("reparte los símbolos de forma uniforme (sin sesgo apreciable)", () => {
    const cuenta = new Map([...CODIGO_ALFABETO].map((c) => [c, 0]));
    const muestras = 3_000; // 30.000 caracteres: ~1.000 por símbolo, desviación ~31
    for (let i = 0; i < muestras; i++) {
      for (const c of generarCodigoCliente().slice(CODIGO_PREFIJO.length)) {
        cuenta.set(c, cuenta.get(c) + 1);
      }
    }
    for (const [simbolo, veces] of cuenta) {
      assert.ok(veces > 800 && veces < 1200, `«${simbolo}» salió ${veces} veces`);
    }
  });

  it("convierte cada número aleatorio en el símbolo que le toca, pidiendo siempre 0..29", () => {
    const pedidos = [];
    let siguiente = 0;
    const entero = (maximo) => {
      pedidos.push(maximo);
      return siguiente++ % maximo;
    };

    const codigo = generarCodigoCliente(entero);

    assert.deepEqual(pedidos, Array(10).fill(30));
    assert.equal(codigo, `FG${CODIGO_ALFABETO.slice(0, 10)}`);
  });

  it("guardia: la fuente usa crypto.randomInt y nunca Math.random", () => {
    const fuente = readFileSync(
      new URL("../src/utils/codigoCliente.js", import.meta.url),
      "utf8"
    );
    assert.match(fuente, /import \{ randomInt \} from "node:crypto"/);
    // Se busca la LLAMADA: el comentario de la fuente sí menciona Math.random para explicar por qué no se usa.
    assert.ok(!/Math\.random\s*\(/.test(fuente), "no debe llamar a Math.random()");
  });
});

describe("normalizarCodigoCliente", () => {
  it("lleva a la forma canónica: mayúsculas, sin guiones ni espacios", () => {
    const canonico = "FGK7M3P9XQ2R";
    for (const escrito of [
      "FGK7M3P9XQ2R",
      "fgk7m3p9xq2r",
      "FG-K7M3P-9XQ2R",
      "fg-k7m3p-9xq2r",
      "  FG K7M3P 9XQ2R  ",
      "fg_k7m3p.9xq2r",
    ]) {
      assert.equal(
        normalizarCodigoCliente(escrito),
        canonico,
        JSON.stringify(escrito)
      );
    }
  });

  it("deja intacto lo que no es texto (que lo rechace la validación)", () => {
    for (const valor of [null, undefined, 123, {}, ["FG"]]) {
      assert.equal(normalizarCodigoCliente(valor), valor);
    }
  });

  it("formatear y normalizar son inversos", () => {
    const codigo = generarCodigoCliente();
    const bonito = formatearCodigoCliente(codigo);
    assert.match(bonito, /^FG-[A-Z0-9]{5}-[A-Z0-9]{5}$/);
    assert.equal(normalizarCodigoCliente(bonito), codigo);
    assert.equal(formatearCodigoCliente("FGK7M3P9XQ2R"), "FG-K7M3P-9XQ2R");
  });
});

describe("esCodigoClienteValido", () => {
  it("solo acepta la forma canónica", () => {
    assert.equal(esCodigoClienteValido("FGK7M3P9XQ2R"), true);

    const invalidos = [
      "fgk7m3p9xq2r", // minúsculas
      "FG-K7M3P-9XQ2R", // con guiones: se normaliza antes de validar
      "FGK7M3P9XQ2", // corto
      "FGK7M3P9XQ2RR", // largo
      "XXK7M3P9XQ2R", // otro prefijo
      "FG00000000OO", // símbolos ambiguos
      "FG11111111LL",
      "FGUUUUUUUUUU",
      "",
      null,
      undefined,
      12345678901,
    ];
    for (const valor of invalidos) {
      assert.equal(esCodigoClienteValido(valor), false, String(valor));
    }
  });
});
