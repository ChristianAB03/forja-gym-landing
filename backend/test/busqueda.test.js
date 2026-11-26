import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  coincideConBusqueda,
  escaparRegex,
  filtroDeBusqueda,
  interpretarBusqueda,
  normalizarParaBusqueda,
} from "../src/utils/busqueda.js";

describe("normalizarParaBusqueda", () => {
  it("quita tildes y mayúsculas, convierte los signos en espacios y junta los espacios", () => {
    assert.equal(
      normalizarParaBusqueda("  José   PÉREZ-O'Brien "),
      "jose perez o brien"
    );
    assert.equal(normalizarParaBusqueda("Muñoz"), "munoz"); // la ñ se busca como n
    assert.equal(normalizarParaBusqueda("Álvaro Gómez"), "alvaro gomez");
    assert.equal(normalizarParaBusqueda("MARÍA-JOSÉ"), "maria jose");
    assert.equal(normalizarParaBusqueda("1.012.345.678"), "1 012 345 678");
  });

  it("lo que no es texto da vacío, y los signos solos también", () => {
    for (const raro of [null, undefined, 42, {}, [], true])
      assert.equal(normalizarParaBusqueda(raro), "");
    for (const signos of ["", "   ", "---", ".*", "$^()[]{}|\\"])
      assert.equal(normalizarParaBusqueda(signos), "");
  });

  it("es idempotente: normalizar dos veces da lo mismo", () => {
    for (const texto of [
      "José Pérez",
      "  Ana   María ",
      "O'Brien-Smith",
      "Ñandú",
    ]) {
      const una = normalizarParaBusqueda(texto);
      assert.equal(normalizarParaBusqueda(una), una);
    }
  });
});

describe("interpretarBusqueda", () => {
  it("separa palabras del nombre y arma el documento y el código con A-Z y 0-9", () => {
    assert.deepEqual(interpretarBusqueda("fg-k7m3p"), {
      palabras: ["fg", "k7m3p"],
      documento: "FGK7M3P",
      codigo: "FGK7M3P",
    });
    assert.deepEqual(interpretarBusqueda("José Pérez"), {
      palabras: ["jose", "perez"],
      documento: "JOSEPEREZ",
      codigo: "JOSEPEREZ",
    });
  });

  it("el documento exige 3 caracteres y el código 4 (todos los códigos empiezan por «FG»)", () => {
    assert.equal(interpretarBusqueda("ab")?.documento, null);
    assert.equal(interpretarBusqueda("abc")?.documento, "ABC");
    assert.equal(interpretarBusqueda("abc")?.codigo, null);
    assert.equal(interpretarBusqueda("abcd")?.codigo, "ABCD");
    assert.equal(
      interpretarBusqueda("fg")?.codigo,
      null,
      "«fg» solo no puede listar a todos los clientes"
    );
  });

  it("limita a 5 palabras", () => {
    assert.equal(interpretarBusqueda("a b c d e f g h").palabras.length, 5);
  });

  it("sin nada que buscar (vacío, solo signos, no texto) devuelve null: no filtra", () => {
    for (const nada of ["", "   ", "---", ".*", null, undefined, 7, {}]) {
      assert.equal(interpretarBusqueda(nada), null, JSON.stringify(nada));
    }
  });
});

