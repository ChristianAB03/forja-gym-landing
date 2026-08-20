import { motion } from "framer-motion";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Media } from "@/components/ui/Media";
import { Button } from "@/components/ui/Button";
import { Stagger } from "@/components/ui/Reveal";
import { staggerItem } from "@/lib/motion";
import { useModal } from "@/lib/modal-context";
import { coaches } from "@/data/site";

export function Coaches() {
  const { open } = useModal();

  return (
    <section id="equipo" className="relative py-24 md:py-36">
      <div className="shell flex flex-col gap-14">
        <div className="flex flex-col gap-10 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeader
            index="06"
            eyebrow="Equipo"
            title="Quién te va a acompañar"
            lead="Cada entrenador tiene una especialidad. Según tu objetivo, te asignamos con quien mejor te sirva."
            className="lg:max-w-[36rem]"
          />
          <Button variant="ghost" onClick={() => open("entrenador")}>
            Reservar sesión con entrenador
          </Button>
        </div>

        <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {coaches.map((c) => (
            <motion.article
              key={c.id}
              variants={staggerItem}
              className="group relative overflow-hidden border border-ink-800 bg-ink-900"
            >
              <Media
                src={c.src}
                alt={c.role}
                className="aspect-[3/4] w-full"
                imgClassName="grayscale transition-all duration-[900ms] ease-out-expo group-hover:grayscale-0 group-hover:scale-[1.05]"
              />
              <span
                aria-hidden="true"
                className="absolute inset-0 bg-[linear-gradient(180deg,transparent_35%,rgba(10,10,9,0.95)_100%)]"
              />

              <div className="absolute inset-x-0 bottom-0 flex flex-col gap-3 p-5">
                <div className="flex flex-col gap-1.5">
                  <h3 className="font-display text-[1.4rem] text-chalk">
                    {c.name}
                  </h3>
                  <p className="text-[0.85rem] text-steel-300">{c.role}</p>
                </div>

                <div className="flex max-h-0 flex-wrap gap-2 overflow-hidden opacity-0 transition-all duration-500 ease-out-expo group-hover:max-h-20 group-hover:opacity-100">
                  {c.focus.map((f) => (
                    <span
                      key={f}
                      className="border border-ink-600 bg-ink-950/70 px-2.5 py-1 text-[0.68rem] font-600 uppercase tracking-[0.1em] text-steel-300 backdrop-blur-sm"
                    >
                      {f}
                    </span>
                  ))}
                </div>
              </div>
            </motion.article>
          ))}
        </Stagger>

        <p className="text-[0.8rem] text-steel-500">
          Equipo ficticio. Los nombres son inventados y las fotografías son de
          archivo: no corresponden a personas reales vinculadas a este proyecto.
        </p>
      </div>
    </section>
  );
}
