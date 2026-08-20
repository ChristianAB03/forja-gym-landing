import { cn } from "@/lib/utils";
import { brand } from "@/data/site";

/**
 * Bloque de identidad — lockup tipográfico propio.
 *
 * No se reconstruye a mano el logotipo del cliente. El monograma es
 * tipografía compuesta, no una imitación de su marca metálica. Para usar el
 * logo original, sustituye el <span> del monograma por una <img> y añade el
 * archivo a `public/`.
 */
export function Logo({ className, compact = false, invert = false }) {
  return (
    <span className={cn("flex items-center gap-3", className)}>
      <span
        aria-hidden="true"
        className={cn(
          "grid h-10 w-10 shrink-0 place-items-center border transition-colors md:h-11 md:w-11",
          invert ? "border-ink-800" : "border-ink-600"
        )}
      >
        <span className="font-display text-[1.35rem] leading-none text-chrome">
          {brand.monogram}
        </span>
      </span>

      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="font-display text-[1.15rem] tracking-[0.02em] text-chalk md:text-[1.3rem]">
            {brand.name}
          </span>
          <span className="eyebrow mt-1 text-[0.55rem] text-steel-400 md:text-[0.6rem]">
            {brand.descriptor}
          </span>
        </span>
      )}
    </span>
  );
}
