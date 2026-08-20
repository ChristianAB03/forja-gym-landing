import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Expand, X } from "lucide-react";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Media } from "@/components/ui/Media";
import { Chip } from "@/components/ui/Field";
import { cn } from "@/lib/utils";
import { facilities, facilityZones } from "@/data/site";

export function Facilities() {
  const [zone, setZone] = useState("Todas");
  const [lightbox, setLightbox] = useState(null);

  const shown =
    zone === "Todas" ? facilities : facilities.filter((f) => f.zone === zone);

  const move = useCallback(
    (dir) => {
      setLightbox((i) => {
        if (i === null) return i;
        return (i + dir + shown.length) % shown.length;
      });
    },
    [shown.length]
  );

  useEffect(() => {
    if (lightbox === null) return;
    const onKey = (e) => {
      if (e.key === "Escape") setLightbox(null);
      if (e.key === "ArrowRight") move(1);
      if (e.key === "ArrowLeft") move(-1);
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [lightbox, move]);

  return (
    <section id="instalaciones" className="relative py-24 md:py-36">
      <div className="shell flex flex-col gap-14">
        <div className="flex flex-col gap-10 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeader
            index="02"
            eyebrow="Instalaciones"
            title={
              <>
                Conoce el espacio
                <br />
                antes de venir
              </>
            }
            lead="Segundo piso, climatizado, con tres zonas separadas para que nunca tengas que esperar por una máquina."
            className="lg:max-w-[38rem]"
          />

          <div className="flex flex-wrap gap-2.5">
            {facilityZones.map((z) => (
              <Chip key={z} active={zone === z} onClick={() => setZone(z)}>
                {z}
              </Chip>
            ))}
          </div>
        </div>

        <motion.div
          layout
          className="grid auto-rows-[13rem] grid-cols-2 gap-3 md:auto-rows-[15rem] lg:grid-cols-4 lg:gap-4"
        >
          <AnimatePresence mode="popLayout">
            {shown.map((f, i) => (
              <motion.button
                key={f.id}
                layout
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                onClick={() => setLightbox(i)}
                className={cn(
                  "group relative overflow-hidden border border-ink-800 bg-ink-900 text-left",
                  "transition-colors duration-400 hover:border-flame-500/60",
                  zone === "Todas" ? f.span : ""
                )}
              >
                <Media
                  src={f.src}
                  alt={`${f.zone} — ${f.title}`}
                  className="h-full w-full"
                  imgClassName="transition-transform duration-[1100ms] ease-out-expo group-hover:scale-[1.07]"
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-0 bg-[linear-gradient(180deg,transparent_40%,rgba(10,10,9,0.92)_100%)]"
                />

                <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 md:p-5">
                  <span className="flex flex-col gap-1.5">
                    <span className="eyebrow text-[0.58rem] text-flame-500">
                      {f.zone}
                    </span>
                    <span className="font-display text-[1.15rem] leading-tight text-chalk md:text-[1.35rem]">
                      {f.title}
                    </span>
                  </span>
                  <span className="grid h-8 w-8 shrink-0 translate-y-2 place-items-center border border-ink-600 bg-ink-950/70 opacity-0 backdrop-blur-sm transition-all duration-400 group-hover:translate-y-0 group-hover:opacity-100">
                    <Expand size={13} className="text-chalk" />
                  </span>
                </span>
              </motion.button>
            ))}
          </AnimatePresence>
        </motion.div>

        <p className="text-[0.8rem] text-steel-500">
          Imágenes de referencia para la demostración. Se reemplazan por fotografía
          real del gimnasio en la versión final.
        </p>
      </div>

      {/* Lightbox */}
      <AnimatePresence>
        {lightbox !== null && shown[lightbox] && (
          <motion.div
            key="lightbox"
            className="fixed inset-0 z-[130] flex flex-col bg-ink-950/96 backdrop-blur-lg"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            <div className="flex items-center justify-between gap-4 px-5 py-5 md:px-10">
              <div className="flex flex-col gap-1">
                <span className="eyebrow text-flame-500">
                  {shown[lightbox].zone}
                </span>
                <span className="font-display text-[1.5rem] text-chalk">
                  {shown[lightbox].title}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="hidden text-[0.8rem] text-steel-400 sm:block">
                  {lightbox + 1} / {shown.length}
                </span>
                <button
                  onClick={() => setLightbox(null)}
                  aria-label="Cerrar"
                  className="grid h-11 w-11 place-items-center border border-ink-700 text-chalk transition-colors hover:border-flame-500"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="relative flex flex-1 items-center justify-center px-4 pb-8 md:px-16">
              <motion.div
                key={shown[lightbox].id}
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                className="h-full w-full max-w-6xl"
              >
                <Media
                  src={shown[lightbox].src.replace("w=1600", "w=2000")}
                  alt={shown[lightbox].title}
                  className="h-full w-full bg-transparent"
                  imgClassName="object-contain"
                />
              </motion.div>

              <button
                onClick={() => move(-1)}
                aria-label="Anterior"
                className="absolute left-2 grid h-12 w-12 place-items-center border border-ink-700 bg-ink-950/60 text-chalk backdrop-blur-sm transition-colors hover:border-flame-500 md:left-5"
              >
                <ArrowLeft size={18} />
              </button>
              <button
                onClick={() => move(1)}
                aria-label="Siguiente"
                className="absolute right-2 grid h-12 w-12 place-items-center border border-ink-700 bg-ink-950/60 text-chalk backdrop-blur-sm transition-colors hover:border-flame-500 md:right-5"
              >
                <ArrowRight size={18} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
