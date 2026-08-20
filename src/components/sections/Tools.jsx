import { motion } from "framer-motion";
import {
  Calculator,
  Sparkles,
  LayoutDashboard,
  CalendarClock,
  ShoppingBag,
  CreditCard,
  UserPlus,
  Snowflake,
  ArrowUpRight,
} from "lucide-react";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Stagger } from "@/components/ui/Reveal";
import { staggerItem } from "@/lib/motion";
import { useModal } from "@/lib/modal-context";
import { cn } from "@/lib/utils";

const tools = [
  {
    id: "imc",
    icon: Calculator,
    title: "Diagnóstico corporal",
    body: "IMC, metabolismo basal y calorías objetivo. Termina recomendando el plan que corresponde.",
    featured: true,
  },
  {
    id: "rutina",
    icon: Sparkles,
    title: "Rutina en 60 segundos",
    body: "Cuatro preguntas y una rutina semanal lista, con la opción de dejarnos tus datos.",
    featured: true,
  },
  {
    id: "inscripcion",
    icon: UserPlus,
    title: "Inscripción en línea",
    body: "Formulario completo de matrícula sin tener que pasar por recepción.",
  },
  {
    id: "pagos",
    icon: CreditCard,
    title: "Pagos en línea",
    body: "Nequi, Daviplata, PSE y tarjeta. El pago queda registrado automáticamente.",
  },
  {
    id: "portal",
    icon: LayoutDashboard,
    title: "Portal del cliente",
    body: "Estado de membresía, asistencia del mes, progreso y rutina activa.",
  },
  {
    id: "entrenador",
    icon: CalendarClock,
    title: "Reserva de entrenador",
    body: "Elige profesional, día y hora para una sesión uno a uno.",
  },
  {
    id: "tienda",
    icon: ShoppingBag,
    title: "Tienda de suplementos",
    body: "Catálogo con retiro en el gimnasio o entrega en la ciudad.",
  },
  {
    id: "congelar",
    icon: Snowflake,
    title: "Congelar membresía",
    body: "Pausa tu plan si viajas o te enfermas, sin perder los días pagados.",
  },
];

export function Tools() {
  const { open } = useModal();

  return (
    <section id="herramientas" className="relative py-24 md:py-36">
      <div className="shell flex flex-col gap-14">
        <SectionHeader
          index="09"
          eyebrow="Plataforma"
          title={
            <>
              Todo lo que el sitio
              <br />
              podría hacer por ti
            </>
          }
          lead="Estas pantallas están construidas y son navegables. Muestran cómo funcionaría cada servicio en la versión final."
        />

        <Stagger className="grid gap-px bg-ink-800 sm:grid-cols-2 lg:grid-cols-4">
          {tools.map(({ id, icon: Icon, title, body, featured }) => (
            <motion.button
              key={id}
              variants={staggerItem}
              onClick={() => open(id)}
              className={cn(
                "group relative flex flex-col gap-5 p-8 text-left transition-colors duration-400",
                featured
                  ? "bg-ink-900 hover:bg-ink-850 sm:col-span-2"
                  : "bg-ink-950 hover:bg-ink-900"
              )}
            >
              {featured && (
                <span className="absolute inset-x-0 top-0 h-px bg-flame-500" />
              )}

              <span className="flex items-center justify-between">
                <span
                  className={cn(
                    "grid h-11 w-11 place-items-center border transition-colors duration-400",
                    featured
                      ? "border-flame-500/40 bg-ink-950"
                      : "border-ink-700 group-hover:border-flame-500/50"
                  )}
                >
                  <Icon size={17} className="text-flame-500" />
                </span>
                <ArrowUpRight
                  size={17}
                  className="translate-y-1 text-steel-500 opacity-0 transition-all duration-400 group-hover:translate-y-0 group-hover:text-flame-400 group-hover:opacity-100"
                />
              </span>

              <span className="flex flex-col gap-2.5">
                <span
                  className={cn(
                    "font-display text-chalk",
                    featured ? "text-[2rem]" : "text-[1.45rem]"
                  )}
                >
                  {title}
                </span>
                <span className="max-w-[38ch] text-[0.9rem] leading-relaxed text-steel-400">
                  {body}
                </span>
              </span>
            </motion.button>
          ))}
        </Stagger>
      </div>
    </section>
  );
}