describe("filtroDeBusqueda", () => {
  it("sin búsqueda no hay filtro", () => {
    assert.equal(filtroDeBusqueda(null), null);
  });

  it("una sola rama sale sin $or; varias salen en $or", () => {
    const soloNombre = filtroDeBusqueda({
      palabras: ["ana"],
      documento: null,
      codigo: null,
    });
    assert.deepEqual(Object.keys(soloNombre), ["$and"]);
    assert.equal(soloNombre.$and.length, 1);
    assert.ok(soloNombre.$and[0].nombreBusqueda instanceof RegExp);

    const todas = filtroDeBusqueda(interpretarBusqueda("fg-k7m3p"));
    assert.deepEqual(Object.keys(todas), ["$or"]);
    assert.equal(todas.$or.length, 3);
  });

  it("el documento y el código se buscan por PREFIJO y el nombre por «contiene»", () => {
    const filtro = filtroDeBusqueda({
      palabras: ["ana"],
      documento: "1012",
      codigo: "FGK7",
    });
    const [porNombre, porDocumento, porCodigo] = filtro.$or;
    assert.equal(porNombre.$and[0].nombreBusqueda.source, "ana");
    assert.equal(porDocumento.documento.source, "^1012");
    assert.equal(porCodigo.codigoCliente.source, "^FGK7");
  });

  it("se puede aplicar a un cliente anidado (agregación) con un prefijo", () => {
    const filtro = filtroDeBusqueda(
      { palabras: ["ana"], documento: "1012", codigo: null },
      { prefijo: "cliente." }
    );
    assert.deepEqual(Object.keys(filtro.$or[0].$and[0]), [
      "cliente.nombreBusqueda",
    ]);
    assert.deepEqual(Object.keys(filtro.$or[1]), ["cliente.documento"]);
  });

  it("escapa los caracteres de expresión regular aunque lleguen hasta aquí: nada actúa como patrón", () => {
    const filtro = filtroDeBusqueda({
      palabras: ["a.b", "(x)+"],
      documento: "A.*",
      codigo: null,
    });
    const [porNombre, porDocumento] = filtro.$or;
    assert.deepEqual(
      porNombre.$and.map((c) => c.nombreBusqueda.source),
      ["a\\.b", "\\(x\\)\\+"]
    );
    assert.equal(porDocumento.documento.source, "^A\\.\\*");
    // Y se comportan como texto literal:
    assert.equal(porNombre.$and[0].nombreBusqueda.test("a.b"), true);
    assert.equal(porNombre.$and[0].nombreBusqueda.test("axb"), false);
  });

  it("escaparRegex neutraliza cada carácter especial", () => {
    const especiales = ".*+?^${}()|[]\\";
    for (const caracter of especiales) {
      assert.equal(
        new RegExp(`^${escaparRegex(caracter)}$`).test(caracter),
        true,
        caracter
      );
    }
    assert.equal(new RegExp(escaparRegex(".*")).test("abc"), false);
  });
});

describe("coincideConBusqueda y filtroDeBusqueda dicen lo mismo (la réplica en memoria y MongoDB)", () => {
  const clientes = [
    {
      nombre: "José Pérez",
      documento: "1012345678",
      codigoCliente: "FGK7M3P9XQ2R",
    },
    { nombre: "Ana Muñoz", documento: "52001234", codigoCliente: "FGAAAAAAAAAA" },
    {
      nombre: "Álvaro Gómez",
      documento: "AB123456",
      codigoCliente: "FGBBBBBBBBBB",
    },
    {
      nombre: "Zoe Ramírez",
      documento: "1012999000",
      codigoCliente: "FGZZZZZZZZZZ",
    },
    {
      nombre: "O'Brien Smith",
      documento: "XY987654",
      codigoCliente: "FGM7M3P9XQ2R",
    },
  ].map((c) => ({ ...c, nombreBusqueda: normalizarParaBusqueda(c.nombre) }));

  /** Evalúa en JS el filtro de MongoDB que genera filtroDeBusqueda (solo $or, $and y regex). */
  function evaluar(filtro, cliente) {
    if (filtro === null) return true;
    return Object.entries(filtro).every(([clave, valor]) => {
      if (clave === "$or") return valor.some((rama) => evaluar(rama, cliente));
      if (clave === "$and") return valor.every((rama) => evaluar(rama, cliente));
      return valor.test(String(cliente[clave] ?? ""));
    });
  }

  it("para muchas búsquedas, ambos criterios eligen exactamente a los mismos clientes", () => {
    const consultas = [
      "jose",
      "JOSÉ PEREZ",
      "perez jose",
      "munoz",
      "alvaro",
      "omez",
      "1012",
      "1.012.345.678",
      "ab-123",
      "fg-k7m",
      "fgaaaa",
      "fgzz",
      "obrien",
      "o'brien",
      "brien smith",
      "x",
      "xy9",
      "zoe",
      "ana z",
      "nadie",
      "---",
      "",
      "   ",
      "fg",
      "5200",
      "ab",
      "123456",
      "m7m3p",
    ];
    for (const consulta of consultas) {
      const busqueda = interpretarBusqueda(consulta);
      const filtro = filtroDeBusqueda(busqueda);
      for (const cliente of clientes) {
        assert.equal(
          evaluar(filtro, cliente),
          coincideConBusqueda(busqueda, cliente),
          `«${consulta}» con ${cliente.nombre}`
        );
      }
    }
  });
});
