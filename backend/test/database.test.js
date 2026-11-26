import assert from "node:assert/strict";
import { after, afterEach, describe, it, mock } from "node:test";
import {
  connectDatabase,
  disconnectDatabase,
  getDatabaseState,
} from "../src/config/database.js";
import { describeDatabaseError } from "../src/utils/describeDatabaseError.js";

const CLAVE = "clave-secreta-de-prueba";
// Puerto 1: nadie escucha, la conexión se rechaza siempre. No requiere red ni credenciales reales.
const UNREACHABLE = `mongodb://usuario-de-prueba:${CLAVE}@127.0.0.1:1/forja-test`;

describe("Conexión a MongoDB cuando no está disponible", () => {
  afterEach(() => mock.restoreAll());
  after(() => disconnectDatabase());

  it("arranca en estado 'disconnected', sin abrir ninguna conexión", () => {
    assert.equal(getDatabaseState(), "disconnected");
  });

  it("rechaza la promesa, informa con un mensaje claro y no filtra la contraseña", async () => {
    mock.method(console, "error", () => {});

    await assert.rejects(
      connectDatabase(UNREACHABLE, { serverSelectionTimeoutMS: 500 }),
      (err) => {
        const message = describeDatabaseError(err);
        assert.match(message, /No se pudo contactar con el clúster/);
        assert.match(message, /Network Access/);
        assert.ok(!message.includes(CLAVE), "el mensaje contiene la contraseña");
        assert.ok(!message.includes("usuario-de-prueba"));
        return true;
      }
    );

    assert.equal(getDatabaseState(), "disconnected");
  });

  it("es idempotente: dos llamadas simultáneas comparten UNA sola conexión en curso", async () => {
    const first = connectDatabase(UNREACHABLE, { serverSelectionTimeoutMS: 500 });
    const second = connectDatabase(UNREACHABLE, { serverSelectionTimeoutMS: 500 });

    assert.strictEqual(first, second);
    const results = await Promise.allSettled([first, second]);
    assert.ok(results.every((r) => r.status === "rejected"));
  });

  it("tras un fallo inicial se puede volver a intentar (no queda bloqueado)", async () => {
    const attempt = connectDatabase(UNREACHABLE, { serverSelectionTimeoutMS: 300 });
    await assert.rejects(attempt);
    assert.equal(getDatabaseState(), "disconnected");
  });

  it("disconnectDatabase no falla si nunca hubo conexión", async () => {
    await assert.doesNotReject(disconnectDatabase());
  });
});
