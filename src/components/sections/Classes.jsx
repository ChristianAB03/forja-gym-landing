import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Clock, User, Flame } from "lucide-react";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Chip } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { useModal } from "@/lib/modal-context";
import { useSchedule } from "@/hooks/useSchedule";
import { cn } from "@/lib/utils";
import { classes } from "@/data/site";

const days = [
  { i: 1, short: "Lun" },
  { i: 2, short: "Mar" },
  { i: 3, short: "Mié" },
  { i: 4, short: "Jue" },
  { i: 5, short: "Vie" },
  { i: 6, short: "Sáb" },
];

export function Classes() {
  const { dayIndex } = useSchedule();
  const [day, setDay] = useState(() =>
    dayIndex >= 1 && dayIndex <= 6 ? dayIndex : 1
  );
  const { open } = useModal();

  const shown = classes.filter((c) => c.days.includes(day));

  return (
    <section
      id="clases"
      className="relative border-y border-ink-800 bg-ink-900 py-24 md:py-36"
    >
      <div className="shell flex flex-col gap-14">
        <SectionHeader
          index="07"
          eyebrow="Clases dirigidas"
          title="Agenda semanal"
          lead="Incluidas en el plan Premium. Los cupos son limitados, por eso se reservan desde aquí."
        />

        <div className="flex flex-wrap gap-2.5">
          {days.map((d) => (
            <Chip key={d.i} active={day === d.i} onClick={() => setDay(d.i)}>
              {d.short}
              {d.i === dayIndex && (
                <span className="ml-2 inline-block h-1.5 w-1.5 rounded-full bg-current align-middle" />
              )}
            </Chip>
          ))}
        </div>

        <div className="grid gap-px bg-ink-800 md:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence mode="popLayout">
            {shown.length ? (
              shown.map((c) => (
                <motion.article
                  key={c.id}
                  layout
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                  className="group flex flex-col gap-6 bg-ink-950 p-7 transition-colors duration-400 hover:bg-ink-900"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex flex-col gap-2">
                      <h3 className="font-display text-[1.9rem] text-chalk">
                        {c.name}
                      </h3>
                      <span className="flex items-center gap-2 text-[0.85rem] text-steel-300">
                        <Clock size={13} className="text-flame-500" />
                        {c.time} · {c.duration} min
                      </span>
                    </div>
                    <span
                      className="flex shrink-0 gap-1"
                      title={`Intensidad ${c.intensity}/3`}
                    >
                      {[1, 2, 3].map((n) => (
                        <Flame
                          key={n}
                          size={13}
                          className={
                            n <= c.intensity ? "text-flame-500" : "text-ink-700"
                          }
                        />
                      ))}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-4 border-t border-ink-800 pt-5">
                    <span className="flex items-center gap-2 text-[0.82rem] text-steel-400">
                      <User size={13} />
                      {c.coach}
                    </span>
                    <span className="text-[0.75rem] text-steel-500">
                      {c.spots} cupos
                    </span>
                  </div>

                  <Button
                    size="sm"
                    variant="ghost"
                    className="w-full"
                    onClick={() => open("clase")}
                  >
                    Reservar cupo
                  </Button>
                </motion.article>
              ))
            ) : (
              <motion.p
                key="vacio"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className={cn(
                  "bg-ink-950 p-10 text-center text-steel-400 md:col-span-2 lg:col-span-3"
                )}
              >
                No hay clases dirigidas programadas para este día. El gimnasio sigue
                abierto en su horario habitual.
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
