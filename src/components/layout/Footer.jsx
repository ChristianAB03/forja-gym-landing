import { Instagram, MapPin, Mail, Clock, ArrowUpRight } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Reveal } from "@/components/ui/Reveal";
import { brand, schedule, whatsappLink, instagramUrl } from "@/data/site";
import { minutesToLabel } from "@/lib/utils";
import { useState } from "react";

const mapSrc = `https://www.openstreetmap.org/export/embed.html?bbox=${
  brand.coords.lng - 0.008
}%2C${brand.coords.lat - 0.006}%2C${brand.coords.lng + 0.008}%2C${
  brand.coords.lat + 0.006
}&layer=mapnik&marker=${brand.coords.lat}%2C${brand.coords.lng}`;

export function Footer() {
  const [sent, setSent] = useState(false);

  return (
    <footer id="contacto" className="relative border-t border-ink-800 bg-ink-950">
      <div className="shell grid gap-14 py-20 lg:grid-cols-[1.1fr_0.9fr] lg:gap-20 lg:py-28">
        {/* Contacto */}
        <div className="flex flex-col gap-10">
          <Reveal>
            <div className="flex flex-col gap-5">
              <span className="eyebrow text-flame-500">Contacto</span>
              <h2 className="font-display text-[clamp(2.4rem,5.5vw,4rem)] text-chalk">
                Pasa por el gimnasio
              </h2>
              <p className="max-w-[46ch] text-steel-300">
                Estamos en el centro de {brand.city}. Escríbenos y coordinamos tu
                visita, o simplemente llega en horario de atención.
              </p>
            </div>
          </Reveal>

          <Reveal delay={0.08}>
            <div className="grid gap-px overflow-hidden border border-ink-800 bg-ink-800 sm:grid-cols-2">
              <InfoTile icon={MapPin} label="Dirección">
                {brand.address}
                <br />
                {brand.city}, {brand.region}
              </InfoTile>
              <InfoTile icon={Instagram} label="Instagram">
                <a href={instagramUrl} target="_blank" rel="noreferrer">
                  @{brand.instagram}
                </a>
              </InfoTile>
              <InfoTile icon={Mail} label="Correo">
                <a href={`mailto:${brand.email}`}>{brand.email}</a>
              </InfoTile>
              <InfoTile icon={Clock} label="Hoy">
                Consulta la tabla de horarios
              </InfoTile>
            </div>
          </Reveal>

          <Reveal delay={0.14}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSent(true);
              }}
              className="flex flex-col gap-5 border border-ink-800 bg-ink-900 p-6 md:p-8"
            >
              <span className="eyebrow text-steel-400">Escríbenos</span>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Nombre">
                  <Input required placeholder="Tu nombre" />
                </Field>
                <Field label="WhatsApp">
                  <Input required type="tel" placeholder="300 000 0000" />
                </Field>
              </div>
              <Field label="Mensaje">
                <Textarea
                  required
                  placeholder="Cuéntanos qué objetivo tienes en mente"
                />
              </Field>
              <div className="flex flex-wrap items-center gap-4">
                <Button type="submit" disabled={sent}>
                  {sent ? "Mensaje registrado" : "Enviar mensaje"}
                </Button>
                {sent && (
                  <span className="text-[0.8rem] text-steel-400">
                    Maqueta de demostración — no se envió nada.
                  </span>
                )}
              </div>
            </form>
          </Reveal>
        </div>

        {/* Mapa + horarios */}
        <div className="flex flex-col gap-8">
          <Reveal from="left">
            <div className="relative aspect-[4/3] overflow-hidden border border-ink-800 grayscale-[0.35] contrast-[1.05]">
              <iframe
                title={`Ubicación de ${brand.full}`}
                src={mapSrc}
                className="h-full w-full border-0 [filter:invert(0.92)_hue-rotate(180deg)]"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          </Reveal>

          <Reveal from="left" delay={0.08}>
            <a
              href={`https://www.openstreetmap.org/?mlat=${brand.coords.lat}&mlon=${brand.coords.lng}#map=17/${brand.coords.lat}/${brand.coords.lng}`}
              target="_blank"
              rel="noreferrer"
              className="group flex items-center justify-between border border-ink-800 bg-ink-900 px-5 py-4 transition-colors hover:border-flame-500"
            >
              <span className="text-[0.85rem] font-500 text-chalk">
                Abrir en el mapa
              </span>
              <ArrowUpRight
                size={17}
                className="text-flame-500 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
              />
            </a>
          </Reveal>

          <Reveal from="left" delay={0.14}>
            <div className="border border-ink-800 bg-ink-900 p-6">
              <span className="eyebrow text-steel-400">Horario de atención</span>
              <ul className="mt-5 flex flex-col gap-0">
                {schedule.map((d) => (
                  <li
                    key={d.day}
                    className="flex items-baseline justify-between gap-4 border-b border-ink-800 py-2.5 last:border-0"
                  >
                    <span className="text-[0.85rem] text-steel-300">{d.label}</span>
                    <span className="text-right font-display text-[0.95rem] tracking-wide text-chalk">
                      {d.blocks.length
                        ? d.blocks
                            .map(
                              ([f, t]) =>
                                `${minutesToLabel(f)} – ${minutesToLabel(t)}`
                            )
                            .join("  ·  ")
                        : "Cerrado"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
        </div>
      </div>

      {/* Barra inferior */}
      <div className="border-t border-ink-800">
        <div className="shell flex flex-col items-center justify-between gap-6 py-8 md:flex-row">
          <Logo />
          <p className="order-last text-center text-[0.78rem] text-steel-500 md:order-none">
            © {new Date().getFullYear()} {brand.full}. {brand.city}, {brand.region}.
          </p>
          <div className="flex items-center gap-3">
            <a
              href={instagramUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="Instagram"
              className="grid h-10 w-10 place-items-center border border-ink-700 text-steel-300 transition-colors hover:border-flame-500 hover:text-flame-400"
            >
              <Instagram size={16} />
            </a>
            <a
              href={whatsappLink(`Hola ${brand.name}, quiero más información.`)}
              target="_blank"
              rel="noreferrer"
              className="grid h-10 place-items-center border border-ink-700 px-4 text-[0.75rem] font-600 uppercase tracking-[0.12em] text-steel-300 transition-colors hover:border-flame-500 hover:text-flame-400"
            >
              WhatsApp
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

function InfoTile({ icon: Icon, label, children }) {
  return (
    <div className="flex flex-col gap-2.5 bg-ink-950 p-6">
      <span className="flex items-center gap-2.5">
        <Icon size={14} className="text-flame-500" />
        <span className="eyebrow text-steel-400">{label}</span>
      </span>
      <span className="text-[0.95rem] leading-relaxed text-chalk">{children}</span>
    </div>
  );
}
