import { describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient } from "@/lib/api";
import {
  FORMATO_CEDULA,
  FORMATO_DIGITOS,
  clasificarErrorDeConsulta,
  consultarMensualidad,
  normalizarCedulaEscrita,
  normalizarDigitosEscritos,
} from "@/lib/consulta";
import {
  API,
  crearFetchFalso,
  respuestaError,
  respuestaJson,
} from "@/test/fakeApi";

const CEDULA = "9135792468";
const ENVIO = { cedula: CEDULA, ultimosDigitosTelefono: "4567" };
const RUTA = "POST /api/public/consulta-mensualidad";
const DATOS = {
  cliente: { nombre: "Juan P." },
  mensualidad: {
    estado: "vigente",
    fechaVencimiento: "2027-04-09",
    diasRestantes: 30,
    modalidad: "mensual",
    modalidadNombre: "Mensual",
    valorRenovacion: 70000,
  },
};

describe("normalizarCedulaEscrita y FORMATO_CEDULA", () => {
  it("quita puntos, guiones y espacios, y pasa a mayúsculas, como al guardar", () => {
    for (const escrita of [
      CEDULA,
      "9.135.792.468",
      "9 135 792 468",
      "9-135-792-468",
      "  9135792468  ",
    ]) {
      expect(normalizarCedulaEscrita(escrita)).toBe(CEDULA);
    }
    expect(normalizarCedulaEscrita("ab-123456")).toBe("AB123456");
    expect(normalizarCedulaEscrita("００１２３４５")).toBe("0012345");
    expect(normalizarCedulaEscrita("0012345678")).toBe("0012345678");
    expect(normalizarCedulaEscrita(null)).toBe("");
    expect(normalizarCedulaEscrita(undefined)).toBe("");
  });

  it("el formato es de 5 a 20 letras o números, sin símbolos", () => {
    for (const buena of [CEDULA, "12345", "AB123456", "9".repeat(20)]) {
      expect(FORMATO_CEDULA.test(buena)).toBe(true);
    }
    for (const mala of [
      "",
      "1234",
      "9".repeat(21),
      "10*12345",
      "10,123456",
      "10123456$",
    ]) {
      expect(FORMATO_CEDULA.test(mala)).toBe(false);
    }
  });
});

describe("los últimos 4 dígitos", () => {
  it("quita solo los espacios de alrededor (y normaliza cifras de ancho completo)", () => {
    expect(normalizarDigitosEscritos(" 0007 ")).toBe("0007");
    expect(normalizarDigitosEscritos("４５６７")).toBe("4567");
    expect(normalizarDigitosEscritos("45 67")).toBe("45 67");
    expect(normalizarDigitosEscritos(undefined)).toBe("");
  });

  it("exige exactamente 4 dígitos", () => {
    expect(FORMATO_DIGITOS.test("0007")).toBe(true);
    for (const mala of ["", "123", "12345", "45 67", "45a7", "3001234567"]) {
      expect(FORMATO_DIGITOS.test(mala)).toBe(false);
    }
  });
});

