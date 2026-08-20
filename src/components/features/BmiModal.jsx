import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Info } from "lucide-react";
import { Modal, DemoNote } from "@/components/ui/Modal";
import { useModal } from "@/lib/modal-context";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Chip } from "@/components/ui/Field";
import { cn } from "@/lib/utils";

const BANDS = [
  { max: 18.5, label: "Bajo peso", tone: "text-flame-300" },
  { max: 25, label: "Peso saludable", tone: "text-flame-400" },
  { max: 30, label: "Sobrepeso", tone: "text-flame-500" },
  { max: 99, label: "Obesidad", tone: "text-flame-600" },
];

const ACTIVITY = [
  { id: 1.2, label: "Sedentario", note: "Poco o nada de ejercicio" },
  { id: 1.375, label: "Ligero", note: "1–3 días por semana" },
  { id: 1.55, label: "Moderado", note: "3–5 días por semana" },
  { id: 1.725, label: "Alto", note: "6–7 días por semana" },
];

const GOALS = [
  { id: "grasa", label: "Perder grasa", delta: -0.2, plan: "Premium" },
  { id: "mantener", label: "Mantener", delta: 0, plan: "Básico" },
  { id: "musculo", label: "Ganar músculo", delta: 0.12, plan: "Personalizado" },
];

