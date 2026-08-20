import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { Button } from "@/components/ui/Button";
import { Media } from "@/components/ui/Media";
import { Reveal } from "@/components/ui/Reveal";
import { useModal } from "@/lib/modal-context";
import { brand, media, whatsappLink } from "@/data/site";

export function FinalCta() {
  const ref = useRef(null);
  const { open } = useModal();

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
    layoutEffect: false,
  });
  const y = useTransform(scrollYProgress, [0, 1], ["-12%", "12%"]);

  return (
    <section
      ref={ref}
      className="relative flex min-h-[85svh] items-center overflow-hidden border-t border-ink-800"
    >
      <motion.div style={{ y }} className="absolute inset-[-12%] -z-20">
        <Media
          src={media.ctaBand}
          alt={`Entrenamiento en ${brand.full}`}
          className="h-full w-full"
          imgClassName="grayscale-[0.45]"
        />
      </motion.div>

      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,var(--color-ink-950)_0%,rgba(10,10,9,0.72)_45%,var(--color-ink-950)_100%)]"
      />
      <div
        aria-hidden="true"
        className="grain-layer pointer-events-none absolute inset-0 -z-10 opacity-[0.12] mix-blend-overlay"
      />

      <div className="shell relative z-10 flex flex-col items-center gap-10 py-28 text-center">
        <Reveal from="fade">
          <span className="eyebrow text-flame-500">Da el primer paso</span>
        </Reveal>

        <Reveal delay={0.06}>
          <h2 className="max-w-[16ch] font-display text-[clamp(3rem,10vw,8rem)] text-chalk">
            Empieza hoy tu transformación
          </h2>
        </Reveal>

        <Reveal delay={0.12}>
          <p className="max-w-[50ch] text-[1.05rem] leading-relaxed text-steel-300">
            La primera visita incluye recorrido, valoración y una rutina inicial.
            Sin costo y sin compromiso de inscripción.
          </p>
        </Reveal>

        <Reveal delay={0.18}>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button size="lg" onClick={() => open("visita")}>
              Agenda tu visita gratis
            </Button>
            <Button
              size="lg"
              variant="ghost"
              as="a"
              href={whatsappLink(
                `Hola ${brand.name}, vi la página y quiero agendar una visita.`
              )}
              target="_blank"
              rel="noreferrer"
            >
              Escribir por WhatsApp
            </Button>
          </div>
        </Reveal>

        <Reveal delay={0.24}>
          <p className="text-[0.82rem] text-steel-400">
            {brand.address} · {brand.city}, {brand.region}
          </p>
        </Reveal>
      </div>
    </section>
  );
}
