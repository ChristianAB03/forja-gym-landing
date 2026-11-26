import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  esConflictoDeConcurrencia,
  createMensualidadService,
  siguienteSecuencia,
} from "../src/services/mensualidad.service.js";
import { sumarDias } from "../src/utils/dateUtils.js";
import {
  crearAleatorio,
  crearBarrera,
  exigirHistorialIntegro,
  pausaAleatoria,
  resumir,
  superposiciones,
} from "./concurrencia.helpers.js";
import { crearRepositoriosEnMemoria } from "./fakes/repositorios.js";
import {
  AHORA,
  HOY,
  montarPanel,
  crearCliente,
  registrarMensualidad,
} from "./panel.helpers.js";

/*
 * CONCURRENCIA: el problema que dejó abierto la etapa 3.
 *
 * Dos operaciones que leen el mismo historial a la vez dan por bueno el mismo
 * período y, sin protección, las dos lo guardan: mensualidades superpuestas. La
 * defensa es el índice único (clienteId, secuencia): cada mensualidad nueva
 * reclama el número de orden siguiente al que vio, y MongoDB no admite dos con el
 * mismo número para un cliente.
 *
 * La réplica en memoria de estas pruebas imita ese índice con una comprobación
 * ATÓMICA (sin ningún `await` entre «comprobar» y «guardar»), igual que MongoDB.
 * Las mismas situaciones se repiten contra un MongoDB real, con el índice real,
 * en test/mongo/concurrencia.mongo.test.js.
 *
 * Cada escenario forzado usa una BARRERA justo tras leer el historial: todas las
 * operaciones parten del mismo historial y luego guardan a la vez. Y cada
 * garantía lleva su CONTROL NEGATIVO: la misma prueba sin el índice SÍ produce
 * superposiciones, lo que demuestra que la prueba sería capaz de detectar el fallo.
 */

function montar({ sinIndiceDeSecuencia = false, ganchos = {} } = {}) {
  const barrera = crearBarrera();
  const repos = crearRepositoriosEnMemoria({
    sinIndiceDeSecuencia,
    ganchos: { despuesDeLeerHistorial: () => barrera.esperar(), ...ganchos },
  });
  const servicio = createMensualidadService({
    clientes: repos.clientes,
    mensualidades: repos.mensualidades,
    ahora: () => AHORA,
  });
  let n = 0;
  return {
    barrera,
    repos,
    servicio,
    cerrar: () => repos.cerrar(),
    cliente: (nombre = "Ana Prueba") =>
      repos.clientes.crear({
        nombre,
        documento: `D${String(++n).padStart(8, "0")}`,
      }),
    historial: (clienteId) => repos.mensualidades.historialDeCliente(clienteId),
  };
}

/** Lanza `operaciones` a la vez; todas leen el historial antes de que ninguna guarde. */
async function enParalelo(ctx, operaciones) {
  ctx.barrera.armar(operaciones.length);
  try {
    return await Promise.allSettled(operaciones.map((operacion) => operacion()));
  } finally {
    ctx.barrera.desarmar();
  }
}

