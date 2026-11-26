import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  abreviarNombre,
  presentarConsultaPublica,
  valorDeRenovacion,
} from "../src/presenters/consultaPublica.presenter.js";

const AHORA = new Date("2027-03-10T15:00:00Z"); // 10:00 del 10 de marzo en Bogotá

describe("abreviarNombre: primer nombre e inicial del primer apellido", () => {
  it("convierte el nombre completo en «Nombre I.»", () => {
    const casos = [
      ["Juan Pérez", "Juan P."],
      ["Juan Pérez Gómez", "Juan P."],
      ["Juan Carlos Pérez Gómez", "Juan P."],
      ["Luis Fernando Mora Ríos", "Luis M."],
      ["Álvaro Núñez", "Álvaro N."],
      ["Ñandú Ñúñez", "Ñandú Ñ."],
      ["Jean-Pierre Dubois", "Jean-Pierre D."],
      ["O'Brien Murphy", "O'Brien M."],
      ["J. Pérez", "J. P."],
    ];
    for (const [entrada, esperado] of casos) {
      assert.equal(abreviarNombre(entrada), esperado, entrada);
    }
  });

  it("un nombre de una sola palabra se muestra tal cual", () => {
    assert.equal(abreviarNombre("Madonna"), "Madonna");
    assert.equal(abreviarNombre("  Ana  "), "Ana");
  });

  it("pasa a «Nombre» lo que venía todo en mayúsculas o todo en minúsculas, y respeta lo mezclado", () => {
    assert.equal(abreviarNombre("JUAN PÉREZ GÓMEZ"), "Juan P.");
    assert.equal(abreviarNombre("juan pérez gómez"), "Juan P.");
    assert.equal(abreviarNombre("McDonald Rojas"), "McDonald R.");
    assert.equal(abreviarNombre("ÁLVARO NÚÑEZ"), "Álvaro N.");
  });

  it("las partículas de un apellido («de», «del», «de la»…) no cuentan: la inicial es la del apellido", () => {
    assert.equal(abreviarNombre("Juan de la Cruz"), "Juan C.");
    assert.equal(abreviarNombre("Ana de la Cruz Pérez"), "Ana C.");
    assert.equal(abreviarNombre("Juan Carlos de los Ríos"), "Juan R.");
    assert.equal(abreviarNombre("Marta del Valle"), "Marta V.");
    assert.equal(abreviarNombre("Pedro van der Berg"), "Pedro B.");
  });

  it("LIMITACIÓN documentada: con tres palabras se toma la segunda como primer apellido", () => {
    // «Ana María Pérez» tiene dos nombres, pero el sistema solo guarda un campo
    // «nombre» y no puede distinguirlo de «Juan Pérez Gómez».
    assert.equal(abreviarNombre("Ana María Pérez"), "Ana M.");
    assert.equal(abreviarNombre("Juan Pérez Gómez"), "Juan P.");
  });

  it("ignora los espacios de más y lo que no sean palabras", () => {
    assert.equal(abreviarNombre("  Juan    Pérez  "), "Juan P.");
    assert.equal(abreviarNombre("Juan . Pérez"), "Juan P.");
  });

  it("lo que no es un nombre da texto vacío, nunca un error", () => {
    for (const vacio of ["", "   ", null, undefined, "123", "...", "-- --"]) {
      assert.equal(abreviarNombre(vacio), "", String(vacio));
    }
  });

  it("jamás deja salir más que el primer nombre y UNA inicial: ni segundo nombre ni apellidos", () => {
    const nombres = [
      "Juan Carlos Pérez Gómez",
      "María Fernanda Rodríguez de la Torre",
      "Ana María Pérez",
      "Luis Alberto Mora",
      "Jean-Pierre Dubois Martin",
    ];
    for (const nombre of nombres) {
      const [primero, ...resto] = nombre.split(" ");
      const abreviado = abreviarNombre(nombre);
      assert.match(abreviado, new RegExp(`^${primero} \\p{Lu}\\.$`, "u"), nombre);
      for (const palabra of resto) {
        if (palabra.length > 1) {
          assert.ok(
            !abreviado.includes(palabra),
            `«${abreviado}» incluye «${palabra}»`
          );
        }
      }
    }
  });
});

