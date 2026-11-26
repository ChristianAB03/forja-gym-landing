import { useEffect, useState } from "react";
import { AnimatePresence, motion, useScroll, useSpring } from "framer-motion";
import { Menu, X, Instagram } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/ui/Logo";
import { Button } from "@/components/ui/Button";
import { StatusPill } from "@/components/ui/StatusPill";
import { brand, instagramUrl } from "@/data/site";

const links = [
  { href: "#horarios", label: "Horarios" },
  { href: "#consulta", label: "Consulta" },
  { href: "#contacto", label: "Contacto" },
];

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const { scrollYProgress } = useScroll({ layoutEffect: false });
  const progress = useSpring(scrollYProgress, {
    stiffness: 260,
    damping: 40,
    mass: 0.3,
  });

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  return (
    <>
      {/* Contenedor pegajoso y sin altura: la cabecera empieza DEBAJO del aviso de
          demostración (sin taparlo), se queda arriba en cuanto el aviso sale de la
          pantalla y no ocupa sitio, así que sigue flotando sobre la imagen. Sin
          aviso, arranca arriba del todo. No hace falta medir su altura. */}
      <div className="sticky top-0 z-[100] h-0">
        <header
          className={cn(
            "absolute inset-x-0 top-0 transition-all duration-500 ease-out-expo",
            scrolled
              ? "border-b border-ink-800 bg-ink-950/88 backdrop-blur-xl"
              : "border-b border-transparent bg-transparent"
          )}
        >
          <div className="shell flex items-center justify-between gap-8 py-4">
            <a
              href="#inicio"
              aria-label={`${brand.name} — inicio`}
              className="shrink-0"
            >
              <Logo />
            </a>

            <nav className="hidden items-center gap-9 lg:flex">
              {links.map((l) => (
                <a
                  key={l.href}
                  href={l.href}
                  className="group relative py-1 text-[0.82rem] font-500 text-steel-300 transition-colors hover:text-chalk"
                >
                  {l.label}
                  <span className="absolute -bottom-0.5 left-0 h-px w-0 bg-flame-500 transition-all duration-400 ease-out-expo group-hover:w-full" />
                </a>
              ))}
            </nav>

            <div className="hidden items-center gap-4 lg:flex">
              <StatusPill />
              <Button size="sm" as="a" href="#consulta">
                Consultar mensualidad
              </Button>
            </div>

            <button
              onClick={() => setMenuOpen(true)}
              aria-label="Abrir menú"
              className="grid h-11 w-11 place-items-center border border-ink-700 text-chalk transition-colors hover:border-flame-500 lg:hidden"
            >
              <Menu size={18} />
            </button>
          </div>

          <motion.div
            style={{ scaleX: progress }}
            className="h-px origin-left bg-flame-500"
          />
        </header>
      </div>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            key="menu-movil"
            /* Por encima del aviso (z-130): el menú a pantalla completa lo cubre
               entero, incluido su botón de cerrar. */
            className="fixed inset-0 z-[140] flex flex-col bg-ink-950 lg:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            <div className="shell flex items-center justify-between py-4">
              <Logo />
              <button
                onClick={() => setMenuOpen(false)}
                aria-label="Cerrar menú"
                className="grid h-11 w-11 place-items-center border border-ink-700 text-chalk"
              >
                <X size={18} />
              </button>
            </div>

            <nav className="shell flex flex-1 flex-col justify-center gap-1">
              {links.map((l, i) => (
                <motion.a
                  key={l.href}
                  href={l.href}
                  onClick={() => setMenuOpen(false)}
                  initial={{ opacity: 0, x: -28 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{
                    delay: 0.06 * i + 0.1,
                    duration: 0.5,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="border-b border-ink-800 py-5 font-display text-[2.5rem] text-chalk"
                >
                  {l.label}
                </motion.a>
              ))}
            </nav>

            <div className="shell flex flex-col gap-4 py-8">
              <StatusPill className="self-start" />
              <Button
                as="a"
                href="#consulta"
                onClick={() => setMenuOpen(false)}
                className="w-full"
              >
                Consultar mensualidad
              </Button>
              <a
                href={instagramUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2.5 text-[0.85rem] text-steel-300"
              >
                <Instagram size={16} />@{brand.instagram}
              </a>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