describe("Concurrencia: renovaciones simultáneas del MISMO cliente", () => {
  it("dos renovaciones a la vez: UNA se guarda y la otra recibe 409 MEMBERSHIP_CONFLICT; no hay superposición", async () => {
    const ctx = montar();
    try {
      const c = await ctx.cliente();
      await ctx.servicio.registrar({ clienteId: c.id, modalidad: "mensual" }); // 10 mar → 9 abr

      const resultados = await enParalelo(ctx, [
        () => ctx.servicio.renovar({ clienteId: c.id, modalidad: "mensual" }),
        () => ctx.servicio.renovar({ clienteId: c.id, modalidad: "mensual" }),
      ]);

      assert.deepEqual(resumir(resultados), {
        ok: 1,
        fallidas: 1,
        codigos: { MEMBERSHIP_CONFLICT: 1 },
      });
      const perdedora = resultados.find((r) => r.status === "rejected").reason;
      assert.equal(perdedora.statusCode, 409);

      const historial = await ctx.historial(c.id);
      assert.equal(historial.length, 2, "una sola renovación nueva");
      exigirHistorialIntegro(historial, "dos renovaciones");
      assert.deepEqual(
        historial.map((m) => m.secuencia),
        [1, 2]
      );
    } finally {
      ctx.cerrar();
    }
  });

  it("diez a la vez: una gana, nueve reciben el conflicto", async () => {
    const ctx = montar();
    try {
      const c = await ctx.cliente();
      await ctx.servicio.registrar({ clienteId: c.id, modalidad: "mensual" });

      const resultados = await enParalelo(
        ctx,
        Array.from(
          { length: 10 },
          () => () =>
            ctx.servicio.renovar({ clienteId: c.id, modalidad: "mensual" })
        )
      );

      assert.deepEqual(resumir(resultados), {
        ok: 1,
        fallidas: 9,
        codigos: { MEMBERSHIP_CONFLICT: 9 },
      });
      exigirHistorialIntegro(await ctx.historial(c.id), "diez renovaciones");
      assert.equal((await ctx.historial(c.id)).length, 2);
    } finally {
      ctx.cerrar();
    }
  });

  it("un conflicto NO se reintenta solo: un doble clic no se convierte en dos cobros", async () => {
    const ctx = montar();
    try {
      const c = await ctx.cliente();
      await ctx.servicio.registrar({ clienteId: c.id, modalidad: "mensual" });
      const antes = ctx.repos.llamadas.filter(
        ([m]) => m === "mensualidades.crear"
      ).length;

      await enParalelo(ctx, [
        () => ctx.servicio.renovar({ clienteId: c.id, modalidad: "mensual" }),
        () => ctx.servicio.renovar({ clienteId: c.id, modalidad: "mensual" }),
      ]);

      const intentos =
        ctx.repos.llamadas.filter(([m]) => m === "mensualidades.crear").length -
        antes;
      assert.equal(intentos, 2, "cada operación intentó guardar UNA vez");
      assert.equal((await ctx.historial(c.id)).length, 2);
    } finally {
      ctx.cerrar();
    }
  });

  it("el MISMO registro enviado dos veces a la vez (doble clic): uno se guarda, el otro es un conflicto", async () => {
    const ctx = montar();
    try {
      const c = await ctx.cliente();
      const resultados = await enParalelo(ctx, [
        () => ctx.servicio.registrar({ clienteId: c.id, modalidad: "anual" }),
        () => ctx.servicio.registrar({ clienteId: c.id, modalidad: "anual" }),
      ]);

      assert.deepEqual(resumir(resultados), {
        ok: 1,
        fallidas: 1,
        codigos: { MEMBERSHIP_CONFLICT: 1 },
      });
      assert.equal((await ctx.historial(c.id)).length, 1);
    } finally {
      ctx.cerrar();
    }
  });

  it("dos registros con fechas DISTINTAS que se superponen (lo que el índice por día de inicio no ve): uno se guarda, el otro es un conflicto", async () => {
    const ctx = montar();
    try {
      const c = await ctx.cliente();
      const resultados = await enParalelo(ctx, [
        () =>
          ctx.servicio.registrar({
            clienteId: c.id,
            modalidad: "mensual",
            fechaInicio: "2027-03-10",
          }), // → 9 abr
        () =>
          ctx.servicio.registrar({
            clienteId: c.id,
            modalidad: "anual",
            fechaInicio: "2027-03-20",
          }), // se superpone
      ]);

      assert.deepEqual(resumir(resultados), {
        ok: 1,
        fallidas: 1,
        codigos: { MEMBERSHIP_CONFLICT: 1 },
      });
      const historial = await ctx.historial(c.id);
      assert.equal(historial.length, 1);
      exigirHistorialIntegro(historial, "fechas distintas");
    } finally {
      ctx.cerrar();
    }
  });

  it("CONTROL NEGATIVO: sin el índice de orden, ese mismo escenario SÍ crea períodos superpuestos (así que la prueba detectaría la regresión)", async () => {
    const ctx = montar({ sinIndiceDeSecuencia: true });
    try {
      const c = await ctx.cliente();
      const resultados = await enParalelo(ctx, [
        () =>
          ctx.servicio.registrar({
            clienteId: c.id,
            modalidad: "mensual",
            fechaInicio: "2027-03-10",
          }),
        () =>
          ctx.servicio.registrar({
            clienteId: c.id,
            modalidad: "anual",
            fechaInicio: "2027-03-20",
          }),
      ]);

      assert.equal(resumir(resultados).ok, 2, "sin protección, las dos se guardan");
      const historial = await ctx.historial(c.id);
      assert.equal(historial.length, 2);
      assert.equal(
        superposiciones(historial).length,
        1,
        "y quedan superpuestas: el fallo de la etapa 3"
      );
      assert.throws(
        () => exigirHistorialIntegro(historial, "control"),
        /superpuestos/
      );
    } finally {
      ctx.cerrar();
    }
  });

  it("CONTROL NEGATIVO 2: con solo el índice por día de inicio (la protección de la etapa 3), dos renovaciones distintas simultáneas duplican el cobro", async () => {
    const ctx = montar({ sinIndiceDeSecuencia: true });
    try {
      const c = await ctx.cliente();
      await ctx.servicio.registrar({
        clienteId: c.id,
        modalidad: "mensual",
        fechaInicio: "2027-03-10",
      });

      // La renovación «mensual» y la «semestral» empiezan el MISMO día (el siguiente
      // al vencimiento): chocan por día de inicio, así que aquí SÍ había protección…
      const mismoInicio = await enParalelo(ctx, [
        () => ctx.servicio.renovar({ clienteId: c.id, modalidad: "mensual" }),
        () => ctx.servicio.renovar({ clienteId: c.id, modalidad: "semestral" }),
      ]);
      assert.equal(resumir(mismoInicio).ok, 1);

      // …pero un registro con otra fecha que se solape pasa de largo.
      const otraFecha = await enParalelo(ctx, [
        () =>
          ctx.servicio.registrar({
            clienteId: c.id,
            modalidad: "mensual",
            fechaInicio: "2027-06-01",
          }),
        () =>
          ctx.servicio.registrar({
            clienteId: c.id,
            modalidad: "mensual",
            fechaInicio: "2027-06-15",
          }),
      ]);
      assert.equal(resumir(otraFecha).ok, 2);
      assert.ok(superposiciones(await ctx.historial(c.id)).length >= 1);
    } finally {
      ctx.cerrar();
    }
  });
});

