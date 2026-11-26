import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatearCodigo } from "@/admin/lib/formato";
import { cn } from "@/lib/utils";

const DURACION_DEL_AVISO_MS = 2_000;

/**
 * El código del cliente (FG-XXXXX-XXXXX) con un botón para copiarlo. Lo genera
 * el backend: aquí nunca se inventa ni se modifica. Copia la versión con guiones,
 * que es la que se imprime en el carné; el backend entiende cualquier formato.
 */
export function CodigoCliente({ codigo, className, grande = false }) {
  const [copiado, setCopiado] = useState(false);
  const [fallo, setFallo] = useState(false);
  const temporizador = useRef(null);

  useEffect(() => () => clearTimeout(temporizador.current), []);

  async function copiar() {
    clearTimeout(temporizador.current);
    try {
      await navigator.clipboard.writeText(formatearCodigo(codigo));
      setFallo(false);
      setCopiado(true);
    } catch {
      // Sin permiso o sin API del portapapeles: se avisa para que lo copien a mano.
      setCopiado(false);
      setFallo(true);
    }
    temporizador.current = setTimeout(() => {
      setCopiado(false);
      setFallo(false);
    }, DURACION_DEL_AVISO_MS);
  }

  return (
    <span className={cn("inline-flex flex-wrap items-center gap-3", className)}>
      <code
        className={cn(
          "select-all font-mono tracking-[0.08em] text-chalk",
          grande ? "text-[1.6rem] sm:text-[2rem]" : "text-[0.9rem]"
        )}
      >
        {formatearCodigo(codigo)}
      </code>
      <button
        type="button"
        onClick={copiar}
        aria-label={`Copiar el código ${formatearCodigo(codigo)}`}
        className="inline-flex min-h-9 items-center gap-1.5 border border-ink-600 px-2.5 text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-steel-300 transition-colors hover:border-flame-500 hover:text-flame-400"
      >
        {copiado ? (
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {copiado ? "Copiado" : "Copiar"}
      </button>
      <span role="status" className="sr-only">
        {copiado
          ? "Código copiado"
          : fallo
            ? "No se pudo copiar: cópialo a mano"
            : ""}
      </span>
      {fallo && (
        <span className="text-[0.78rem] text-amber-300" aria-hidden="true">
          No se pudo copiar: selecciónalo a mano.
        </span>
      )}
    </span>
  );
}
