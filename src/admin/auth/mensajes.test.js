import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { MENSAJE_CREDENCIALES, describirErrorDeLogin } from "./mensajes";

const error = (propiedades) =>
  new ApiError({ message: "texto interno del servidor", ...propiedades });

describe("describirErrorDeLogin", () => {
  it("credenciales inválidas: siempre el mismo mensaje, sin pistas", () => {
    const { mensaje, campos } = describirErrorDeLogin(
      error({ status: 401, code: "INVALID_CREDENTIALS" })
    );
    expect(mensaje).toBe(MENSAJE_CREDENCIALES);
    expect(mensaje).toBe("Correo o contraseña incorrectos.");
    expect(campos).toEqual({});
  });

  it("no usa el texto del servidor: el mensaje sale del código estable", () => {
    const { mensaje } = describirErrorDeLogin(
      error({
        status: 401,
        code: "INVALID_CREDENTIALS",
        message: "La cuenta fantasma@x.test no existe",
      })
    );
    expect(mensaje).not.toContain("fantasma");
  });

  it("demasiados intentos: indica cuánto esperar, en minutos o de forma aproximada", () => {
    const con = (retryAfter) =>
      describirErrorDeLogin(
        error({ status: 429, code: "RATE_LIMITED", retryAfter })
      ).mensaje;

    expect(con(900)).toBe(
      "Demasiados intentos. Vuelve a intentarlo en 15 minutos."
    );
    expect(con(60)).toBe("Demasiados intentos. Vuelve a intentarlo en 1 minuto.");
    expect(con(61)).toBe("Demasiados intentos. Vuelve a intentarlo en 2 minutos.");
    expect(con(20)).toBe(
      "Demasiados intentos. Vuelve a intentarlo en unos segundos."
    );
    expect(con(undefined)).toBe(
      "Demasiados intentos. Vuelve a intentarlo en unos minutos."
    );
  });

  it("fallos de red, tiempo, configuración, base de datos y respuesta rara tienen su mensaje", () => {
    const mensajes = {
      NETWORK_ERROR: /No se pudo conectar con el servidor/,
      TIMEOUT: /tardó demasiado/,
      DATABASE_UNAVAILABLE: /no está disponible por el momento/,
      CONFIG_ERROR: /no está configurada/,
      INVALID_RESPONSE: /respondió de forma inesperada/,
    };
    for (const [code, patron] of Object.entries(mensajes)) {
      expect(describirErrorDeLogin(error({ code })).mensaje, code).toMatch(patron);
    }
  });

  it("errores de validación del servidor: se asocian al campo que corresponda", () => {
    const { mensaje, campos } = describirErrorDeLogin(
      error({
        status: 422,
        code: "VALIDATION_ERROR",
        details: [
          { campo: "email", mensaje: "texto del servidor" },
          { campo: "password", mensaje: "otro texto" },
          { campo: "rol", mensaje: "no aplica" },
        ],
      })
    );
    expect(campos).toEqual({
      email: "Revisa el correo electrónico.",
      password: "Revisa la contraseña.",
    });
    expect(mensaje).toBe("");
  });

  it("un 422 sin campos reconocibles da un aviso general", () => {
    for (const details of [
      undefined,
      [],
      [{ campo: "cuerpo" }],
      "no-es-un-arreglo",
      [null],
    ]) {
      const { mensaje, campos } = describirErrorDeLogin(
        error({ status: 422, code: "VALIDATION_ERROR", details })
      );
      expect(mensaje).toBe("Revisa los datos ingresados.");
      expect(campos).toEqual({});
    }
  });

  it("un 5xx desconocido: mensaje de problema del servidor; un código desconocido: genérico", () => {
    expect(
      describirErrorDeLogin(error({ status: 500, code: "INTERNAL_ERROR" })).mensaje
    ).toBe("El servidor tuvo un problema. Inténtalo de nuevo en unos minutos.");
    expect(
      describirErrorDeLogin(error({ status: 418, code: "RARO" })).mensaje
    ).toBe("No se pudo iniciar sesión. Inténtalo de nuevo.");
  });

  it("tolera lo que no es un ApiError", () => {
    for (const raro of [undefined, null, "texto", 42, {}, new Error("x")]) {
      expect(describirErrorDeLogin(raro).mensaje).toBe(
        "No se pudo iniciar sesión. Inténtalo de nuevo."
      );
    }
  });
});
