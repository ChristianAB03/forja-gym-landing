import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

/** El usuario canceló (Ctrl+C / Ctrl+D) o cerró la entrada. */
export class PromptCancelled extends Error {
  constructor() {
    super("Operación cancelada.");
    this.name = "PromptCancelled";
  }
}

/** La entrada no es una terminal interactiva: no se puede ocultar la contraseña. */
export class NoTerminalError extends Error {
  constructor() {
    super(
      "Este comando necesita una terminal interactiva: la contraseña se escribe " +
        "sin que se vea y NO se acepta por argumentos, variables de entorno, " +
        "redirecciones ni tuberías (quedarían en el historial o en la lista de procesos)."
    );
    this.name = "NoTerminalError";
  }
}

export const esTerminalInteractiva = (input) =>
  input?.isTTY === true && typeof input.setRawMode === "function";

/**
 * Preguntas por terminal, con respuesta oculta para contraseñas.
 *
 * La entrada se lee con readline en modo terminal (edición de línea normal).
 * Para ocultar lo que se teclea, readline escribe en un flujo intermedio que
 * descarta todo mientras `muted` es true: el eco de las teclas nunca llega a la
 * pantalla, ni queda nada en el historial de la terminal.
 */
export function createPrompter({ input, output }) {
  if (!esTerminalInteractiva(input)) throw new NoTerminalError();

  let muted = false;
  const salida = new Writable({
    write(chunk, encoding, callback) {
      if (!muted) output.write(chunk, encoding);
      callback();
    },
  });
  const rl = createInterface({ input, output: salida, terminal: true });

  let cerrado = false;
  rl.once("close", () => {
    cerrado = true;
  });

  return {
    /** Pregunta y devuelve la respuesta tal cual (sin recortar). */
    async ask(pregunta, { hidden = false } = {}) {
      if (cerrado) throw new PromptCancelled();

      const controlador = new AbortController();
      const alCerrar = () => controlador.abort();
      rl.once("close", alCerrar);

      try {
        const respuesta = rl.question(pregunta, { signal: controlador.signal });
        // El texto de la pregunta ya se escribió; desde aquí, nada de lo que se teclee se muestra.
        if (hidden) muted = true;
        return await respuesta;
      } catch (err) {
        if (err?.name === "AbortError") throw new PromptCancelled();
        throw err;
      } finally {
        rl.off("close", alCerrar);
        if (hidden) {
          muted = false;
          output.write("\n"); // el Enter que se tecleó tampoco se mostró
        }
      }
    },

    close() {
      rl.close();
    },
  };
}
