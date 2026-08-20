import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Plus } from "lucide-react";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { cn } from "@/lib/utils";
import { faqs } from "@/data/site";

export function Faq() {
  const [openIndex, setOpenIndex] = useState(0);

  return (
    <section id="faq" className="relative py-24 md:py-36">
      <div className="shell grid gap-14 lg:grid-cols-[0.85fr_1.15fr] lg:gap-20">
        <SectionHeader
          index="11"
          eyebrow="Preguntas"
          title={
            <>
              Antes de
              <br />
              tu primera visita
            </>
          }
        />

        <ul className="flex flex-col border-t border-ink-800">
          {faqs.map((f, i) => {
            const isOpen = openIndex === i;
            return (
              <li key={f.q} className="border-b border-ink-800">
                <button
                  onClick={() => setOpenIndex(isOpen ? -1 : i)}
                  aria-expanded={isOpen}
                  className="group flex w-full items-center justify-between gap-6 py-6 text-left"
                >
                  <span
                    className={cn(
                      "font-display text-[1.35rem] transition-colors duration-300 md:text-[1.6rem]",
                      isOpen
                        ? "text-flame-500"
                        : "text-chalk group-hover:text-steel-300"
                    )}
                  >
                    {f.q}
                  </span>
                  <motion.span
                    animate={{ rotate: isOpen ? 45 : 0 }}
                    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                    className={cn(
                      "grid h-9 w-9 shrink-0 place-items-center border transition-colors duration-300",
                      isOpen
                        ? "border-flame-500 text-flame-500"
                        : "border-ink-700 text-steel-400"
                    )}
                  >
                    <Plus size={15} />
                  </motion.span>
                </button>

                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      key={`respuesta-${i}`}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
                      className="overflow-hidden"
                    >
                      <p className="max-w-[62ch] pb-7 pr-12 leading-relaxed text-steel-300">
                        {f.a}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
