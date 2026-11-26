import { describe, expect, it } from "vitest";
import { validarCredenciales } from "./validar";

const ok = {
  email: "ana@forja-prueba.test",
  password: "una contraseña cualquiera",
};

describe("validarCredenciales", () => {
  it("acepta un correo y una contraseña con forma válida", () => {
    expect(validarCredenciales(ok)).toEqual({});
  });

  it("el correo se evalúa sin mayúsculas ni espacios laterales", () => {
    expect(
      validarCredenciales({ ...ok, email: "  ANA@Forja-Prueba.TEST " })
    ).toEqual({});
  });

  it("exige el correo y la contraseña, y avisa de los dos a la vez", () => {
    expect(validarCredenciales({ email: "", password: "" })).toEqual({
      email: "Ingresa tu correo electrónico.",
      password: "Ingresa tu contraseña.",
    });
    expect(validarCredenciales({ email: "   ", password: "x" }).email).toBe(
      "Ingresa tu correo electrónico."
    );
  });

  it("rechaza correos con formato inválido", () => {
    for (const email of [
      "sin-arroba",
      "a@b",
      "a@@b.co",
      "a b@c.co",
      "@b.co",
      "a@.co",
      "a@b..co",
      "ñ@b.co",
      "a@b.co,c@d.co",
      "x' OR '1'='1",
      `${"a".repeat(65)}@b.co`,
      `a@${"b".repeat(250)}.co`,
    ]) {
      expect(validarCredenciales({ ...ok, email }).email, email).toBe(
        "Escribe un correo válido, por ejemplo nombre@dominio.com."
      );
    }
  });

  it("la contraseña conserva sus espacios: los de los extremos cuentan", () => {
    expect(validarCredenciales({ ...ok, password: "  " })).toEqual({});
    expect(validarCredenciales({ ...ok, password: " x " })).toEqual({});
  });

  it("rechaza lo que supera 72 BYTES (bcrypt lo ignoraría), no 72 caracteres", () => {
    expect(validarCredenciales({ ...ok, password: "a".repeat(72) })).toEqual({});
    expect(validarCredenciales({ ...ok, password: "a".repeat(73) }).password).toBe(
      "La contraseña no es válida."
    );
    // «ñ» ocupa 2 bytes: 36 caben, 37 no.
    expect(validarCredenciales({ ...ok, password: "ñ".repeat(36) })).toEqual({});
    expect(validarCredenciales({ ...ok, password: "ñ".repeat(37) }).password).toBe(
      "La contraseña no es válida."
    );
  });
});
