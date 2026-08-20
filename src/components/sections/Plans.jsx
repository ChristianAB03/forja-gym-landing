import { motion } from "framer-motion";
import { Check, ArrowRight } from "lucide-react";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Button } from "@/components/ui/Button";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { Stagger, Reveal } from "@/components/ui/Reveal";
import { staggerItem } from "@/lib/motion";
import { useModal } from "@/lib/modal-context";
import { cn } from "@/lib/utils";
import { plans } from "@/data/site";

export function Plans() {
  const { open } = useModal();

  return (
    <section
      id="planes"
      className="relative border-y border-ink-800 bg-ink-900 py-24 md:py-36"
    >
      <div className="shell flex flex-col gap-16">
        <SectionHeader
          index="05"
          eyebrow="Planes"
          title="Elige cómo quieres entrenar"
          lead="Tres niveles de acompañamiento. El valor se confirma en el gimnasio o por WhatsApp, según la promoción vigente."
          align="center"
        />

        <Stagger className="grid items-stretch gap-5 lg:grid-cols-3 lg:gap-6">
          {plans.map((plan) => (
            <motion.div key={plan.id} variants={staggerItem} className="flex">
              <SpotlightCard
                className={cn(
                  "flex w-full flex-col",
                  plan.featured
                    ? "border-flame-500/60 bg-ink-950 lg:-my-4"
                    : "bg-ink-950"
                )}
                spotlightColor={
                  plan.featured
                    ? "color-mix(in oklch, var(--color-flame-500) 30%, transparent)"
                    : undefined
                }
              >
                {plan.featured && (
                  <span className="absolute inset-x-0 top-0 h-0.5 bg-flame-500" />
                )}

                <div className="flex h-full flex-col gap-7 p-8 md:p-9">
                  <div className="flex flex-col gap-3">
                    <span
                      className={cn(
                        "eyebrow",
                        plan.featured ? "text-flame-500" : "text-steel-400"
                      )}
                    >
                      {plan.kicker}
                    </span>
                    <h3 className="font-display text-[clamp(2.4rem,4vw,3.2rem)] text-chalk">
                      {plan.name}
                    </h3>
                    <p className="text-[0.93rem] leading-relaxed text-steel-400">
                      {plan.description}
                    </p>
                  </div>

                  <ul className="flex flex-1 flex-col gap-3.5 border-t border-ink-800 pt-7">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-3">
                        <Check
                          size={15}
                          className={cn(
                            "mt-1 shrink-0",
                            plan.featured ? "text-flame-500" : "text-steel-400"
                          )}
                        />
                        <span className="text-[0.9rem] leading-relaxed text-steel-300">
                          {f}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <Button
                    variant={plan.featured ? "primary" : "ghost"}
                    className="w-full"
                    onClick={() => open("inscripcion")}
                  >
                    Quiero este plan
                    <ArrowRight size={14} />
                  </Button>
                </div>
              </SpotlightCard>
            </motion.div>
          ))}
        </Stagger>

        <Reveal>
          <div className="flex flex-col items-center gap-5 border border-ink-800 bg-ink-950 p-8 text-center md:flex-row md:justify-between md:text-left">
            <div className="flex flex-col gap-2">
              <h3 className="font-display text-[1.6rem] text-chalk">
                Trae a un amigo y ambos ganan
              </h3>
              <p className="max-w-[52ch] text-[0.9rem] leading-relaxed text-steel-400">
                Por cada persona que se inscriba con tu código, los dos reciben días
                adicionales de membresía. Sin límite de referidos.
              </p>
            </div>
            <Button variant="ghost" onClick={() => open("referidos")}>
              Ver cómo funciona
            </Button>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
