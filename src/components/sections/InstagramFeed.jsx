import { motion } from "framer-motion";
import { Instagram, ArrowUpRight } from "lucide-react";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Media } from "@/components/ui/Media";
import { Stagger } from "@/components/ui/Reveal";
import { staggerItem } from "@/lib/motion";
import { brand, facilities, instagramUrl } from "@/data/site";

const posts = facilities.slice(0, 6);

export function InstagramFeed() {
  return (
    <section
      id="instagram"
      className="relative border-y border-ink-800 bg-ink-900 py-24 md:py-36"
    >
      <div className="shell flex flex-col gap-14">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeader
            index="10"
            eyebrow="Instagram"
            title="El día a día del gym"
            className="lg:max-w-[36rem]"
          />

          <a
            href={instagramUrl}
            target="_blank"
            rel="noreferrer"
            className="group flex items-center gap-3 border border-ink-700 px-5 py-4 text-chalk transition-colors hover:border-flame-500"
          >
            <Instagram size={17} className="text-flame-500" />
            <span className="text-[0.9rem] font-500">@{brand.instagram}</span>
            <ArrowUpRight
              size={15}
              className="text-steel-400 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
            />
          </a>
        </div>

        <Stagger className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {posts.map((p) => (
            <motion.a
              key={p.id}
              variants={staggerItem}
              href={instagramUrl}
              target="_blank"
              rel="noreferrer"
              className="group relative aspect-square overflow-hidden border border-ink-800"
            >
              <Media
                src={p.src.replace("w=1600", "w=600")}
                alt={p.title}
                className="h-full w-full"
                imgClassName="transition-transform duration-[900ms] ease-out-expo group-hover:scale-110"
              />
              <span className="absolute inset-0 grid place-items-center bg-ink-950/0 opacity-0 backdrop-blur-0 transition-all duration-400 group-hover:bg-ink-950/60 group-hover:opacity-100 group-hover:backdrop-blur-[2px]">
                <Instagram size={20} className="text-chalk" />
              </span>
            </motion.a>
          ))}
        </Stagger>

        <p className="text-[0.8rem] text-steel-500">
          Cuadrícula de demostración. En la versión final se conecta al feed real de
          Instagram y se actualiza sola con cada publicación.
        </p>
      </div>
    </section>
  );
}
