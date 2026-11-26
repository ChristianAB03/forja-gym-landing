import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { describe, it } from "node:test";
import { SignJWT } from "jose";
import { JWT_SECRET_MIN_LENGTH } from "../src/config/env.js";
import {
  JWT_ALGORITHM,
  JWT_AUDIENCE,
  JWT_ISSUER,
  createTokenService,
} from "../src/services/token.service.js";
import { AppError } from "../src/utils/AppError.js";
import {
  firmarToken,
  generarClaveAsimetrica,
  tokenSinFirma,
} from "./auth.helpers.js";
import { TEST_JWT_SECRET } from "./helpers.js";

const ID = "65f1a2b3c4d5e6f708192a3b";
const OTRO_ID = "65f1a2b3c4d5e6f708192a3c";
const HORA = 3600;

const servicio = (opciones = {}) =>
  createTokenService({
    secret: TEST_JWT_SECRET,
    expiresInSeconds: HORA,
    ...opciones,
  });

const decodificar = (segmento) =>
  JSON.parse(Buffer.from(segmento, "base64url").toString("utf8"));
const partes = (token) => token.split(".");

/**
 * Cambia un carácter del INTERIOR de la firma. No se toca el último: en
 * base64url sus 2 bits finales son relleno y cambiarlos no altera los bytes
 * decodificados (la firma seguiría siendo válida).
 */
function corromperFirma(token) {
  const [cabecera, carga, firma] = partes(token);
  const i = 10;
  const cambiado =
    firma.slice(0, i) + (firma[i] === "A" ? "B" : "A") + firma.slice(i + 1);
  return `${cabecera}.${carga}.${cambiado}`;
}

/** Verifica y devuelve el error (que debe ser un AppError 401 con ese código). */
async function rechazo(svc, token, codigo, opciones) {
  await assert.rejects(svc.verify(token, opciones), (err) => {
    assert.ok(
      err instanceof AppError,
      `debe ser AppError, fue ${err?.name}: ${err?.message}`
    );
    assert.equal(err.statusCode, 401);
    assert.equal(err.code, codigo);
    return true;
  });
}

describe("createTokenService: configuración", () => {
  it(`exige un secreto de al menos ${JWT_SECRET_MIN_LENGTH} caracteres y no lo repite en el error`, () => {
    for (const secret of [
      "",
      "corto",
      "x".repeat(JWT_SECRET_MIN_LENGTH - 1),
      undefined,
      123,
      null,
    ]) {
      assert.throws(
        () => createTokenService({ secret, expiresInSeconds: HORA }),
        (err) => {
          assert.ok(err instanceof RangeError);
          if (typeof secret === "string" && secret !== "") {
            assert.ok(!err.message.includes(secret), "el error repite el secreto");
          }
          return true;
        },
        String(secret)
      );
    }
    assert.doesNotThrow(() =>
      createTokenService({
        secret: "x".repeat(JWT_SECRET_MIN_LENGTH),
        expiresInSeconds: HORA,
      })
    );
  });

  it("exige una duración entera y positiva en segundos", () => {
    for (const expiresInSeconds of [0, -5, 1.5, "3600", undefined, NaN, Infinity]) {
      assert.throws(
        () => createTokenService({ secret: TEST_JWT_SECRET, expiresInSeconds }),
        RangeError,
        String(expiresInSeconds)
      );
    }
  });
});