describe("Concurrencia: casos que NO deben interferir", () => {
  it("clientes distintos operando a la vez no se estorban: cada uno tiene su propia secuencia", async () => {
    const ctx = montar();
    try {
      const clientes = [];
      for (let i = 0; i < 6; i++)
        clientes.push(await ctx.cliente(`Cliente ${"ABCDEF"[i]}`));

      const resultados = await enParalelo(
        ctx,
        clientes.map(
          (c) => () =>
            ctx.servicio.registrar({ clienteId: c.id, modalidad: "semestral" })
        )
      );

      assert.deepEqual(resumir(resultados), { ok: 6, fallidas: 0, codigos: {} });
      for (const c of clientes) {
        const historial = await ctx.historial(c.id);
        assert.deepEqual(
          historial.map((m) => m.secuencia),
          [1]
        );
      }
    } finally {
      ctx.cerrar();
    }
  });

  it("una operación que empieza DESPUÉS de terminar la primera la ve y se valida contra ella (superposición, no conflicto)", async () => {
    const ctx = montar();
    try {
      const c = await ctx.cliente();
      await ctx.servicio.registrar({
        clienteId: c.id,
        modalidad: "mensual",
        fechaInicio: "2027-03-10",
      });

      await assert.rejects(
        ctx.servicio.registrar({
          clienteId: c.id,
          modalidad: "mensual",
          fechaInicio: "2027-03-25",
        }),
        { code: "MEMBERSHIP_OVERLAP", statusCode: 409 }
      );
      assert.equal((await ctx.historial(c.id)).length, 1);
    } finally {
      ctx.cerrar();
    }
  });

  it("renovaciones consecutivas (no simultáneas) reciben los números de orden 1, 2, 3… y encadenan sus fechas", async () => {
    const ctx = montar();
    try {
      const c = await ctx.cliente();
      await ctx.servicio.registrar({ clienteId: c.id, modalidad: "mensual" });
      for (let i = 0; i < 5; i++)
        await ctx.servicio.renovar({ clienteId: c.id, modalidad: "mensual" });

      const historial = await ctx.historial(c.id);
      assert.deepEqual(
        historial.map((m) => m.secuencia),
        [1, 2, 3, 4, 5, 6]
      );
      exigirHistorialIntegro(historial, "consecutivas");
      for (let i = 1; i < historial.length; i++) {
        assert.equal(
          historial[i].fechaInicio,
          sumarDias(historial[i - 1].fechaVencimiento, 1)
        );
      }
    } finally {
      ctx.cerrar();
    }
  });

  it("tras un conflicto, quien reintenta A MANO (ya con el historial actualizado) sí puede renovar", async () => {
    const ctx = montar();
    try {
      const c = await ctx.cliente();
      await ctx.servicio.registrar({ clienteId: c.id, modalidad: "mensual" });
      await enParalelo(ctx, [
        () => ctx.servicio.renovar({ clienteId: c.id, modalidad: "mensual" }),
        () => ctx.servicio.renovar({ clienteId: c.id, modalidad: "mensual" }),
      ]);

      const otra = await ctx.servicio.renovar({
        clienteId: c.id,
        modalidad: "mensual",
      });
      assert.equal(otra.mensualidad.fechaInicio, "2027-05-10");
      assert.deepEqual(
        (await ctx.historial(c.id)).map((m) => m.secuencia),
        [1, 2, 3]
      );
    } finally {
      ctx.cerrar();
    }
  });
});

