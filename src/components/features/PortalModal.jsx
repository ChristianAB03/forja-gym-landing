import { useState } from "react";
import { motion } from "framer-motion";
import { CalendarCheck, Flame, TrendingUp, QrCode, Snowflake } from "lucide-react";
import { Modal, DemoNote } from "@/components/ui/Modal";
import { useModal } from "@/lib/modal-context";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

/* Datos de muestra del portal */
const member = {
  name: "María Fernanda R.",
  plan: "Premium",
  since: "Marzo 2025",
  expires: "28 de agosto",
  daysLeft: 22,
  streak: 11,
  monthVisits: 17,
  monthGoal: 20,
};

// Últimas 5 semanas de asistencia (1 = asistió)
const attendance = [
  [1, 1, 0, 1, 1, 1, 0],
  [1, 0, 1, 1, 1, 0, 0],
  [1, 1, 1, 0, 1, 1, 0],
  [0, 1, 1, 1, 1, 0, 0],
  [1, 1, 1, 1, 0, 0, 0],
];

const progress = [
  { label: "Peso corporal", from: "78 kg", to: "72,4 kg", pct: 74 },
  { label: "Grasa corporal", from: "26 %", to: "20,8 %", pct: 62 },
  { label: "Press banca", from: "40 kg", to: "57,5 kg", pct: 81 },
  { label: "Sentadilla", from: "60 kg", to: "85 kg", pct: 88 },
];

const tabs = [
  { id: "resumen", label: "Resumen" },
  { id: "progreso", label: "Progreso" },
  { id: "rutina", label: "Mi rutina" },
];

