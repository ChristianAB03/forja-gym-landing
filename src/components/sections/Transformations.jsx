import { MoveHorizontal } from "lucide-react";
import {
  ImageComparison,
  ImageComparisonImage,
  ImageComparisonSlider,
} from "@/components/ui/ImageComparison";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Reveal } from "@/components/ui/Reveal";
import { Button } from "@/components/ui/Button";
import { useModal } from "@/lib/modal-context";
import { media } from "@/data/site";

const milestones = [
  {
    week: "Semana 1",
    body: "Valoración, medidas y rutina base. Aprendes los patrones de movimiento.",
  },
  {
    week: "Mes 1",
    body: "Ajuste de cargas y frecuencia. El hábito empieza a sostenerse solo.",
  },
  {
    week: "Mes 3",
    body: "Primer cambio visible de composición corporal y salto de fuerza.",
  },
  {
    week: "Mes 6",
    body: "Nueva planificación por bloques sobre resultados medidos, no percepciones.",
  },
];

export function Transformations() {
  const { open } = useModal();

  return (
    <section
      id="transformaciones"
      className="relative border-y border-ink-800 bg-ink-900 py-24 md:py-36"
    >
      <div className="shell flex flex-col gap-16">
        <SectionHeader
          index="03"
          eyebrow="Resultados"
          title="Cómo se ve un proceso real"
          lead="Ningún cambio ocurre en dos semanas. Así se distribuye un proceso de seis meses con acompañamiento."
        />

        <div className="grid gap-12 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16">
          <Reveal from="scale">
            <figure className="flex flex-col gap-4">
              <ImageComparison
                className="aspect-[4/3] w-full border border-ink-700"
                springOptions={{ bounce: 0.14, duration: 420 }}
                enableHover
              >
                <ImageComparisonImage
                  src={media.before}
                  alt="Antes del proceso"
                  position="left"
                />
                <ImageComparisonImage
                  src={media.after}
                  alt="Después del proceso"
                  position="right"
                />
                <ImageComparisonSlider className="w-0.5 bg-flame-500">
                  <span className="absolute left-1/2 top-1/2 grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-flame-500 text-ink-950 shadow-[0_10px_30px_-6px_var(--color-flame-600)]">
                    <MoveHorizontal size={17} />
                  </span>
                </ImageComparisonSlider>

                <span className="pointer-events-none absolute left-4 top-4 border border-ink-600/70 bg-ink-950/70 px-3 py-1.5 backdrop-blur-sm">
                  <span className="eyebrow text-[0.58rem] text-steel-300">
                    Antes
                  </span>
                </span>
                <span className="pointer-events-none absolute right-4 top-4 border border-flame-500/50 bg-ink-950/70 px-3 py-1.5 backdrop-blur-sm">
                  <span className="eyebrow text-[0.58rem] text-flame-400">
                    Después
                  </span>
                </span>
              </ImageComparison>

              <figcaption className="text-[0.8rem] text-steel-500">
                Mueve el cursor sobre la imagen. Ejemplo de demostración — se
                reemplaza por transformaciones reales con autorización del cliente.
              </figcaption>
            </figure>
          </Reveal>

          <div className="flex flex-col justify-center gap-8">
            <ol className="flex flex-col">
              {milestones.map((m, i) => (
                <Reveal key={m.week} from="left" delay={i * 0.08} as="li">
                  <div className="flex gap-6 border-b border-ink-800 py-6 last:border-0">
                    <span className="font-display text-[0.95rem] leading-none text-flame-500">
                      0{i + 1}
                    </span>
                    <div className="flex flex-col gap-2">
                      <h3 className="font-display text-[1.4rem] text-chalk">
                        {m.week}
                      </h3>
                      <p className="text-[0.92rem] leading-relaxed text-steel-400">
                        {m.body}
                      </p>
                    </div>
                  </div>
                </Reveal>
              ))}
            </ol>

            <Reveal delay={0.2}>
              <Button variant="ghost" onClick={() => open("rutina")}>
                Arma tu rutina en 60 segundos
              </Button>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}