describe("Concurrencia: estrés con entrelazados aleatorios y reproducibles", () => {
  const MODALIDADES = ["mensual", "semestral", "anual"];
  const SEMILLA = 20270310;

  /** Una ronda: un cliente con historial previo y varias operaciones simultáneas. */
  async function ronda(numero, { sinIndiceDeSecuencia = false } = {}) {
    const aleatorio = crearAleatorio(SEMILLA + numero);
    const ctx = montar({
      sinIndiceDeSecuencia,
      ganchos: {
        despuesDeLeerHistorial: () => pausaAleatoria(aleatorio),
        antesDeInsertarMensualidad: () => pausaAleatoria(aleatorio),
      },
    });
    try {
      const c = await ctx.cliente();

      // Historial previo (en serie): 0 a 3 mensualidades; el cliente puede quedar vigente o vencido.
      const previas = aleatorio.entero(0, 3);
      for (let i = 0; i < previas; i++) {
        const fechaInicio =
          i === 0 ? sumarDias(HOY, -aleatorio.entero(0, 70)) : undefined;
        await ctx.servicio
          .registrar({
            clienteId: c.id,
            modalidad: aleatorio.elegir(MODALIDADES),
            ...(fechaInicio ? { fechaInicio } : {}),
          })
          .catch(() => {}); // un inicio inválido (ya vencida) simplemente no se guarda
      }
      const guardadasAntes = (await ctx.historial(c.id)).length;

      const cantidad = aleatorio.entero(2, 6);
      const operaciones = Array.from({ length: cantidad }, () => {
        const modalidad = aleatorio.elegir(MODALIDADES);
        if (aleatorio.siguiente() < 0.5) {
          return () => ctx.servicio.renovar({ clienteId: c.id, modalidad });
        }
        const fechaInicio =
          aleatorio.siguiente() < 0.7
            ? sumarDias(HOY, aleatorio.entero(-5, 120))
            : undefined;
        return () =>
          ctx.servicio.registrar({
            clienteId: c.id,
            modalidad,
            ...(fechaInicio ? { fechaInicio } : {}),
          });
      });

      const resultados = await Promise.allSettled(
        operaciones.map((operacion) => operacion())
      );
      const historial = await ctx.historial(c.id);
      const resumen = resumir(resultados);

      return { historial, resumen, guardadasAntes, c, ctx };
    } finally {
      ctx.cerrar();
    }
  }

  const ERRORES_ESPERADOS = new Set([
    "MEMBERSHIP_CONFLICT",
    "MEMBERSHIP_OVERLAP",
    "RENEWAL_OUTDATED",
    "NO_PREVIOUS_MEMBERSHIP",
    "VALIDATION_ERROR",
  ]);

  it("en 150 rondas con 2 a 6 operaciones simultáneas: JAMÁS hay períodos superpuestos, números de orden repetidos ni errores inesperados", async (t) => {
    let rondasConConflicto = 0;
    let guardadasEnTotal = 0;
    let operacionesEnTotal = 0;

    for (let numero = 0; numero < 150; numero++) {
      const { historial, resumen, guardadasAntes } = await ronda(numero);

      exigirHistorialIntegro(
        historial,
        `ronda ${numero} (semilla ${SEMILLA + numero})`
      );
      assert.equal(
        historial.length,
        guardadasAntes + resumen.ok,
        `ronda ${numero}: lo guardado no coincide con las operaciones aceptadas`
      );
      for (const codigo of Object.keys(resumen.codigos)) {
        assert.ok(
          ERRORES_ESPERADOS.has(codigo),
          `ronda ${numero}: error inesperado ${codigo}`
        );
      }
      if (resumen.codigos.MEMBERSHIP_CONFLICT) rondasConConflicto++;
      guardadasEnTotal += resumen.ok;
      operacionesEnTotal += resumen.ok + resumen.fallidas;
    }

    t.diagnostic(
      `150 rondas, ${operacionesEnTotal} operaciones simultáneas: ${guardadasEnTotal} guardadas, ` +
        `${rondasConConflicto} rondas con al menos un conflicto de concurrencia`
    );
    // Prueba de que el estrés de verdad compitió: si nunca hubiera habido conflictos,
    // la prueba no estaría demostrando nada. (Umbrales holgados: el orden exacto de
    // los temporizadores varía algo entre ejecuciones.)
    assert.ok(
      rondasConConflicto >= 20,
      `solo ${rondasConConflicto} rondas con conflicto`
    );
    assert.ok(
      guardadasEnTotal >= 50,
      `solo ${guardadasEnTotal} mensualidades guardadas`
    );
  });

  it("CONTROL NEGATIVO: las mismas 150 rondas SIN el índice de orden sí dejan períodos superpuestos", async () => {
    let rondasConSuperposicion = 0;
    for (let numero = 0; numero < 150; numero++) {
      const { historial } = await ronda(numero, { sinIndiceDeSecuencia: true });
      if (superposiciones(historial).length > 0) rondasConSuperposicion++;
    }
    assert.ok(
      rondasConSuperposicion >= 5,
      `solo ${rondasConSuperposicion} rondas con superposición: la prueba no tendría poder para detectar el fallo`
    );
  });
});