export function PortalModal() {
  const [tab, setTab] = useState("resumen");
  const { open } = useModal();

  return (
    <Modal id="portal" eyebrow="Portal del cliente" title="Tu cuenta" size="lg">
      <div className="flex flex-col gap-7">
        {/* Cabecera de miembro */}
        <div className="flex flex-wrap items-center justify-between gap-5 border border-ink-700 bg-ink-850 p-6">
          <div className="flex items-center gap-4">
            <span className="grid h-14 w-14 shrink-0 place-items-center border border-flame-500/50 bg-ink-950">
              <span className="font-display text-[1.5rem] text-flame-500">MF</span>
            </span>
            <div className="flex flex-col gap-1">
              <span className="font-display text-[1.5rem] text-chalk">
                {member.name}
              </span>
              <span className="text-[0.8rem] text-steel-400">
                Plan {member.plan} · Miembro desde {member.since}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-5">
            <div className="flex flex-col gap-1">
              <span className="eyebrow text-steel-400">Vence</span>
              <span className="font-display text-[1.2rem] text-chalk">
                {member.expires}
              </span>
            </div>
            <span className="grid h-14 w-14 place-items-center border border-ink-600 bg-ink-950">
              <QrCode size={26} className="text-chalk" />
            </span>
          </div>
        </div>

        {/* Pestañas */}
        <div className="flex gap-1 border-b border-ink-800">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "relative px-5 py-3 text-[0.85rem] font-500 transition-colors",
                tab === t.id ? "text-chalk" : "text-steel-400 hover:text-steel-300"
              )}
            >
              {t.label}
              {tab === t.id && (
                <motion.span
                  layoutId="portal-tab"
                  className="absolute inset-x-0 -bottom-px h-0.5 bg-flame-500"
                />
              )}
            </button>
          ))}
        </div>

        {tab === "resumen" && (
          <div className="flex flex-col gap-6">
            <div className="grid gap-px bg-ink-800 sm:grid-cols-3">
              <Metric icon={Flame} value={member.streak} label="Días seguidos" />
              <Metric
                icon={CalendarCheck}
                value={`${member.monthVisits}/${member.monthGoal}`}
                label="Visitas del mes"
              />
              <Metric
                icon={TrendingUp}
                value={`${member.daysLeft}`}
                label="Días restantes"
              />
            </div>

            <div className="flex flex-col gap-4 border border-ink-700 bg-ink-950 p-6">
              <span className="eyebrow text-steel-400">
                Asistencia · últimas 5 semanas
              </span>
              <div className="flex flex-col gap-1.5">
                {attendance.map((week, wi) => (
                  <div key={wi} className="flex gap-1.5">
                    {week.map((d, di) => (
                      <motion.span
                        key={di}
                        initial={{ opacity: 0, scale: 0.7 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: (wi * 7 + di) * 0.012, duration: 0.3 }}
                        className={cn(
                          "h-6 flex-1",
                          d ? "bg-flame-500" : "bg-ink-800"
                        )}
                      />
                    ))}
                  </div>
                ))}
              </div>
              <div className="flex justify-between text-[0.68rem] text-steel-500">
                <span>Lun</span>
                <span>Mar</span>
                <span>Mié</span>
                <span>Jue</span>
                <span>Vie</span>
                <span>Sáb</span>
                <span>Dom</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <Button size="sm" variant="ghost" onClick={() => open("clase")}>
                Reservar clase
              </Button>
              <Button size="sm" variant="ghost" onClick={() => open("pagos")}>
                Renovar membresía
              </Button>
              <Button size="sm" variant="ghost" onClick={() => open("congelar")}>
                <Snowflake size={14} />
                Congelar plan
              </Button>
            </div>
          </div>
        )}

        {tab === "progreso" && (
          <div className="flex flex-col gap-5">
            {progress.map((p, i) => (
              <div
                key={p.label}
                className="flex flex-col gap-3 border-b border-ink-800 pb-5 last:border-0"
              >
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-[0.95rem] font-500 text-chalk">
                    {p.label}
                  </span>
                  <span className="flex items-baseline gap-2.5 font-display tracking-wide">
                    <span className="text-[0.95rem] text-steel-500 line-through">
                      {p.from}
                    </span>
                    <span className="text-[1.25rem] text-flame-500">{p.to}</span>
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden bg-ink-800">
                  <motion.span
                    className="block h-full bg-flame-500"
                    initial={{ width: 0 }}
                    animate={{ width: `${p.pct}%` }}
                    transition={{
                      duration: 0.9,
                      delay: i * 0.08,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                  />
                </div>
              </div>
            ))}
            <p className="text-[0.85rem] leading-relaxed text-steel-400">
              Mediciones tomadas cada cuatro semanas por tu entrenador asignado.
            </p>
          </div>
        )}

        {tab === "rutina" && (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border border-ink-700 bg-ink-950 p-5">
              <div className="flex flex-col gap-1">
                <span className="eyebrow text-flame-500">Rutina activa</span>
                <span className="font-display text-[1.4rem] text-chalk">
                  Torso / Pierna · 4 días
                </span>
              </div>
              <span className="text-[0.8rem] text-steel-400">Semana 3 de 6</span>
            </div>

            {[
              {
                d: "Tren superior A",
                e: [
                  "Press banca",
                  "Remo con barra",
                  "Press militar",
                  "Jalón al pecho",
                ],
              },
              {
                d: "Tren inferior A",
                e: ["Sentadilla", "Peso muerto rumano", "Prensa", "Plancha"],
              },
              {
                d: "Tren superior B",
                e: [
                  "Dominadas asistidas",
                  "Press inclinado",
                  "Remo con mancuerna",
                  "Curl con barra",
                ],
              },
              {
                d: "Tren inferior B",
                e: ["Hip thrust", "Zancadas", "Curl femoral", "Gemelos"],
              },
            ].map((day) => (
              <div
                key={day.d}
                className="flex flex-col gap-3 border border-ink-800 p-5"
              >
                <span className="font-display text-[1.2rem] text-chalk">
                  {day.d}
                </span>
                <ul className="flex flex-wrap gap-2">
                  {day.e.map((x) => (
                    <li
                      key={x}
                      className="border border-ink-700 px-3 py-1.5 text-[0.78rem] text-steel-300"
                    >
                      {x}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}

        <DemoNote>
          Datos de muestra para ilustrar el portal. En la versión final cada cliente
          entra con su documento y ve su propia información.
        </DemoNote>
      </div>
    </Modal>
  );
}

function Metric({ icon: Icon, value, label }) {
  return (
    <div className="flex flex-col gap-2.5 bg-ink-950 p-5">
      <Icon size={16} className="text-flame-500" />
      <span className="font-display text-[2rem] leading-none text-chalk">
        {value}
      </span>
      <span className="text-[0.78rem] text-steel-400">{label}</span>
    </div>
  );
}