describe("createTokenService.sign", () => {
  it("firma con HS256 y deja en la cabecera solo alg y typ", async () => {
    assert.equal(JWT_ALGORITHM, "HS256");
    const { token } = await servicio().sign(ID);

    assert.equal(partes(token).length, 3);
    assert.deepEqual(decodificar(partes(token)[0]), { alg: "HS256", typ: "JWT" });
  });

  it("la carga lleva SOLO sub, iss, aud, jti, iat y exp: ni rol, ni correo, ni nombre", async () => {
    const { token } = await servicio().sign(ID);
    const carga = decodificar(partes(token)[1]);

    assert.deepEqual(Object.keys(carga).sort(), [
      "aud",
      "exp",
      "iat",
      "iss",
      "jti",
      "sub",
    ]);
    assert.equal(carga.sub, ID);
    assert.equal(carga.iss, JWT_ISSUER);
    assert.equal(carga.aud, JWT_AUDIENCE);
    assert.equal(carga.exp - carga.iat, HORA);
    assert.match(carga.jti, /^[0-9a-f-]{36}$/);
  });

  it("devuelve la fecha de expiración exacta del token", async () => {
    const ahora = new Date("2030-05-01T10:00:00.000Z");
    const { token, expiresAt } = await servicio().sign(ID, { now: ahora });

    assert.equal(expiresAt.toISOString(), "2030-05-01T11:00:00.000Z");
    assert.equal(decodificar(partes(token)[1]).exp * 1000, expiresAt.getTime());
  });

  it("cada token tiene un jti propio, aunque sea para el mismo administrador y el mismo segundo", async () => {
    const svc = servicio();
    const ahora = new Date();
    const [a, b] = await Promise.all([
      svc.sign(ID, { now: ahora }),
      svc.sign(ID, { now: ahora }),
    ]);
    assert.notEqual(a.token, b.token);
    assert.notEqual(
      decodificar(partes(a.token)[1]).jti,
      decodificar(partes(b.token)[1]).jti
    );
  });

  it("solo firma para un ObjectId válido", async () => {
    for (const id of [
      "",
      "abc",
      "admin",
      "65f1a2b3c4d5e6f708192a3",
      `${ID}0`,
      undefined,
      null,
      {},
      12,
    ]) {
      await assert.rejects(servicio().sign(id), TypeError, String(id));
    }
  });

  it("la duración configurada se aplica", async () => {
    const { token } = await servicio({ expiresInSeconds: 90 }).sign(ID);
    const carga = decodificar(partes(token)[1]);
    assert.equal(carga.exp - carga.iat, 90);
  });
});

describe("createTokenService.verify: tokens válidos", () => {
  it("acepta un token recién emitido y devuelve el id del administrador", async () => {
    const svc = servicio();
    const { token, expiresAt } = await svc.sign(ID);
    const resultado = await svc.verify(token);

    assert.equal(resultado.adminId, ID);
    assert.equal(resultado.expiresAt.getTime(), expiresAt.getTime());
    assert.match(resultado.jti, /^[0-9a-f-]{36}$/);
  });

  it("es válido hasta el último segundo y caduca justo en `exp`", async () => {
    const svc = servicio();
    const emision = new Date("2030-01-01T00:00:00.000Z");
    const { token, expiresAt } = await svc.sign(ID, { now: emision });

    const ultimoSegundo = new Date(expiresAt.getTime() - 1000);
    assert.equal((await svc.verify(token, { now: ultimoSegundo })).adminId, ID);

    await rechazo(svc, token, "TOKEN_EXPIRED", { now: expiresAt });
  });
});

describe("createTokenService.verify: tokens caducados", () => {
  it("rechaza un token caducado con TOKEN_EXPIRED", async () => {
    const svc = servicio();
    const haceTresHoras = new Date(Date.now() - 3 * HORA * 1000);
    const { token } = await svc.sign(ID, { now: haceTresHoras });

    await rechazo(svc, token, "TOKEN_EXPIRED");
  });

  it("rechaza un token cuya fecha de caducidad ya pasó aunque la firma sea perfecta", async () => {
    const token = await firmarToken({
      sub: ID,
      iat: 1_000_000_000,
      exp: 1_000_000_060,
    });
    await rechazo(servicio(), token, "TOKEN_EXPIRED");
  });

  it("el mensaje de un token caducado no revela detalles internos", async () => {
    const svc = servicio();
    const { token } = await svc.sign(ID, {
      now: new Date(Date.now() - 3 * HORA * 1000),
    });
    await assert.rejects(svc.verify(token), (err) => {
      assert.equal(err.message, "Tu sesión expiró. Inicia sesión de nuevo.");
      assert.equal(err.details, undefined);
      return true;
    });
  });
});