describe("Concurrencia por HTTP: dos administradores (o un doble clic) enviando a la vez", () => {
  it("dos POST simultáneos a /renovar: uno responde 201 y el otro 409 MEMBERSHIP_CONFLICT", async () => {
    const barrera = crearBarrera();
    const ctx = await montarPanel({
      hooks: { despuesDeLeerHistorial: () => barrera.esperar() },
    });
    try {
      const c = await crearCliente(ctx);
      await registrarMensualidad(ctx, c.id, "mensual");

      barrera.armar(2);
      const [a, b] = await Promise.all([
        ctx.api.post("/api/admin/mensualidades/renovar", {
          clienteId: c.id,
          modalidad: "mensual",
          fechaInicio: "2027-04-10",
        }),
        ctx.api.post("/api/admin/mensualidades/renovar", {
          clienteId: c.id,
          modalidad: "mensual",
          fechaInicio: "2027-04-10",
        }),
      ]);
      barrera.desarmar();

      const estados = [a.status, b.status].sort();
      assert.deepEqual(estados, [201, 409]);
      const perdedora = [a, b].find((r) => r.status === 409).json();
      assert.equal(perdedora.code, "MEMBERSHIP_CONFLICT");
      assert.match(perdedora.message, /Revisa su historial/);

      const historial = (
        await ctx.api.get(`/api/admin/clientes/${c.id}/mensualidades`)
      ).json().data.items;
      assert.equal(historial.length, 2);
    } finally {
      await ctx.cerrar();
    }
  });
});

