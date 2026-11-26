import assert from "node:assert/strict";
import { periodosSeSuperponen } from "../src/services/renewal.service.js";

/**
 * Herramientas de las pruebas de concurrencia.
 *
 * BARRERA: hace que N operaciones lleguen a un punto y NINGUNA siga hasta que
 * hayan llegado todas. Puesta justo después de «leer el historial», fuerza el
 * PEOR entrelazado posible: todas las operaciones parten del mismo historial y
 * luego intentan guardar a la vez. Es el escenario exacto del problema de la
 * etapa 3, y con ella la prueba no depende de la suerte del planificador.
 *
 * NUNCA espera sin límite: si alguna operación falla ANTES de llegar a la barrera
 * (p. ej. un 404 al buscar el cliente), las demás no se quedan esperando para
 * siempre —con un servidor HTTP abierto, Node ni siquiera terminaría—: pasados
 * `esperaMaximaMs`, las que esperan fallan con un mensaje que dice cuántas
 * llegaron.
 */
export function crearBarrera({ esperaMaximaMs = 5_000 } = {}) {
  let esperados = 0;
  let llegados = 0;
  let liberar = null;
  let pendiente = null;

  return {
    /** Las próximas `n` llamadas a `esperar()` se bloquean hasta que lleguen las `n`. */
    armar(n) {
      esperados = n;
      llegados = 0;
      pendiente = new Promise((resolve) => {
        liberar = resolve;
      });
    },
    desarmar() {
      esperados = 0;
      liberar?.();
    },
    async esperar() {
      if (esperados === 0) return;
      llegados += 1;
      if (llegados >= esperados) liberar();

      let temporizador;
      const limite = new Promise((_, rechazar) => {
        temporizador = setTimeout(
          () =>
            rechazar(
              new Error(
                `La barrera esperaba ${esperados} operaciones y solo llegaron ${llegados} en ${esperaMaximaMs} ms ` +
                  "(¿alguna falló antes de llegar a leer el historial?)."
              )
            ),
          esperaMaximaMs
        );
      });
      try {
        await Promise.race([pendiente, limite]);
      } finally {
        clearTimeout(temporizador);
      }
    },
  };
}

/** Generador pseudoaleatorio con semilla (mulberry32): una ronda fallida se puede repetir. */
export function crearAleatorio(semilla) {
  let estado = semilla >>> 0;
  const siguiente = () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    siguiente,
    entero: (minimo, maximo) =>
      minimo + Math.floor(siguiente() * (maximo - minimo + 1)),
    elegir: (lista) => lista[Math.floor(siguiente() * lista.length)],
  };
}

/** Cede el control al bucle de eventos entre 0 y `max` veces (a veces con un temporizador). */
export async function pausaAleatoria(aleatorio, max = 4) {
  const veces = aleatorio.entero(0, max);
  for (let i = 0; i < veces; i++) {
    await (aleatorio.siguiente() < 0.3
      ? new Promise((resolve) => setTimeout(resolve, 0))
      : new Promise((resolve) => setImmediate(resolve)));
  }
}

/** Parejas de mensualidades del historial que se superponen. Vacío = historial correcto. */
export function superposiciones(historial) {
  const parejas = [];
  for (let i = 0; i < historial.length; i++) {
    for (let j = i + 1; j < historial.length; j++) {
      if (periodosSeSuperponen(historial[i], historial[j])) {
        parejas.push([
          `${historial[i].fechaInicio}→${historial[i].fechaVencimiento}`,
          `${historial[j].fechaInicio}→${historial[j].fechaVencimiento}`,
        ]);
      }
    }
  }
  return parejas;
}

/** Invariantes que un historial debe cumplir SIEMPRE, ocurra lo que ocurra al guardar. */
export function exigirHistorialIntegro(historial, contexto = "") {
  assert.deepEqual(
    superposiciones(historial),
    [],
    `${contexto}: períodos superpuestos`
  );

  const secuencias = historial.map((m) => m.secuencia).filter((s) => s !== null);
  assert.equal(
    new Set(secuencias).size,
    secuencias.length,
    `${contexto}: número de orden repetido`
  );

  const inicios = historial.map((m) => m.fechaInicio);
  assert.equal(
    new Set(inicios).size,
    inicios.length,
    `${contexto}: dos mensualidades empiezan el mismo día`
  );
}

/** Resume el resultado de Promise.allSettled en { ok, conflictos, otros, codigos }. */
export function resumir(resultados) {
  const codigos = {};
  let ok = 0;
  for (const r of resultados) {
    if (r.status === "fulfilled") {
      ok += 1;
    } else {
      const codigo = r.reason?.code ?? r.reason?.name ?? "DESCONOCIDO";
      codigos[codigo] = (codigos[codigo] ?? 0) + 1;
    }
  }
  return { ok, fallidas: resultados.length - ok, codigos };
}
