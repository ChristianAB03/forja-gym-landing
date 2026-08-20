import { cn } from "@/lib/utils";

/**
 * Cinta infinita.
 *
 * Estructura: una pista con DOS sets idénticos. Cada set lleva su propio
 * `gap` interno más un `pr` final del mismo tamaño, de modo que su ancho
 * incluye el hueco que lo separa del siguiente. Así, desplazar la pista un
 * -50% equivale exactamente a un set y la costura cierra sin salto.
 *
 * `copies` repite los ítems dentro de cada set: en monitores muy anchos
 * (2560px+) un solo set podría no cubrir el viewport y dejaría un vacío
 * visible al final del ciclo.
 */
function Set({ items, outlined, copies }) {
  const run = Array.from({ length: copies }, () => items).flat();

  return (
    <div className="flex shrink-0 items-center gap-10 pr-10">
      {run.map((item, i) => (
        <span key={i} className="flex items-center gap-10">
          <span
            className={cn(
              "font-display whitespace-nowrap text-[clamp(2rem,5vw,3.75rem)]",
              outlined
                ? "text-transparent [-webkit-text-stroke:1px_var(--color-ink-600)]"
                : "text-chalk"
            )}
          >
            {item}
          </span>
          <span className="h-2 w-2 shrink-0 rotate-45 bg-flame-500" />
        </span>
      ))}
    </div>
  );
}

export function Marquee({
  items,
  className,
  reverse = false,
  outlined = false,
  copies = 2,
}) {
  return (
    <div
      className={cn("relative flex overflow-hidden", className)}
      aria-hidden="true"
    >
      <div
        className={cn(
          "flex w-max",
          reverse ? "animate-marquee-rev" : "animate-marquee"
        )}
      >
        <Set items={items} outlined={outlined} copies={copies} />
        <Set items={items} outlined={outlined} copies={copies} />
      </div>
    </div>
  );
}
