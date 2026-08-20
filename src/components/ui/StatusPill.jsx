import { cn } from "@/lib/utils";
import { useSchedule } from "@/hooks/useSchedule";

/** Píldora de estado en vivo: abierto/cerrado + próximo cambio. */
export function StatusPill({ className }) {
  const { isOpen, label } = useSchedule();

  return (
    <span
      className={cn(
        "inline-flex items-center gap-2.5 border border-ink-600/80 bg-ink-950/75 px-3.5 py-2",
        className
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          isOpen ? "animate-pulse-ring bg-flame-500" : "bg-steel-500"
        )}
      />
      <span className="eyebrow text-[0.6rem] text-chalk">
        {isOpen ? "Abierto ahora" : "Cerrado"}
      </span>
      <span className="h-3 w-px bg-ink-600" />
      <span className="text-[0.72rem] font-500 text-steel-300">{label}</span>
    </span>
  );
}
