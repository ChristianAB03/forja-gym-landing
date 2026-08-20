import { cn } from "@/lib/utils";
import { Reveal } from "./Reveal";

/**
 * Encabezado de sección del sistema: índice + eyebrow, título display, entradilla.
 * El índice numerado da ritmo editorial y ayuda a orientarse en una página larga.
 */
export function SectionHeader({
  index,
  eyebrow,
  title,
  lead,
  align = "left",
  className,
  children,
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-6",
        align === "center" && "items-center text-center",
        className
      )}
    >
      <Reveal from="fade">
        <div className="flex items-center gap-4">
          {index && <span className="eyebrow text-flame-500">{index}</span>}
          <span className="h-px w-10 bg-ink-600" />
          <span className="eyebrow text-steel-400">{eyebrow}</span>
        </div>
      </Reveal>

      <Reveal delay={0.06}>
        <h2
          className={cn(
            "font-display text-[clamp(2.6rem,7vw,5.25rem)] text-chalk",
            align === "center" && "mx-auto max-w-[18ch]"
          )}
        >
          {title}
        </h2>
      </Reveal>

      {lead && (
        <Reveal delay={0.12}>
          <p
            className={cn(
              "max-w-[52ch] text-[1.0625rem] leading-relaxed text-steel-300",
              align === "center" && "mx-auto"
            )}
          >
            {lead}
          </p>
        </Reveal>
      )}

      {children}
    </div>
  );
}
