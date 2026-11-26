import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { ADMIN_PRUEBA, cuerpoLogin, tokenAleatorio } from "@/test/fakeApi";
import {
  MARGEN_EXPIRACION_MS,
  crearAlmacenDeSesion,
  leerAdmin,
  leerSesion,
} from "./sesion";

const comoCuerpo = (admin) => ({ success: true, data: { admin } });

describe("leerAdmin", () => {
  it("devuelve solo id, nombre, correo y rol", () => {
    expect(leerAdmin(comoCuerpo(ADMIN_PRUEBA))).toEqual(ADMIN_PRUEBA);
  });

  it("descarta cualquier campo extra (hash, activo, marcas de tiempo…)", () => {
    const admin = leerAdmin(
      comoCuerpo({
        ...ADMIN_PRUEBA,
        passwordHash: "$2b$10$x",
        activo: true,
        __v: 3,
        token: "t",
      })
    );
    expect(Object.keys(admin).sort()).toEqual(["email", "id", "nombre", "rol"]);
  });

  it("rechaza con INVALID_RESPONSE un administrador incompleto o de tipos erróneos", () => {
    const malos = [
      undefined,
      null,
      {},
      [],
      "texto",
      42,
      { ...ADMIN_PRUEBA, id: undefined },
      { ...ADMIN_PRUEBA, nombre: "" },
      { ...ADMIN_PRUEBA, email: 5 },
      { ...ADMIN_PRUEBA, rol: null },
      { ...ADMIN_PRUEBA, rol: { toString: () => "admin" } },
    ];
    for (const admin of malos) {
      expect(() => leerAdmin(comoCuerpo(admin)), JSON.stringify(admin)).toThrow(
        ApiError
      );
      try {
        leerAdmin(comoCuerpo(admin));
      } catch (error) {
        expect(error.code).toBe("INVALID_RESPONSE");
      }
    }
    expect(() => leerAdmin(undefined)).toThrow(ApiError);
    expect(() => leerAdmin({ data: null })).toThrow(ApiError);
  });
});

describe("leerSesion", () => {
  const AHORA = 1_900_000_000_000;

  it("lee el token, el administrador y calcula la caducidad con la DURACIÓN, no con la fecha del servidor", () => {
    const token = tokenAleatorio();
    const cuerpo = cuerpoLogin({ token, expiresIn: 7200 });
    // La fecha del servidor va muy desfasada a propósito: se ignora.
    cuerpo.data.expiresAt = "2001-01-01T00:00:00.000Z";

    const sesion = leerSesion(cuerpo, AHORA);

    expect(sesion.token).toBe(token);
    expect(sesion.admin).toEqual(ADMIN_PRUEBA);
    expect(sesion.expiresAt).toBe(AHORA + 7200 * 1000 - MARGEN_EXPIRACION_MS);
  });

  it("cierra un poco ANTES que el servidor, y nunca antes de «ahora»", () => {
    expect(MARGEN_EXPIRACION_MS).toBeGreaterThan(0);
    expect(leerSesion(cuerpoLogin({ expiresIn: 3 }), AHORA).expiresAt).toBe(AHORA);
    expect(leerSesion(cuerpoLogin({ expiresIn: 60 }), AHORA).expiresAt).toBe(
      AHORA + 60_000 - MARGEN_EXPIRACION_MS
    );
  });

  it("rechaza respuestas sin token o con un token que no es texto", () => {
    for (const token of [undefined, null, "", 123, {}, ["a.b.c"], true]) {
      const cuerpo = cuerpoLogin();
      cuerpo.data.token = token;
      expect(() => leerSesion(cuerpo), JSON.stringify(token)).toThrow(ApiError);
    }
  });

  it("rechaza una duración ausente, no numérica, cero o negativa", () => {
    for (const expiresIn of [
      undefined,
      null,
      "7200",
      0,
      -1,
      NaN,
      Infinity,
      {},
      [7200],
    ]) {
      const cuerpo = cuerpoLogin();
      cuerpo.data.expiresIn = expiresIn;
      expect(() => leerSesion(cuerpo), String(expiresIn)).toThrow(ApiError);
    }
  });

  it("rechaza una respuesta vacía, de otro tipo o sin administrador válido", () => {
    for (const cuerpo of [
      undefined,
      null,
      {},
      [],
      "ok",
      { data: {} },
      { data: null },
    ]) {
      expect(() => leerSesion(cuerpo)).toThrow(ApiError);
    }
    const sinAdmin = cuerpoLogin();
    delete sinAdmin.data.admin;
    expect(() => leerSesion(sinAdmin)).toThrow(ApiError);
  });

  it("el error es INVALID_RESPONSE y no repite el token ni nada de la respuesta", () => {
    const token = tokenAleatorio();
    const cuerpo = cuerpoLogin({ token });
    cuerpo.data.expiresIn = "no-es-un-numero";

    try {
      leerSesion(cuerpo);
      throw new Error("debía lanzar");
    } catch (error) {
      expect(error.code).toBe("INVALID_RESPONSE");
      expect(
        `${error.message} ${JSON.stringify(error)} ${error.stack}`
      ).not.toContain(token);
    }
  });
});

describe("crearAlmacenDeSesion: dónde vive el token", () => {
  it("guarda, lee y olvida", () => {
    const almacen = crearAlmacenDeSesion();
    expect(almacen.leerToken()).toBeNull();
    expect(almacen.leerExpiracion()).toBe(0);

    almacen.guardar("token-de-prueba", 123);
    expect(almacen.leerToken()).toBe("token-de-prueba");
    expect(almacen.leerExpiracion()).toBe(123);

    almacen.olvidar();
    expect(almacen.leerToken()).toBeNull();
    expect(almacen.leerExpiracion()).toBe(0);
  });

  it("cada almacén es independiente", () => {
    const a = crearAlmacenDeSesion();
    const b = crearAlmacenDeSesion();
    a.guardar("solo-de-a", 1);
    expect(b.leerToken()).toBeNull();
  });

  it("el token NO se puede encontrar recorriendo, serializando ni imprimiendo el almacén", () => {
    const token = tokenAleatorio();
    const almacen = crearAlmacenDeSesion();
    almacen.guardar(token, 99);

    expect(Object.keys(almacen).sort()).toEqual([
      "guardar",
      "leerExpiracion",
      "leerToken",
      "olvidar",
    ]);
    expect(Object.getOwnPropertySymbols(almacen)).toEqual([]);
    expect(JSON.stringify(almacen)).toBe("{}");
    expect(inspect(almacen, { depth: 5, showHidden: true })).not.toContain(token);
    expect(
      JSON.stringify(Object.entries(almacen), (_, v) =>
        typeof v === "function" ? "fn" : v
      )
    ).not.toContain(token);
  });
});