describe("createTokenService.verify: tokens manipulados o ajenos", () => {
  it("rechaza un token con la carga modificada (otro administrador) y la firma original", async () => {
    const svc = servicio();
    const { token } = await svc.sign(ID);
    const [cabecera, carga, firma] = partes(token);
    const alterada = Buffer.from(
      JSON.stringify({ ...decodificar(carga), sub: OTRO_ID })
    ).toString("base64url");

    await rechazo(svc, `${cabecera}.${alterada}.${firma}`, "INVALID_TOKEN");
  });

  it("rechaza un token con la carga ampliada (p. ej. añadir rol) y la firma original", async () => {
    const svc = servicio();
    const { token } = await svc.sign(ID);
    const [cabecera, carga, firma] = partes(token);
    const alterada = Buffer.from(
      JSON.stringify({ ...decodificar(carga), rol: "admin", exp: 4_000_000_000 })
    ).toString("base64url");

    await rechazo(svc, `${cabecera}.${alterada}.${firma}`, "INVALID_TOKEN");
  });

  it("rechaza un token con un solo carácter de la firma cambiado", async () => {
    const svc = servicio();
    const { token } = await svc.sign(ID);
    const corrupto = corromperFirma(token);

    assert.notEqual(corrupto, token);
    await rechazo(svc, corrupto, "INVALID_TOKEN");
    assert.equal((await svc.verify(token)).adminId, ID); // el original sigue valiendo
  });

  it("rechaza un token sin firma, con la firma vacía o con la firma de otro token", async () => {
    const svc = servicio();
    const [uno, dos] = await Promise.all([svc.sign(ID), svc.sign(OTRO_ID)]);
    const [cabecera, carga] = partes(uno.token);

    await rechazo(svc, `${cabecera}.${carga}`, "INVALID_TOKEN");
    await rechazo(svc, `${cabecera}.${carga}.`, "INVALID_TOKEN");
    await rechazo(
      svc,
      `${cabecera}.${carga}.${partes(dos.token)[2]}`,
      "INVALID_TOKEN"
    );
  });

  it("rechaza un token firmado con OTRO secreto (firma válida para otro servidor)", async () => {
    const otro = createTokenService({
      secret: randomBytes(48).toString("base64url"),
      expiresInSeconds: HORA,
    });
    const { token } = await otro.sign(ID);

    await rechazo(servicio(), token, "INVALID_TOKEN");
  });

  it("rechaza un token válido en todo salvo el emisor o la audiencia", async () => {
    const svc = servicio();
    await rechazo(
      svc,
      await firmarToken({ sub: ID, iss: "otro-servicio" }),
      "INVALID_TOKEN"
    );
    await rechazo(
      svc,
      await firmarToken({ sub: ID, aud: "otro-publico" }),
      "INVALID_TOKEN"
    );
    await rechazo(
      svc,
      await firmarToken({ sub: ID, quitar: ["iss"] }),
      "INVALID_TOKEN"
    );
    await rechazo(
      svc,
      await firmarToken({ sub: ID, quitar: ["aud"] }),
      "INVALID_TOKEN"
    );
    // El control: el mismo token con emisor y audiencia correctos sí vale.
    assert.equal((await svc.verify(await firmarToken({ sub: ID }))).adminId, ID);
  });

  it("rechaza un token al que le falta cualquier campo obligatorio (exp, sub, jti, iat)", async () => {
    const svc = servicio();
    for (const falta of ["exp", "sub", "jti", "iat"]) {
      await rechazo(
        svc,
        await firmarToken({ sub: ID, quitar: [falta] }),
        "INVALID_TOKEN"
      );
    }
  });

  it("rechaza un token sin caducidad aunque la firma sea correcta", async () => {
    const sinExp = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(ID)
      .setIssuer(JWT_ISSUER)
      .setAudience(JWT_AUDIENCE)
      .setJti("x")
      .setIssuedAt()
      .sign(new TextEncoder().encode(TEST_JWT_SECRET));
    await rechazo(servicio(), sinExp, "INVALID_TOKEN");
  });

  it("rechaza un token que todavía no es válido (nbf en el futuro)", async () => {
    const futuro = Math.floor(Date.now() / 1000) + 600;
    const conNbf = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(ID)
      .setIssuer(JWT_ISSUER)
      .setAudience(JWT_AUDIENCE)
      .setJti("x")
      .setIssuedAt()
      .setNotBefore(futuro)
      .setExpirationTime(futuro + HORA)
      .sign(new TextEncoder().encode(TEST_JWT_SECRET));
    await rechazo(servicio(), conNbf, "INVALID_TOKEN");
  });

  it("rechaza un `sub` que no es un ObjectId, aunque el token esté bien firmado", async () => {
    const svc = servicio();
    for (const sub of ["admin", "1", "'; DROP TABLE", '{"$ne":null}', `${ID}0`]) {
      await rechazo(svc, await firmarToken({ sub }), "INVALID_TOKEN");
    }
  });
});

