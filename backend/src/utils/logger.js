import { inspect } from "node:util";
import { redactSecrets } from "./redact.js";

/**
 * Logger mínimo sobre la consola (Render captura stdout y stderr).
 *
 * Garantiza dos cosas: cada línea lleva fecha y nivel, y ninguna escribe
 * credenciales de MongoDB aunque un error las arrastre.
 */
function render(arg) {
  if (typeof arg === "string") return arg;
  if (arg instanceof Error) return arg.stack ?? `${arg.name}: ${arg.message}`;
  return inspect(arg, { depth: 3, breakLength: Infinity });
}

function write(sink, level, args) {
  const line = args.map(render).join(" ");
  sink(`${new Date().toISOString()} ${level} ${redactSecrets(line)}`);
}

export const logger = {
  info: (...args) => write(console.log, "INFO ", args),
  warn: (...args) => write(console.warn, "WARN ", args),
  error: (...args) => write(console.error, "ERROR", args),
};
