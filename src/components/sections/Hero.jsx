import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowDown, MapPin, Play } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { StatusPill } from "@/components/ui/StatusPill";
import { Media } from "@/components/ui/Media";
import { useModal } from "@/lib/modal-context";
import { brand, media } from "@/data/site";

const line = {
  hidden: { y: "110%" },
  show: (i) => ({
    y: 0,
    transition: { duration: 1.05, delay: 0.12 * i + 0.15, ease: [0.16, 1, 0.3, 1] },
  }),
};

export function Hero() {
  const ref = useRef(null);
  const { open } = useModal();

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end start"],
    // Evita medir durante el layout inicial, que retrasa el primer pintado.
    layoutEffect: false,
  });
  // Solo translateY. El `scale` sobre un raster a pantalla completa obliga
  // al navegador a re-rasterizar la imagen en cada frame; el desplazamiento
  // se compone en GPU y da la misma sensación de profundidad casi gratis.
  const imageY = useTransform(scrollYProgress, [0, 1], ["0%", "22%"]);
  const contentY = useTransform(scrollYProgress, [0, 1], ["0%", "42%"]);
  const contentOpacity = useTransform(scrollYProgress, [0, 0.7], [1, 0]);

  return (
    <section
      id="inicio"
      ref={ref}
      className="relative flex min-h-[100svh] flex-col justify-end overflow-hidden"
    >
      {/* Fondo con parallax */}
      <motion.div
        style={{ y: imageY }}
        className="absolute -inset-x-0 -bottom-[22%] top-0 -z-20 will-change-transform"
      >
        <Media
          src={media.hero}
          srcSet={media.heroSrcSet}
          sizes="100vw"
          alt={`Interior de ${brand.full}`}
          priority
          className="h-full w-full"
          imgClassName="object-center"
        />
      </motion.div>

      {/* Protección de contraste — vertical, sin degradados de color */}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(10,10,9,0.86)_0%,rgba(10,10,9,0.45)_32%,rgba(10,10,9,0.72)_68%,var(--color-ink-950)_100%)]"
      />
      <div
        aria-hidden="true"
        className="grain-layer pointer-events-none absolute inset-0 -z-10 opacity-[0.14] mix-blend-overlay"
      />

      {/* Sello lateral */}
      <div className="pointer-events-none absolute right-6 top-1/2 hidden -translate-y-1/2 xl:block">
        <span className="eyebrow block rotate-90 whitespace-nowrap text-steel-400">
          @{brand.instagram}
        </span>
      </div>

      <motion.div
        style={{ y: contentY, opacity: contentOpacity }}
        className="shell relative z-10 flex flex-col gap-9 pb-16 pt-36 md:pb-20"
      >
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-wrap items-center gap-3"
        >
          <span className="inline-flex items-center gap-2 border border-ink-600/70 bg-ink-950/70 px-3.5 py-2">
            <MapPin size={12} className="text-flame-500" />
            <span className="eyebrow text-[0.6rem] text-chalk">
              {brand.city} · {brand.region}
            </span>
          </span>
          <StatusPill />
        </motion.div>

        <h1 className="font-display text-[clamp(3.4rem,13vw,11rem)] text-chalk">
          {["Forja", "tu cuerpo"].map((text, i) => (
            <span key={text} className="block overflow-hidden">
              <motion.span
                custom={i}
                variants={line}
                initial="hidden"
                animate="show"
                className="block"
              >
                {text}
              </motion.span>
            </span>
          ))}
          <span className="block overflow-hidden">
            <motion.span
              custom={2}
              variants={line}
              initial="hidden"
              animate="show"
              className="block"
            >
              <span className="text-chrome">y tu carácter</span>
            </motion.span>
          </span>
        </h1>

        <div className="flex flex-col gap-9 border-t border-ink-700/60 pt-8 lg:flex-row lg:items-end lg:justify-between">
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.62, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-[44ch] text-[1.05rem] leading-relaxed text-steel-300 md:text-[1.15rem]"
          >
            Musculación, cardio y entrenamiento funcional en el centro de{" "}
            {brand.city}. Abrimos a las 5:00 a. m. para que entrenar entre en tu
            día, no al revés.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.74, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col gap-3 sm:flex-row sm:items-center"
          >
            <Button size="lg" onClick={() => open("visita")}>
              Agenda tu visita gratis
            </Button>
            <Button size="lg" variant="ghost" as="a" href="#instalaciones">
              <Play size={14} className="text-flame-500" />
              Ver instalaciones
            </Button>
          </motion.div>
        </div>

        <motion.a
          href="#cifras"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.2, duration: 0.8 }}
          className="group mt-2 flex items-center gap-3 self-start text-steel-400 hover:text-flame-400"
        >
          <span className="grid h-9 w-9 place-items-center border border-ink-600 transition-colors group-hover:border-flame-500">
            <motion.span
              animate={{ y: [0, 4, 0] }}
              transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
            >
              <ArrowDown size={14} />
            </motion.span>
          </span>
          <span className="eyebrow text-[0.6rem]">Desliza</span>
        </motion.a>
      </motion.div>
    </section>
  );
}
