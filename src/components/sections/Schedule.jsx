import { motion } from "framer-motion";
import { Activity } from "lucide-react";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Reveal, Stagger } from "@/components/ui/Reveal";
import { staggerItem } from "@/lib/motion";
import { useSchedule } from "@/hooks/useSchedule";
import { cn, minutesToLabel } from "@/lib/utils";
import { schedule, occupancyCurve } from "@/data/site";

export function Schedule() {
  const { dayIndex, isOpen, label, occupancy, occupancyTag } = useSchedule();

  return (
    <section id="horarios" className="relative py-24 md:py-36">
      <div className="shell flex flex-col gap-16">
        <div className="flex flex-col gap-10 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeader
            index="01"
            eyebrow="Horarios"
            title="Dos jornadas, seis días"
            lead="Madrugada y tarde, para que entrenar quepa antes o después del trabajo."
            className="lg:max-w-[36rem]"
          />

          {/* Aforo en vivo — el dato que nadie más muestra */}
          <Reveal from="left">
            <div className="flex min-w-[16rem] flex-col gap-4 border border-ink-800 bg-ink-900 p-6">
              <span className="flex items-center gap-2.5">
                <Activity size={14} className="text-flame-500" />
                <span className="eyebrow text-steel-400">Aforo ahora</span>
              </span>
              <span className="font-display text-[2.4rem] leading-none text-chalk">
                {isOpen ? occupancyTag : "Cerrado"}
              </span>
              <div className="h-1.5 w-full overflow-hidden bg-ink-800">
                <motion.span
                  className="block h-full bg-flame-500"
                  initial={{ width: 0 }}
                  whileInView={{ width: `${Math.round(occupancy * 100)}%` }}
                  viewport={{ once: true }}
                  transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
                />
              </div>
              <span className="text-[0.8rem] text-steel-400">{label}</span>
            </div>
          </Reveal>
        </div>

        <Stagger className="grid gap-px bg-ink-800 sm:grid-cols-2 lg:grid-cols-4">
          {schedule.map((d) => {
            const today = d.day === dayIndex;
            const closed = d.blocks.length === 0;

            return (
              <motion.div
                key={d.day}
                variants={staggerItem}
                className={cn(
                  "relative flex flex-col gap-5 p-7 transition-colors duration-500",
                  today ? "bg-ink-900" : "bg-ink-950",
                  closed && "opacity-55"
                )}
              >
                {today && (
                  <span className="absolute inset-x-0 top-0 h-0.5 bg-flame-500" />
                )}

                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="font-display text-[1.5rem] text-chalk">
                    {d.label}
                  </h3>
                  {today && (
                    <span className="eyebrow text-[0.55rem] text-flame-500">
                      Hoy
                    </span>
                  )}
                </div>

                {closed ? (
                  <span className="text-[0.9rem] text-steel-500">Cerrado</span>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {d.blocks.map(([from, to]) => (
                      <li key={from} className="flex flex-col gap-1.5">
                        <span className="font-display text-[1.15rem] tracking-wide text-chalk">
                          {minutesToLabel(from)} – {minutesToLabel(to)}
                        </span>
                        <span className="text-[0.75rem] text-steel-500">
                          {from < 720
                            ? "Jornada de la mañana"
                            : "Jornada de la tarde"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </motion.div>
            );
          })}
        </Stagger>

        {/* Curva de afluencia */}
        <Reveal>
          <div className="flex flex-col gap-6 border border-ink-800 bg-ink-900 p-7 md:p-9">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-col gap-2">
                <span className="eyebrow text-flame-500">Sugerencia</span>
                <h3 className="font-display text-[1.75rem] text-chalk">
                  Las mejores horas para entrenar
                </h3>
              </div>
              <p className="max-w-[38ch] text-[0.88rem] leading-relaxed text-steel-400">
                Afluencia típica de lunes a viernes. Si buscas el gimnasio vacío, la
                franja de media mañana es la más cómoda.
              </p>
            </div>

            <div className="flex items-end gap-1.5 md:gap-2.5">
              {occupancyCurve.map((slot) => (
                <div
                  key={slot.from}
                  className="flex flex-1 flex-col items-center gap-3"
                >
                  <motion.div
                    className={cn(
                      "w-full",
                      slot.level > 0.8
                        ? "bg-flame-500"
                        : slot.level > 0.6
                          ? "bg-flame-700"
                          : "bg-ink-700"
                    )}
                    initial={{ height: 0 }}
                    whileInView={{ height: `${slot.level * 120}px` }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
                  />
                  <span className="text-center text-[0.62rem] leading-tight text-steel-500 md:text-[0.7rem]">
                    {minutesToLabel(slot.from).replace(":00", "")}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
