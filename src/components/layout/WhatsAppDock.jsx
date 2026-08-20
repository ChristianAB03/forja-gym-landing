import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  MessageCircle,
  X,
  CalendarCheck,
  Dumbbell,
  Calculator,
} from "lucide-react";
import { brand, whatsappLink } from "@/data/site";
import { useModal } from "@/lib/modal-context";

/**
 * Acceso flotante. Además del WhatsApp pedido, agrupa las tres acciones
 * que más convierten para que nunca queden a más de un toque de distancia.
 */
export function WhatsAppDock() {
  const [expanded, setExpanded] = useState(false);
  const [visible, setVisible] = useState(false);
  const { open, active } = useModal();

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 600);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const actions = [
    {
      icon: CalendarCheck,
      label: "Agendar visita gratis",
      onClick: () => open("visita"),
    },
    { icon: Dumbbell, label: "Clase de prueba", onClick: () => open("clase") },
    { icon: Calculator, label: "Calcular mi IMC", onClick: () => open("imc") },
  ];

  return (
    <AnimatePresence>
      {visible && !active && (
        <motion.div
          key="dock"
          className="fixed bottom-5 right-5 z-[90] flex flex-col items-end gap-3 md:bottom-8 md:right-8"
          initial={{ opacity: 0, scale: 0.85, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.85, y: 20 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        >
          <AnimatePresence>
            {expanded && (
              <motion.div
                key="acciones"
                className="flex flex-col items-end gap-2.5"
                initial="hidden"
                animate="show"
                exit="hidden"
                variants={{
                  hidden: {},
                  show: { transition: { staggerChildren: 0.05 } },
                }}
              >
                {actions.map(({ icon: Icon, label, onClick }) => (
                  <motion.button
                    key={label}
                    onClick={() => {
                      setExpanded(false);
                      onClick();
                    }}
                    variants={{
                      hidden: { opacity: 0, x: 20, scale: 0.9 },
                      show: { opacity: 1, x: 0, scale: 1 },
                    }}
                    className="flex items-center gap-3 border border-ink-700 bg-ink-900/95 py-3 pl-4 pr-3.5 backdrop-blur-xl transition-colors hover:border-flame-500"
                  >
                    <span className="text-[0.8rem] font-500 text-chalk">
                      {label}
                    </span>
                    <Icon size={15} className="text-flame-500" />
                  </motion.button>
                ))}

                <motion.a
                  href={whatsappLink(
                    `Hola ${brand.name}, quiero información sobre los planes de membresía.`
                  )}
                  target="_blank"
                  rel="noreferrer"
                  variants={{
                    hidden: { opacity: 0, x: 20, scale: 0.9 },
                    show: { opacity: 1, x: 0, scale: 1 },
                  }}
                  className="flex items-center gap-3 border border-flame-500 bg-flame-500 py-3 pl-4 pr-3.5 text-ink-950 transition-colors hover:bg-flame-400"
                >
                  <span className="text-[0.8rem] font-700 uppercase tracking-[0.1em]">
                    Escribir por WhatsApp
                  </span>
                  <MessageCircle size={15} />
                </motion.a>
              </motion.div>
            )}
          </AnimatePresence>

          <button
            onClick={() => setExpanded((v) => !v)}
            aria-label={
              expanded ? "Cerrar acciones rápidas" : "Abrir acciones rápidas"
            }
            aria-expanded={expanded}
            className="grid h-14 w-14 place-items-center bg-flame-500 text-ink-950 shadow-[0_18px_46px_-12px_var(--color-flame-600)] transition-all duration-300 hover:scale-105 hover:bg-flame-400 active:scale-95"
          >
            <motion.span
              animate={{ rotate: expanded ? 90 : 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            >
              {expanded ? <X size={22} /> : <MessageCircle size={22} />}
            </motion.span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
