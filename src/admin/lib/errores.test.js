import { describe, expect, it } from "vitest";
import { CODIGOS_DE_SITUACION_CAMBIADA, describirError } from "@/admin/lib/errores";
import { ApiError } from "@/lib/api";

describe("describirError", () => {
  it("usa el mensaje de la API y reparte los detalles por campo", () => {
    const error = new ApiError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: "Los datos enviados no son válidos.",
      details: [
        { campo: "documento", mensaje: "El documento es obligatorio." },
        { campo: "email", mensaje: "El correo electrónico no es válido." },
        { campo: "email", mensaje: "Otro mensaje del mismo campo." },
      ],
    });
    expect(describirError(error)).toEqual({
      mensaje: "Los datos enviados no son válidos.",
      campos: {
        documento: "El documento es obligatorio.",
        email: "El correo electrónico no es válido.", // gana el primero
      },
      codigo: "VALIDATION_ERROR",
    });
  });

  it("descarta detalles mal formados en vez de romper", () => {
    const error = new ApiError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: "No válido.",
      details: [
        null,
        {},
        { campo: 3, mensaje: "x" },
        { campo: "nombre" },
        { campo: "nombre", mensaje: "Bien." },
      ],
    });
    expect(describirError(error).campos).toEqual({ nombre: "Bien." });
  });

  it("un error que no es de la API da un mensaje genérico, sin detalles técnicos", () => {
    for (const raro of [
      new Error("TypeError: x is undefined at línea 3"),
      "texto",
      null,
      undefined,
      42,
    ]) {
      const resultado = describirError(raro);
      expect(resultado.mensaje).toBe(
        "Ocurrió un error inesperado. Inténtalo de nuevo."
      );
      expect(resultado.campos).toEqual({});
    }
  });

  it("un límite de solicitudes dice cuánto esperar, si el servidor lo informó", () => {
    const error = new ApiError({
      status: 429,
      code: "RATE_LIMITED",
      message: "Demasiadas solicitudes.",
      retryAfter: 90,
    });
    expect(describirError(error).mensaje).toBe(
      "Demasiadas solicitudes. Vuelve a intentarlo en 90 segundos."
    );
  });

  it("los errores de red y de tiempo traen su propio mensaje en español", () => {
    const red = new ApiError({
      code: "NETWORK_ERROR",
      message: "No se pudo conectar con el servidor.",
    });
    expect(describirError(red).mensaje).toBe(
      "No se pudo conectar con el servidor."
    );
  });
});

describe("CODIGOS_DE_SITUACION_CAMBIADA", () => {
  it("son los errores tras los cuales conviene actualizar la vista previa", () => {
    expect([...CODIGOS_DE_SITUACION_CAMBIADA].sort()).toEqual([
      "MEMBERSHIP_CONFLICT",
      "MEMBERSHIP_OVERLAP",
      "RENEWAL_OUTDATED",
    ]);
  });
});
