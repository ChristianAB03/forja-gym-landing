import { ETIQUETAS_DE_ESTADO } from "@/admin/lib/formato";
import { cn } from "@/lib/utils";

/*
 * Etiquetas de estado del panel. El color NUNCA es la única señal: cada una lleva
 * su texto («Vigente», «Por vencer»…) y un punto. Los colores siguen el sentido
 * habitual (verde, ámbar, rojo) y todos pasan el contraste AA sobre el fondo
 * oscuro del panel.
 *
 * (No se reutiliza `ui/StatusPill`: esa es la píldora «abierto/cerrado» del
 * horario del gimnasio, del sitio público, y depende de su propio reloj.)
 */
const BASE =
  "inline-flex w-fit items-center gap-2 border px-2.5 py-1.5 text-[0.68rem] font-semibold uppercase leading-none tracking-[0.14em] whitespace-nowrap";

const ESTILOS = {
  vigente: {
    caja: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
    punto: "bg-emerald-400",
  },
  por_vencer: {
    caja: "border-amber-500/40 bg-amber-500/10 text-amber-300",
    punto: "bg-amber-400",
  },
  vencida: {
    caja: "border-red-500/40 bg-red-500/10 text-red-300",
    punto: "bg-red-400",
  },
};

function Pill({ caja, punto, children, className }) {
  return (
    <span className={cn(BASE, caja, className)}>
      <span
        aria-hidden="true"
        className={cn("h-1.5 w-1.5 shrink-0 rounded-full", punto)}
      />
      {children}
    </span>
  );
}

/** Estado de una mensualidad: vigente, por vencer o vencida. Sin estado = el cliente aún no tiene ninguna. */
export function EstadoMensualidad({ estado, className }) {
  const estilo = ESTILOS[estado];
  if (!estilo) {
    return (
      <Pill
        caja="border-ink-600 text-steel-300"
        punto="bg-steel-500"
        className={className}
      >
        Sin mensualidad
      </Pill>
    );
  }
  return (
    <Pill caja={estilo.caja} punto={estilo.punto} className={className}>
      {ETIQUETAS_DE_ESTADO[estado]}
    </Pill>
  );
}

/** Estado de un cliente: activo o inactivo. */
export function EstadoCliente({ activo, className }) {
  return activo ? (
    <Pill caja="border-ink-600 text-chalk" punto="bg-chalk" className={className}>
      Activo
    </Pill>
  ) : (
    <Pill
      caja="border-ink-700 bg-ink-900 text-steel-400"
      punto="bg-steel-500"
      className={className}
    >
      Inactivo
    </Pill>
  );
}