describe("valorDeRenovacion: la tarifa vigente de la modalidad", () => {
  it("con modalidad: la tarifa ACTUAL del catálogo, no el importe guardado en ese registro", () => {
    const casos = [
      ["mensual", 70000],
      ["semestral", 350000],
      ["anual", 700000],
    ];
    for (const [modalidad, valor] of casos) {
      // El importe guardado puede ser cualquiera (p. ej. el antiguo $420.000): no se usa.
      for (const guardado of [valor, 420000, 1, 999999]) {
        assert.equal(
          valorDeRenovacion({ modalidad, valorRenovacion: guardado }),
          valor,
          `${modalidad} guardado a ${guardado}`
        );
      }
    }
  });

  it("sin modalidad (mensualidad anterior): el valor guardado, si es un importe válido", () => {
    assert.equal(
      valorDeRenovacion({ modalidad: null, valorRenovacion: 85000 }),
      85000
    );
    assert.equal(valorDeRenovacion({ valorRenovacion: 1 }), 1);
  });

  it("sin modalidad y sin un importe válido: null (no se inventa ningún precio)", () => {
    for (const malo of [
      0,
      -1,
      1.5,
      NaN,
      Infinity,
      "85000",
      null,
      undefined,
      {},
      2e9,
    ]) {
      assert.equal(
        valorDeRenovacion({ modalidad: null, valorRenovacion: malo }),
        null,
        String(malo)
      );
    }
  });

  it("una «modalidad» que no es del catálogo se trata como anterior: nunca se busca una tarifa que no existe", () => {
    for (const rara of [
      "trimestral",
      "constructor",
      "__proto__",
      "toString",
      "",
      5,
    ]) {
      assert.equal(
        valorDeRenovacion({ modalidad: rara, valorRenovacion: 85000 }),
        85000,
        String(rara)
      );
      assert.equal(
        valorDeRenovacion({ modalidad: rara, valorRenovacion: 0 }),
        null
      );
    }
  });
});

describe("presentarConsultaPublica: la lista blanca", () => {
  const cliente = {
    id: "65f1a2b3c4d5e6f708192a3b",
    nombre: "Juan Carlos Pérez Gómez",
    activo: true,
    // Cualquier cosa de más que llegara del repositorio NO debe salir:
    documento: "1012345678",
    telefono: "3001234567",
    email: "juan@forja-prueba.test",
    codigoCliente: "FGK7M3P9XQ2R",
  };
  const mensualidad = {
    id: "65f1a2b3c4d5e6f708192a3c",
    clienteId: cliente.id,
    modalidad: "semestral",
    duracionMeses: 6,
    secuencia: 3,
    fechaInicio: "2027-02-01",
    fechaVencimiento: "2027-07-31",
    valor: 420000,
    valorRenovacion: 420000,
    createdAt: new Date("2027-02-01T00:00:00Z"),
    updatedAt: new Date("2027-02-01T00:00:00Z"),
  };

  it("construye la respuesta campo a campo y no deja pasar nada más", () => {
    const r = presentarConsultaPublica({ cliente, mensualidad, ahora: AHORA });

    assert.deepEqual(r, {
      cliente: { nombre: "Juan P." },
      mensualidad: {
        estado: "vigente",
        fechaVencimiento: "2027-07-31",
        diasRestantes: 143,
        modalidad: "semestral",
        modalidadNombre: "Semestral",
        valorRenovacion: 350000,
      },
    });
    const texto = JSON.stringify(r);
    for (const privado of [
      "1012345678",
      "3001234567",
      "juan@forja-prueba.test",
      "FGK7M3P9XQ2R",
      cliente.id,
      mensualidad.id,
      "Carlos",
      "Pérez",
      "420000",
      "secuencia",
    ]) {
      assert.ok(!texto.includes(privado), `salió «${privado}»`);
    }
  });

  it("el estado y los días salen de la fecha de Bogotá y de las reglas de la etapa 3", () => {
    const con = (fechaVencimiento, ahora = AHORA) =>
      presentarConsultaPublica({
        cliente,
        mensualidad: { ...mensualidad, fechaVencimiento },
        ahora,
      }).mensualidad;

    assert.deepEqual(
      [con("2027-03-16").estado, con("2027-03-16").diasRestantes],
      ["vigente", 6]
    );
    assert.deepEqual(
      [con("2027-03-15").estado, con("2027-03-15").diasRestantes],
      ["por_vencer", 5]
    );
    assert.deepEqual(
      [con("2027-03-10").estado, con("2027-03-10").diasRestantes],
      ["por_vencer", 0]
    );
    assert.deepEqual(
      [con("2027-03-09").estado, con("2027-03-09").diasRestantes],
      ["vencida", -1]
    );
    // 04:59:59Z del 11 es todavía el 10 en Bogotá; 05:00:00Z ya es el 11.
    assert.equal(
      con("2027-03-10", new Date("2027-03-11T04:59:59Z")).estado,
      "por_vencer"
    );
    assert.equal(
      con("2027-03-10", new Date("2027-03-11T05:00:00Z")).estado,
      "vencida"
    );
  });

  it("una mensualidad sin modalidad sale con modalidad y nombre en null", () => {
    const r = presentarConsultaPublica({
      cliente,
      mensualidad: { ...mensualidad, modalidad: null, valorRenovacion: 85000 },
      ahora: AHORA,
    });
    assert.deepEqual(
      [
        r.mensualidad.modalidad,
        r.mensualidad.modalidadNombre,
        r.mensualidad.valorRenovacion,
      ],
      [null, null, 85000]
    );
  });
});