describe("consultarMensualidad", () => {
  function conRespuesta(respuesta) {
    const { fetch, llamadas } = crearFetchFalso({ [RUTA]: respuesta });
    const api = createApiClient({ baseUrl: API, fetchImpl: fetch });
    return { api, llamadas, fetch };
  }

  it("envía los datos en el CUERPO de un POST, nunca en la URL, y devuelve la respuesta", async () => {
    const { api, llamadas } = conRespuesta(
      respuestaJson({ success: true, message: "Consulta realizada.", data: DATOS })
    );

    const datos = await consultarMensualidad(ENVIO, { api });

    expect(datos).toEqual(DATOS);
    expect(llamadas).toHaveLength(1);
    const [llamada] = llamadas;
    expect(llamada.method).toBe("POST");
    expect(llamada.url).toBe(`${API}/api/public/consulta-mensualidad`);
    expect(llamada.search).toBe("");
    expect(llamada.url).not.toContain(CEDULA);
    expect(llamada.url).not.toContain("4567");
    expect(llamada.body).toEqual(ENVIO); // los dos datos y nada más
    expect(llamada.headers["Content-Type"]).toBe("application/json");
  });

  it("no lleva sesión ni cookies, ni se guarda en el navegador", async () => {
    const { api, llamadas } = conRespuesta(
      respuestaJson({ success: true, message: "ok", data: DATOS })
    );

    await consultarMensualidad(ENVIO, { api });

    const [llamada] = llamadas;
    expect(llamada.headers.Authorization).toBeUndefined();
    expect(llamada.opciones.credentials).toBe("omit");
    expect(llamada.opciones.cache).toBe("no-store");
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("no escribe nada en la consola (la cédula no debe quedar en ningún registro)", async () => {
    const espias = ["log", "info", "warn", "error", "debug"].map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {})
    );
    const { api } = conRespuesta(
      respuestaError(404, "LOOKUP_NOT_FOUND", "No encontramos…")
    );

    await expect(consultarMensualidad(ENVIO, { api })).rejects.toBeInstanceOf(
      ApiError
    );

    for (const espia of espias) expect(espia).not.toHaveBeenCalled();
  });

  it("pasa la señal de cancelación al fetch", async () => {
    const { api, llamadas } = conRespuesta(
      respuestaJson({ success: true, message: "ok", data: DATOS })
    );
    const control = new AbortController();

    await consultarMensualidad(ENVIO, { api, signal: control.signal });

    expect(llamadas[0].opciones.signal).toBeInstanceOf(AbortSignal);
  });

  it("un fallo del servidor llega como ApiError con su estado y su código", async () => {
    const { api } = conRespuesta(
      respuestaError(404, "LOOKUP_NOT_FOUND", "No encontramos información…")
    );

    const error = await consultarMensualidad(ENVIO, { api }).catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect([error.status, error.code]).toEqual([404, "LOOKUP_NOT_FOUND"]);
  });

  it("sin VITE_API_URL configurada falla con un error de configuración, sin llamar a la red", async () => {
    const fetch = vi.fn();
    // `null` y no `undefined`: con `undefined` el cliente usaría la VITE_API_URL del entorno.
    const api = createApiClient({ baseUrl: null, fetchImpl: fetch });

    const error = await consultarMensualidad(ENVIO, { api }).catch((e) => e);

    expect(error.code).toBe("CONFIG_ERROR");
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("clasificarErrorDeConsulta", () => {
  const api = (status, code, extra = {}) =>
    new ApiError({ status, code, message: "mensaje del servidor", ...extra });

  it("una cédula sin información (no registrada, inactivo o sin mensualidades) es «sin_resultado»", () => {
    expect(clasificarErrorDeConsulta(api(404, "LOOKUP_NOT_FOUND"))).toEqual({
      tipo: "sin_resultado",
    });
  });

  it("un 404 que NO es el de la consulta (ruta inexistente: API mal configurada) es un error general", () => {
    expect(clasificarErrorDeConsulta(api(404, "NOT_FOUND")).tipo).toBe("error");
  });

  it("un formato inválido es «formato», con los campos que lo causaron", () => {
    expect(clasificarErrorDeConsulta(api(422, "VALIDATION_ERROR"))).toEqual({
      tipo: "formato",
      campos: [],
    });
    expect(
      clasificarErrorDeConsulta(
        api(422, "VALIDATION_ERROR", {
          details: [{ campo: "ultimosDigitosTelefono", mensaje: "x" }],
        })
      ).campos
    ).toEqual(["ultimosDigitosTelefono"]);
  });

  it("el límite de consultas es «limite», con los segundos de espera y el aviso del servidor", () => {
    expect(
      clasificarErrorDeConsulta(api(429, "RATE_LIMITED", { retryAfter: 840 }))
    ).toEqual({ tipo: "limite", segundos: 840, mensaje: "mensaje del servidor" });
  });

  it("un 429 que no es del límite del backend no repite su texto", () => {
    const f = clasificarErrorDeConsulta(api(429, "RATE_LIMITED_OTRO"));
    expect(f.tipo).toBe("limite");
    expect(f.mensaje).toBeUndefined();
    expect(f.segundos).toBeUndefined();
  });

  it("sin base de datos, sin configuración o con un 503 es «no_disponible»", () => {
    expect(clasificarErrorDeConsulta(api(503, "DATABASE_UNAVAILABLE")).tipo).toBe(
      "no_disponible"
    );
    expect(clasificarErrorDeConsulta(api(503, "SERVICE_UNAVAILABLE")).tipo).toBe(
      "no_disponible"
    );
    expect(clasificarErrorDeConsulta(api(0, "CONFIG_ERROR")).tipo).toBe(
      "no_disponible"
    );
  });

  it("sin respuesta de la red o por tiempo agotado es «sin_conexion»", () => {
    expect(clasificarErrorDeConsulta(api(0, "NETWORK_ERROR")).tipo).toBe(
      "sin_conexion"
    );
    expect(clasificarErrorDeConsulta(api(0, "TIMEOUT")).tipo).toBe("sin_conexion");
  });

  it("cualquier otra cosa es «error»: un 500, una respuesta rara o un fallo que ni es de la API", () => {
    expect(clasificarErrorDeConsulta(api(500, "INTERNAL_ERROR")).tipo).toBe(
      "error"
    );
    expect(clasificarErrorDeConsulta(api(0, "INVALID_RESPONSE")).tipo).toBe(
      "error"
    );
    expect(clasificarErrorDeConsulta(new TypeError("Failed to fetch")).tipo).toBe(
      "error"
    );
    expect(clasificarErrorDeConsulta(undefined).tipo).toBe("error");
    expect(clasificarErrorDeConsulta(null).tipo).toBe("error");
  });
});
