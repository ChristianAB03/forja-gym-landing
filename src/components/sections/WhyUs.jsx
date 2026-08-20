import { motion } from "framer-motion";
import {
  Snowflake,
  Sunrise,
  UserCheck,
  LayoutGrid,
  ClipboardList,
  Users,
} from "lucide-react";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { Media } from "@/components/ui/Media";
import { Stagger } from "@/components/ui/Reveal";
import { staggerItem } from "@/lib/motion";
import { brand, media } from "@/data/site";

const reasons = [
  {
    icon: Sunrise,
    title: "Abrimos 5:00 a. m.",
    body: "Dos jornadas amplias, de madrugada y de tarde, para que el horario deje de ser la excusa.",
  },
  {
    icon: UserCheck,
    title: "Entrenador en piso",
    body: "Siempre hay alguien acompañando. La técnica se corrige desde el primer día, no cuando ya duele.",
  },
  {
    icon: LayoutGrid,
    title: "Tres zonas definidas",
    body: "Musculación, cardio y un área funcional con turf. Cada objetivo tiene su espacio.",
  },
  {
    icon: ClipboardList,
    title: "Rutina desde el día uno",
    body: "Sales de la primera sesión con un plan escrito y adaptado a tu punto de partida.",
  },
  {
    icon: Users,
    title: "Ambiente sin intimidación",
    body: "Gente de todas las edades y niveles. Aquí se empieza desde donde estés.",
  },
];

export function WhyUs() {
  return (
    <section id="por-que" className="relative py-24 md:py-36">
      <div className="shell flex flex-col gap-16">
        <SectionHeader
          index="01"
          eyebrow="Por qué elegirnos"
          title={
            <>
              Un gimnasio pensado
              <br />
              para sostener el hábito
            </>
          }
          lead="La mayoría abandona por falta de acompañamiento, no de ganas. Todo lo que verás abajo existe para resolver eso."
        />

        <Stagger className="grid gap-px bg-ink-800 md:grid-cols-2 lg:grid-cols-3">
          {/* Tarjeta destacada con imagen */}
          <motion.div
            variants={staggerItem}
            className="md:col-span-2 lg:row-span-2"
          >
            <SpotlightCard className="relative h-full min-h-[26rem] border-0">
              <Media
                src={media.plansBg}
                alt={`Zona climatizada de ${brand.full}`}
                className="absolute inset-0 h-full w-full"
                imgClassName="opacity-45"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-[linear-gradient(200deg,transparent_25%,var(--color-ink-950)_92%)]"
              />
              <div className="relative flex h-full flex-col justify-end gap-5 p-8 md:p-10">
                <span className="grid h-11 w-11 place-items-center border border-flame-500/40 bg-ink-950/70 backdrop-blur-sm">
                  <Snowflake size={18} className="text-flame-500" />
                </span>
                <h3 className="font-display text-[clamp(2rem,3.6vw,2.9rem)] text-chalk">
                  Climatizado de punta a punta
                </h3>
                <p className="max-w-[42ch] leading-relaxed text-steel-300">
                  El segundo piso está completamente refrigerado. En el Atlántico
                  eso decide si vuelves mañana o no, y por eso fue lo primero que
                  resolvimos.
                </p>
              </div>
            </SpotlightCard>
          </motion.div>

          {reasons.map(({ icon: Icon, title, body }) => (
            <motion.div key={title} variants={staggerItem}>
              <SpotlightCard className="h-full border-0">
                <div className="flex h-full flex-col gap-4 p-8">
                  <span className="grid h-11 w-11 place-items-center border border-ink-700">
                    <Icon size={17} className="text-flame-500" />
                  </span>
                  <h3 className="mt-1 font-display text-[1.5rem] text-chalk">
                    {title}
                  </h3>
                  <p className="text-[0.92rem] leading-relaxed text-steel-400">
                    {body}
                  </p>
                </div>
              </SpotlightCard>
            </motion.div>
          ))}
        </Stagger>
      </div>
    </section>
  );
}
