import {
  CalendarClock,
  Mail,
  MessageCircle,
  Tag,
  Timer,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { brand, whatsappLink } from "@/data/site";
import {
  ETIQUETAS_DE_ESTADO,
  formatearFechaLarga,
  formatearPesos,
  textoDeDiasRestantes,
} from "@/lib/formatoPublico";
import { cn } from "@/lib/utils";

/*
 * Lo que se enseña cuando la consulta de mensualidad tiene resultado, y los
 * mensajes cuando no lo tiene. Es solo PRESENTACIÓN: el estado, los días, la
 * fecha y el valor vienen del backend ya calculados.
 *
 * Qué NO sale nunca de aquí: la cédula, el teléfono, el correo del cliente ni su
 * historial (la API tampoco los envía). El mensaje de WhatsApp tampoco lleva la
 * cédula ni el nombre: los datos de contacto son los del gimnasio.
 */

/** El color nunca es la única señal: cada estado lleva su texto y un punto. */
const ESTILOS_DE_ESTADO = {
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

export function EtiquetaDeEstado({ estado, className }) {
  const estilo = ESTILOS_DE_ESTADO[estado];
  if (!estilo) return null;
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-2 border px-3 py-2 text-[0.72rem] font-semibold uppercase leading-none tracking-[0.14em] whitespace-nowrap",
        estilo.caja,
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn("h-1.5 w-1.5 shrink-0 rounded-full", estilo.punto)}
      />
      {ETIQUETAS_DE_ESTADO[estado]}
    </span>
  );
}

/** Una fila «etiqueta — valor» del resultado (o del recuadro vacío que lo anticipa). */
export function Fila({ icon: Icon, label, children, className }) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3.5",
        className
      )}
    >
      <dt className="flex items-center gap-3 text-[0.9rem] text-steel-300">
        <Icon size={16} className="shrink-0 text-flame-500" aria-hidden="true" />
        {label}
      </dt>
      <dd className="ml-auto min-w-0 break-words text-right font-display text-[1.05rem] text-chalk">
        {children}
      </dd>
    </div>
  );
}

const MENSAJE_DE_WHATSAPP = `Hola ${brand.name}, necesito ayuda con mi mensualidad.`;

/** Cómo hablar con el gimnasio. Los datos salen de la configuración central (data/site.js). */
export function ContactoDelGimnasio({
  destacado = false,
  titulo = "¿Necesitas ayuda?",
}) {
  return (
    <div className="flex flex-col gap-3">
      <span className="eyebrow text-steel-400">{titulo}</span>
      <div className="flex flex-wrap gap-3">
        <Button
          as="a"
          href={whatsappLink(MENSAJE_DE_WHATSAPP)}
          target="_blank"
          rel="noreferrer"
          size="sm"
          variant={destacado ? "primary" : "ghost"}
        >
          <MessageCircle size={15} aria-hidden="true" />
          Contactar por WhatsApp
        </Button>
        <Button
          as="a"
          href={`mailto:${brand.email}`}
          size="sm"
          variant="ghost"
          className="normal-case tracking-normal"
        >
          <Mail size={15} aria-hidden="true" />
          {brand.email}
        </Button>
      </div>
      {brand.demo && (
        <p className="text-[0.72rem] leading-relaxed text-steel-500">
          Datos de contacto de demostración.
        </p>
      )}
    </div>
  );
}

const AVISOS = {
  por_vencer:
    "Tu mensualidad vence pronto. Comunícate con el gimnasio para renovarla a tiempo.",
  vencida:
    "Tu mensualidad está vencida. Comunícate con el gimnasio para renovarla.",
};

/** El resultado de una consulta correcta. `datos` es la respuesta de la API. */
export function ResultadoDeMensualidad({ datos }) {
  const { cliente, mensualidad } = datos;
  const valor = formatearPesos(mensualidad.valorRenovacion);
  const aviso = AVISOS[mensualidad.estado];

  return (
    <div className="flex flex-col gap-6" data-testid="resultado-de-consulta">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="eyebrow text-steel-400">Tu mensualidad</span>
        <EtiquetaDeEstado estado={mensualidad.estado} />
      </div>

      <h3 className="break-words font-display text-[1.6rem] leading-tight text-chalk">
        Hola, {cliente.nombre}
      </h3>

      <dl className="flex flex-col divide-y divide-ink-800 border-y border-ink-800">
        <Fila icon={CalendarClock} label="Vence el">
          {formatearFechaLarga(mensualidad.fechaVencimiento)}
        </Fila>
        <Fila icon={Timer} label="Días restantes">
          {textoDeDiasRestantes(mensualidad.diasRestantes)}
        </Fila>
        {mensualidad.modalidadNombre && (
          <Fila icon={Tag} label="Plan contratado">
            {mensualidad.modalidadNombre}
          </Fila>
        )}
        <Fila icon={Wallet} label="Valor de renovación">
          {valor ?? (
            <span className="font-sans text-[0.85rem] text-steel-400">
              Consúltalo con el gimnasio
            </span>
          )}
        </Fila>
      </dl>

      {aviso && (
        <p className="border-l-2 border-flame-500 bg-ink-950 px-4 py-3 text-[0.85rem] leading-relaxed text-chalk">
          {aviso}
        </p>
      )}

      <ContactoDelGimnasio destacado={Boolean(aviso)} />
    </div>
  );
}

/**
 * Un mensaje en lugar del resultado (sin resultado, límite alcanzado, servicio
 * caído…). Nunca lleva detalles técnicos: solo lo que la persona puede hacer.
 */
export function MensajeDeConsulta({
  icono: Icono,
  titulo,
  children,
  rol = "alert",
  contacto = false,
}) {
  return (
    <div className="flex flex-col gap-6">
      <div
        role={rol}
        className="flex items-start gap-3 border border-ink-700 bg-ink-950 p-4"
      >
        <Icono
          size={18}
          className="mt-0.5 shrink-0 text-flame-500"
          aria-hidden="true"
        />
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="font-display text-[1.05rem] text-chalk">{titulo}</p>
          <p className="text-[0.88rem] leading-relaxed text-steel-300">
            {children}
          </p>
        </div>
      </div>
      {contacto && <ContactoDelGimnasio />}
    </div>
  );
}
