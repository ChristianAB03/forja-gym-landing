import { Counter } from "@/components/ui/Counter";
import { Stagger } from "@/components/ui/Reveal";
import { staggerItem } from "@/lib/motion";
import { motion } from "framer-motion";
import { stats } from "@/data/site";

export function Stats() {
  return (
    <section id="cifras" className="relative border-y border-ink-800 bg-ink-950">
      <Stagger className="shell grid gap-px bg-ink-800 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <motion.div
            key={s.label}
            variants={staggerItem}
            className="group flex flex-col gap-3 bg-ink-950 py-12 md:py-16"
          >
            <span className="font-display text-[clamp(3.5rem,8vw,5.5rem)] leading-none text-chalk transition-colors duration-500 group-hover:text-flame-500">
              <Counter to={s.value} prefix={s.prefix} />
            </span>
            <span className="eyebrow text-flame-500">{s.label}</span>
            <span className="max-w-[24ch] text-[0.88rem] leading-relaxed text-steel-400">
              {s.note}
            </span>
          </motion.div>
        ))}
      </Stagger>
    </section>
  );
}