export function BmiModal() {
  const { open } = useModal();
  const [sex, setSex] = useState("h");
  const [age, setAge] = useState(28);
  const [height, setHeight] = useState(172);
  const [weight, setWeight] = useState(75);
  const [activity, setActivity] = useState(1.55);
  const [goal, setGoal] = useState("grasa");
  const [computed, setComputed] = useState(false);

  const result = useMemo(() => {
    const h = Number(height) / 100;
    const w = Number(weight);
    const a = Number(age);
    if (!h || !w || !a) return null;

    const bmi = w / (h * h);
    const bmr =
      sex === "h"
        ? 10 * w + 6.25 * Number(height) - 5 * a + 5
        : 10 * w + 6.25 * Number(height) - 5 * a - 161;
    const tdee = bmr * activity;
    const g = GOALS.find((x) => x.id === goal);
    const target = tdee * (1 + g.delta);
    const band = BANDS.find((b) => bmi < b.max);

    // Rango de peso saludable para su estatura
    const min = 18.5 * h * h;
    const max = 24.9 * h * h;

    return {
      bmi,
      band,
      bmr: Math.round(bmr),
      tdee: Math.round(tdee),
      target: Math.round(target),
      protein: Math.round(w * (goal === "musculo" ? 2 : 1.8)),
      range: [Math.round(min), Math.round(max)],
      plan: g.plan,
    };
  }, [sex, age, height, weight, activity, goal]);

  // Posición en la escala 15–35 para el marcador
  const markerPos = result
    ? Math.min(Math.max(((result.bmi - 15) / 20) * 100, 2), 98)
    : 50;

  return (
    <Modal
      id="imc"
      eyebrow="Diagnóstico corporal"
      title="Calcula tu punto de partida"
      size="lg"
    >
      <div className="flex flex-col gap-8">
        <p className="leading-relaxed text-steel-300">
          Con cuatro datos calculamos tu índice de masa corporal, tu metabolismo
          basal y las calorías que necesitas según tu objetivo.
        </p>

        <div className="grid gap-8 lg:grid-cols-2">
          {/* Entradas */}
          <div className="flex flex-col gap-6">
            <Field label="Sexo biológico">
              <div className="flex gap-2">
                <Chip active={sex === "h"} onClick={() => setSex("h")}>
                  Hombre
                </Chip>
                <Chip active={sex === "m"} onClick={() => setSex("m")}>
                  Mujer
                </Chip>
              </div>
            </Field>

            <div className="grid grid-cols-3 gap-4">
              <Field label="Edad">
                <Input
                  type="number"
                  min={14}
                  max={90}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                />
              </Field>
              <Field label="Estatura (cm)">
                <Input
                  type="number"
                  min={120}
                  max={220}
                  value={height}
                  onChange={(e) => setHeight(e.target.value)}
                />
              </Field>
              <Field label="Peso (kg)">
                <Input
                  type="number"
                  min={35}
                  max={220}
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                />
              </Field>
            </div>

            <Field label="Nivel de actividad">
              <Select
                value={activity}
                onChange={(e) => setActivity(Number(e.target.value))}
              >
                {ACTIVITY.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} — {a.note}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Objetivo">
              <div className="flex flex-wrap gap-2">
                {GOALS.map((g) => (
                  <Chip
                    key={g.id}
                    active={goal === g.id}
                    onClick={() => setGoal(g.id)}
                  >
                    {g.label}
                  </Chip>
                ))}
              </div>
            </Field>

            <Button onClick={() => setComputed(true)}>Ver mi diagnóstico</Button>
          </div>

          {/* Resultado */}
          <div
            className={cn(
              "flex flex-col gap-6 border border-ink-700 bg-ink-950 p-6 transition-opacity duration-500",
              computed ? "opacity-100" : "opacity-40"
            )}
          >
            {!computed || !result ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 py-12 text-center">
                <Info size={22} className="text-steel-500" />
                <p className="max-w-[26ch] text-[0.88rem] text-steel-500">
                  Completa tus datos y presiona el botón para ver el resultado.
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-end justify-between gap-4">
                  <div className="flex flex-col gap-1.5">
                    <span className="eyebrow text-steel-400">Tu IMC</span>
                    <span className="font-display text-[3.5rem] leading-none text-chalk">
                      {result.bmi.toFixed(1)}
                    </span>
                  </div>
                  <span className={cn("eyebrow text-right", result.band.tone)}>
                    {result.band.label}
                  </span>
                </div>

                {/* Escala */}
                <div className="flex flex-col gap-2">
                  <div className="relative h-2 w-full overflow-hidden bg-ink-800">
                    <span className="absolute inset-y-0 left-0 w-[17.5%] bg-flame-300/40" />
                    <span className="absolute inset-y-0 left-[17.5%] w-[32.5%] bg-flame-400/70" />
                    <span className="absolute inset-y-0 left-[50%] w-[25%] bg-flame-500/70" />
                    <span className="absolute inset-y-0 left-[75%] w-[25%] bg-flame-700/70" />
                    <motion.span
                      className="absolute -top-1 h-4 w-0.5 bg-chalk"
                      initial={{ left: "50%", opacity: 0 }}
                      animate={{ left: `${markerPos}%`, opacity: 1 }}
                      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                    />
                  </div>
                  <div className="flex justify-between text-[0.65rem] text-steel-500">
                    <span>15</span>
                    <span>18.5</span>
                    <span>25</span>
                    <span>30</span>
                    <span>35</span>
                  </div>
                </div>

                <dl className="grid gap-px bg-ink-800">
                  <Row
                    label="Peso saludable para tu estatura"
                    value={`${result.range[0]} – ${result.range[1]} kg`}
                  />
                  <Row label="Metabolismo basal" value={`${result.bmr} kcal`} />
                  <Row
                    label="Gasto diario estimado"
                    value={`${result.tdee} kcal`}
                  />
                  <Row
                    label="Objetivo calórico"
                    value={`${result.target} kcal`}
                    highlight
                  />
                  <Row
                    label="Proteína sugerida"
                    value={`${result.protein} g / día`}
                  />
                </dl>

                <div className="flex flex-col gap-3 border-t border-ink-800 pt-5">
                  <span className="text-[0.85rem] leading-relaxed text-steel-300">
                    Para este objetivo recomendamos el plan{" "}
                    <strong className="text-flame-400">{result.plan}</strong>.
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => open("inscripcion")}
                  >
                    Inscribirme en el plan {result.plan}
                    <ArrowRight size={14} />
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>

        <DemoNote>
          El IMC es una referencia poblacional: no distingue entre grasa y masa
          muscular, y no reemplaza una valoración profesional. Úsalo como punto de
          partida y consúltalo con tu médico o con el equipo del gimnasio.
        </DemoNote>
      </div>
    </Modal>
  );
}

function Row({ label, value, highlight }) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-4 p-3.5",
        highlight ? "bg-ink-850" : "bg-ink-950"
      )}
    >
      <dt className="text-[0.85rem] text-steel-400">{label}</dt>
      <dd
        className={cn(
          "font-display text-[1.15rem] tracking-wide",
          highlight ? "text-flame-500" : "text-chalk"
        )}
      >
        {value}
      </dd>
    </div>
  );
}
