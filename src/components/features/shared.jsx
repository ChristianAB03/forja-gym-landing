import { motion } from "framer-motion";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

/** Confirmación reutilizable tras enviar cualquier formulario de la maqueta. */
export function SuccessState({ title, body, onReset, resetLabel = "Hacer otra" }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-col items-center gap-5 py-8 text-center"
    >
      <span className="grid h-14 w-14 place-items-center border border-flame-500 text-flame-500">
        <Check size={24} />
      </span>
      <h4 className="font-display text-[1.9rem] text-chalk">{title}</h4>
      <p className="max-w-[42ch] leading-relaxed text-steel-300">{body}</p>
      {onReset && (
        <Button variant="ghost" size="sm" onClick={onReset}>
          {resetLabel}
        </Button>
      )}
    </motion.div>
  );
}

export function DayPicker({ days, value, onChange }) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-2">
      {days.map((d) => (
        <button
          key={d.key}
          type="button"
          onClick={() => onChange(d.key)}
          className={cn(
            "flex min-w-[4.5rem] shrink-0 flex-col items-center gap-1 border px-3 py-3 transition-colors duration-250",
            value === d.key
              ? "border-flame-500 bg-flame-500 text-ink-950"
              : "border-ink-700 text-steel-300 hover:border-steel-400 hover:text-chalk"
          )}
        >
          <span className="text-[0.65rem] font-600 uppercase tracking-[0.14em]">
            {d.label}
          </span>
          <span className="font-display text-[1.5rem] leading-none">{d.date}</span>
          <span className="text-[0.65rem] uppercase">{d.month}</span>
        </button>
      ))}
    </div>
  );
}

export function TimePicker({ times, value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2">
      {times.map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => onChange(t)}
          className={cn(
            "border px-4 py-2.5 text-[0.85rem] font-500 transition-colors duration-250",
            value === t
              ? "border-flame-500 bg-flame-500 text-ink-950"
              : "border-ink-700 text-steel-300 hover:border-steel-400 hover:text-chalk"
          )}
        >
          {t}
        </button>
      ))}
    </div>
  );
}

/** Barra de pasos para los flujos de varias pantallas. */
export function Steps({ total, current }) {
  return (
    <div className="flex gap-1.5">
      {Array.from({ length: total }).map((_, i) => (
        <span
          key={i}
          className={cn(
            "h-0.5 flex-1 transition-colors duration-400",
            i <= current ? "bg-flame-500" : "bg-ink-700"
          )}
        />
      ))}
    </div>
  );
}