describe("createTokenService.verify: algoritmos no permitidos", () => {
  it("rechaza `alg: none` (token sin firma con una carga perfecta)", async () => {
    await rechazo(servicio(), tokenSinFirma(ID), "INVALID_TOKEN");
  });

  it("rechaza HS384 y HS512 aunque estén firmados con el secreto correcto", async () => {
    const svc = servicio();
    for (const alg of ["HS384", "HS512"]) {
      const token = await firmarToken({ sub: ID, alg });
      await rechazo(svc, token, "INVALID_TOKEN");
    }
    assert.equal(
      (await svc.verify(await firmarToken({ sub: ID, alg: "HS256" }))).adminId,
      ID
    );
  });

  it("rechaza un token asimétrico (ES256): no hay confusión de algoritmo posible", async () => {
    const { privateKey } = await generarClaveAsimetrica();
    const token = await firmarToken({ sub: ID, alg: "ES256", clave: privateKey });
    await rechazo(servicio(), token, "INVALID_TOKEN");
  });
});

describe("createTokenService.verify: entradas basura", () => {
  it("rechaza ausentes, vacíos, mal formados y de tipo erróneo, siempre con AppError 401", async () => {
    const svc = servicio();
    const validas = await svc.sign(ID);
    const [c, p, f] = partes(validas.token);

    const basura = [
      undefined,
      null,
      "",
      " ",
      "abc",
      "a.b",
      "a.b.c",
      "a.b.c.d",
      "a.b.c.d.e",
      "....",
      `${c}.${p}.${f}.extra`,
      `${c}..${f}`,
      `.${p}.${f}`,
      `Bearer ${validas.token}`,
      "eyJhbGciOiJub25lIn0.e30.",
      12345,
      {},
      [validas.token],
      true,
    ];
    for (const token of basura) {
      await rechazo(svc, token, "INVALID_TOKEN");
    }
  });

  it("los errores nunca incluyen el token, el secreto ni texto interno de la librería", async () => {
    const svc = servicio();
    const { token } = await svc.sign(ID);
    const manipulado = corromperFirma(token);

    await assert.rejects(svc.verify(manipulado), (err) => {
      const texto = JSON.stringify({ m: err.message, c: err.code, d: err.details });
      assert.ok(!texto.includes(manipulado));
      assert.ok(!texto.includes(TEST_JWT_SECRET));
      assert.ok(!/signature|JWS|JWT|jose/i.test(err.message));
      return true;
    });
  });
});
