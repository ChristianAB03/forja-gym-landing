import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ModalCtx, useModal } from "@/lib/modal-context";

export function ModalProvider({ children }) {
  const [active, setActive] = useState(null);
  // Marca la primera interacción para montar el módulo diferido de pantallas.
  const [hasOpened, setHasOpened] = useState(false);

  const open = useCallback((id) => {
    setHasOpened(true);
    setActive(id);
  }, []);
  const close = useCallback(() => setActive(null), []);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  useEffect(() => {
    document.body.style.overflow = active ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [active]);

  return (
    <ModalCtx.Provider value={{ active, hasOpened, open, close }}>
      {children}
    </ModalCtx.Provider>
  );
}

export function Modal({ id, title, eyebrow, children, size = "md" }) {
  const { active, close } = useModal();
  const isOpen = active === id;
  const panelRef = useRef(null);
  const previouslyFocused = useRef(null);

  /* Gestión del foco: al abrir se recuerda qué elemento lo tenía y se mueve
     al diálogo; al cerrar se devuelve. Sin esto, quien navega con teclado
     vuelve al principio de la página cada vez que cierra un modal. */
  useEffect(() => {
    if (!isOpen) return;
    previouslyFocused.current = document.activeElement;
    const t = setTimeout(() => panelRef.current?.focus(), 60);
    return () => {
      clearTimeout(t);
      previouslyFocused.current?.focus?.();
    };
  }, [isOpen]);

  /* Foco atrapado: Tab cicla dentro del diálogo en vez de escaparse a la
     página de fondo, que está oculta tras la capa pero sigue siendo tabulable. */
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key !== "Tab" || !panelRef.current) return;
      const focusables = panelRef.current.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  const widths = {
    sm: "max-w-lg",
    md: "max-w-2xl",
    lg: "max-w-4xl",
    xl: "max-w-6xl",
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key={id}
          className="fixed inset-0 z-[120] flex items-end justify-center p-0 sm:items-center sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.28 }}
        >
          <button
            aria-label="Cerrar"
            onClick={close}
            className="absolute inset-0 h-full w-full cursor-default bg-ink-950/85 backdrop-blur-md"
          />

          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            tabIndex={-1}
            className={cn(
              "relative flex max-h-[92dvh] w-full flex-col border border-ink-700 bg-ink-900 shadow-[0_40px_120px_-20px_#000]",
              widths[size]
            )}
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
          >
            <header className="flex items-start justify-between gap-6 border-b border-ink-800 px-6 py-5 md:px-8">
              <div className="flex flex-col gap-2">
                {eyebrow && (
                  <span className="eyebrow text-flame-500">{eyebrow}</span>
                )}
                <h3 className="font-display text-[1.75rem] text-chalk md:text-[2.1rem]">
                  {title}
                </h3>
              </div>
              <button
                onClick={close}
                aria-label="Cerrar"
                className="mt-1 grid h-9 w-9 shrink-0 place-items-center border border-ink-700 text-steel-400 transition-colors hover:border-flame-500 hover:text-flame-400"
              >
                <X size={16} />
              </button>
            </header>

            <div className="overflow-y-auto px-6 py-6 md:px-8 md:py-7">
              {children}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Aviso de que la pantalla es una maqueta, no un sistema en producción. */
export function DemoNote({ children }) {
  return (
    <p className="mt-6 border-t border-ink-800 pt-4 text-[0.78rem] leading-relaxed text-steel-500">
      {children}
    </p>
  );
}