describe("La barrera de las pruebas nunca deja una ejecución colgada", () => {
  it("si llegan menos operaciones de las esperadas, las que esperan fallan pronto y con un mensaje claro", async () => {
    const barrera = crearBarrera({ esperaMaximaMs: 50 });
    barrera.armar(2);

    const inicio = Date.now();
    await assert.rejects(
      barrera.esperar(),
      /esperaba 2 operaciones y solo llegaron 1 en 50 ms/
    );
    assert.ok(Date.now() - inicio < 2_000, "tardó demasiado en fallar");
  });

  it("una operación que falla ANTES de llegar a la barrera no cuelga a la otra (escenario real, con el servicio)", async () => {
    const barrera = crearBarrera({ esperaMaximaMs: 100 });
    const repos = crearRepositoriosEnMemoria({
      ganchos: { despuesDeLeerHistorial: () => barrera.esperar() },
    });
    const servicio = createMensualidadService({
      clientes: repos.clientes,
      mensualidades: repos.mensualidades,
      ahora: () => AHORA,
    });
    try {
      const c = await repos.clientes.crear({
        nombre: "Ana Prueba",
        documento: "D00000001",
      });
      barrera.armar(2); // se esperan DOS operaciones…
      const resultados = await Promise.allSettled([
        servicio.registrar({ clienteId: c.id, modalidad: "mensual" }),
        // …pero esta falla antes de leer el historial (cliente inexistente: 404):
        servicio.registrar({ clienteId: "a".repeat(24), modalidad: "mensual" }),
      ]);
      barrera.desarmar();

      assert.equal(resultados[1].reason.code, "CLIENT_NOT_FOUND");
      assert.match(
        resultados[0].reason.message,
        /La barrera esperaba 2 operaciones/
      );
    } finally {
      repos.cerrar();
    }
  });

  it("con todas las operaciones presentes, la barrera libera a todas a la vez", async () => {
    const barrera = crearBarrera({ esperaMaximaMs: 1_000 });
    barrera.armar(3);
    const orden = [];
    await Promise.all(
      [1, 2, 3].map(async (n) => {
        await barrera.esperar();
        orden.push(n);
      })
    );
    assert.deepEqual(orden.sort(), [1, 2, 3]);
  });
});

describe("esConflictoDeConcurrencia y siguienteSecuencia", () => {
  const e11000 = (extra) =>
    Object.assign(new Error("E11000 duplicate key"), {
      name: "MongoServerError",
      code: 11000,
      ...extra,
    });

  it("reconoce el E11000 de los índices únicos por cliente (por sus claves o por el nombre del índice)", () => {
    assert.equal(
      esConflictoDeConcurrencia(
        e11000({ keyPattern: { clienteId: 1, secuencia: 1 } })
      ),
      true
    );
    assert.equal(
      esConflictoDeConcurrencia(
        e11000({ keyPattern: { clienteId: 1, fechaInicio: 1 } })
      ),
      true
    );
    assert.equal(
      esConflictoDeConcurrencia(
        e11000({ keyValue: { clienteId: "x", secuencia: 2 } })
      ),
      true
    );
    assert.equal(
      esConflictoDeConcurrencia(
        Object.assign(
          new Error(
            "E11000 duplicate key error collection: x.mensualidades index: cliente_secuencia_unica dup key"
          ),
          { code: 11000 }
        )
      ),
      true
    );
  });

  it("no confunde otros errores: duplicados de otras colecciones, otros códigos, valores raros", () => {
    assert.equal(
      esConflictoDeConcurrencia(e11000({ keyPattern: { documento: 1 } })),
      false
    );
    assert.equal(
      esConflictoDeConcurrencia(e11000({ keyPattern: { codigoCliente: 1 } })),
      false
    );
    assert.equal(
      esConflictoDeConcurrencia(e11000({ message: "otro índice" })),
      false
    );
    assert.equal(
      esConflictoDeConcurrencia(Object.assign(new Error("x"), { code: 121 })),
      false
    );
    for (const raro of [
      null,
      undefined,
      "E11000",
      11000,
      {},
      new Error("sin código"),
    ]) {
      assert.equal(esConflictoDeConcurrencia(raro), false, String(raro));
    }
  });

  it("el siguiente número de orden es el mayor + 1; las anteriores a la etapa 5 (sin número) no cuentan", () => {
    assert.equal(siguienteSecuencia([]), 1);
    assert.equal(siguienteSecuencia([{ secuencia: null }, { secuencia: null }]), 1);
    assert.equal(siguienteSecuencia([{ secuencia: 1 }]), 2);
    assert.equal(
      siguienteSecuencia([{ secuencia: 3 }, { secuencia: 1 }, { secuencia: null }]),
      4
    );
    assert.equal(
      siguienteSecuencia([{ secuencia: 1 }, { secuencia: 5 }]),
      6,
      "con huecos, sigue al mayor"
    );
  });
});
