import assert from "node:assert/strict";
import { describe, it } from "node:test";
import bcrypt from "bcryptjs";
import {
  BCRYPT_COST,
  hashPassword,
  verifyPassword,
} from "../src/services/password.service.js";
import { esHashBcryptValido } from "../src/validators/admin.validator.js";
import { COSTE_RAPIDO, passwordAleatoria } from "./auth.helpers.js";

describe("hashPassword", () => {
  it("genera un hash bcrypt válido que el modelo Admin acepta y que no contiene la contraseña", async () => {
    const password = passwordAleatoria();
    const hash = await hashPassword(password, { cost: COSTE_RAPIDO });

    assert.ok(esHashBcryptValido(hash), hash);
    assert.match(hash, /^\$2[ab]\$04\$/);
    assert.ok(!hash.includes(password));
  });

  it("usa un coste de 10 por defecto (equilibrio entre seguridad y Render Free)", async () => {
    assert.equal(BCRYPT_COST, 10);
    const hash = await hashPassword(passwordAleatoria());
    assert.match(hash, /^\$2[ab]\$10\$/);
  });

  it("cada hash lleva su propia sal: la misma contraseña da hashes distintos", async () => {
    const password = passwordAleatoria();
    const [a, b] = await Promise.all([
      hashPassword(password, { cost: COSTE_RAPIDO }),
      hashPassword(password, { cost: COSTE_RAPIDO }),
    ]);
    assert.notEqual(a, b);
    assert.equal(await verifyPassword(password, a), true);
    assert.equal(await verifyPassword(password, b), true);
  });

  it("rechaza más de 72 bytes en lugar de truncar en silencio, y no repite la contraseña", async () => {
    const demasiado = `${"x".repeat(72)}-valor-secreto`;
    await assert.rejects(hashPassword(demasiado, { cost: COSTE_RAPIDO }), (err) => {
      assert.ok(err instanceof RangeError);
      assert.ok(!err.message.includes("valor-secreto"));
      return true;
    });
    // 37 «ñ» son 37 caracteres pero 74 bytes.
    await assert.rejects(
      hashPassword("ñ".repeat(37), { cost: COSTE_RAPIDO }),
      RangeError
    );
    await assert.rejects(
      hashPassword(undefined, { cost: COSTE_RAPIDO }),
      RangeError
    );
  });
});

describe("verifyPassword", () => {
  it("acepta la contraseña correcta y rechaza cualquier otra", async () => {
    const password = passwordAleatoria();
    const hash = await hashPassword(password, { cost: COSTE_RAPIDO });

    assert.equal(await verifyPassword(password, hash), true);
    assert.equal(await verifyPassword(`${password}x`, hash), false);
    assert.equal(await verifyPassword(password.slice(1), hash), false);
    assert.equal(await verifyPassword(password.toUpperCase(), hash), false);
    assert.equal(await verifyPassword(` ${password}`, hash), false); // los espacios cuentan
  });

  it("NO deja que bcrypt trunque: 73 bytes no equivalen a los 72 primeros", async () => {
    const base = "a1".repeat(36); // 72 bytes
    const hash = await hashPassword(base, { cost: COSTE_RAPIDO });

    // Demostración de por qué existe la guarda: bcrypt, por sí solo, ignora lo que pase de 72 bytes.
    assert.equal(await bcrypt.compare(`${base}-cualquier-cosa`, hash), true);

    assert.equal(await verifyPassword(base, hash), true);
    assert.equal(await verifyPassword(`${base}-cualquier-cosa`, hash), false);
  });

  it("trata igual el mismo texto Unicode escrito de dos formas (NFKC)", async () => {
    const compuesta = `contraseña-${passwordAleatoria()}-é`;
    const descompuesta = compuesta.normalize("NFD");
    assert.notEqual(compuesta, descompuesta);

    const hash = await hashPassword(compuesta, { cost: COSTE_RAPIDO });
    assert.equal(await verifyPassword(descompuesta, hash), true);
  });

  it("trata igual los caracteres de compatibilidad (NFKC): «ﬁ» y «fi», «Ａ» y «A»", async () => {
    const base = passwordAleatoria();
    const hash = await hashPassword(`ﬁnal-Ａ-${base}`, { cost: COSTE_RAPIDO });

    assert.equal(await verifyPassword(`final-A-${base}`, hash), true);
    assert.equal(await verifyPassword(`final-B-${base}`, hash), false);
  });

  it("nunca lanza: un hash malformado, un coste ilegal o un tipo raro es simplemente «no»", async () => {
    const password = passwordAleatoria();
    const hashes = [
      "",
      "no-es-un-hash",
      "$2b$10$corto",
      `$2b$99$${"a".repeat(53)}`, // coste ilegal: bcryptjs lanzaría
      `$2b$10$${"!".repeat(53)}`,
      `$9z$10$${"a".repeat(53)}`,
      null,
      undefined,
      12345,
      {},
      [],
    ];
    for (const hash of hashes) {
      assert.equal(await verifyPassword(password, hash), false, String(hash));
    }
    for (const raro of [undefined, null, 123, {}, ["x"], Buffer.from("x")]) {
      const hash = await hashPassword(password, { cost: COSTE_RAPIDO });
      assert.equal(await verifyPassword(raro, hash), false);
    }
  });

  it("una contraseña vacía no coincide con el hash de otra", async () => {
    const hash = await hashPassword(passwordAleatoria(), { cost: COSTE_RAPIDO });
    assert.equal(await verifyPassword("", hash), false);
  });
});
