import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, RotateCcw } from "lucide-react";
import { Modal, DemoNote } from "@/components/ui/Modal";
import { useModal } from "@/lib/modal-context";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Steps } from "./shared";
import { cn } from "@/lib/utils";

const QUESTIONS = [
  {
    key: "goal",
    title: "¿Cuál es tu objetivo?",
    options: [
      { id: "musculo", label: "Ganar masa muscular" },
      { id: "grasa", label: "Perder grasa" },
      { id: "fuerza", label: "Ganar fuerza" },
      { id: "salud", label: "Salud y bienestar" },
    ],
  },
  {
    key: "level",
    title: "¿Cuánta experiencia tienes?",
    options: [
      { id: "principiante", label: "Empiezo desde cero" },
      { id: "intermedio", label: "He entrenado antes" },
      { id: "avanzado", label: "Entreno con constancia" },
    ],
  },
  {
    key: "days",
    title: "¿Cuántos días puedes entrenar?",
    options: [
      { id: 3, label: "3 días" },
      { id: 4, label: "4 días" },
      { id: 5, label: "5 días" },
      { id: 6, label: "6 días" },
    ],
  },
  {
    key: "style",
    title: "¿Con qué te sientes más cómodo?",
    options: [
      { id: "maquinas", label: "Máquinas guiadas" },
      { id: "libre", label: "Peso libre" },
      { id: "funcional", label: "Funcional" },
      { id: "mixto", label: "Un poco de todo" },
    ],
  },
];

/* --- Generador de rutina ------------------------------------------------ */

const POOL = {
  empuje: {
    maquinas: [
      "Press de pecho en máquina",
      "Press militar en máquina",
      "Cruces en polea",
      "Extensión de tríceps en polea",
    ],
    libre: [
      "Press banca con barra",
      "Press militar con mancuernas",
      "Press inclinado",
      "Fondos en paralelas",
    ],
    funcional: [
      "Flexiones con lastre",
      "Press de hombro con kettlebell",
      "Push press",
      "Fondos en banco",
    ],
  },
  jalon: {
    maquinas: [
      "Jalón al pecho",
      "Remo sentado en máquina",
      "Pull over en polea",
      "Curl de bíceps en máquina",
    ],
    libre: [
      "Dominadas asistidas",
      "Remo con barra",
      "Remo con mancuerna",
      "Curl con barra Z",
    ],
    funcional: [
      "Remo invertido en TRX",
      "Dominadas",
      "Remo con kettlebell",
      "Face pull",
    ],
  },
  pierna: {
    maquinas: [
      "Prensa de piernas",
      "Extensión de cuádriceps",
      "Curl femoral",
      "Elevación de gemelos",
    ],
    libre: [
      "Sentadilla con barra",
      "Peso muerto rumano",
      "Zancadas con mancuernas",
      "Hip thrust",
    ],
    funcional: [
      "Sentadilla goblet",
      "Peso muerto a una pierna",
      "Step ups en cajón",
      "Swing con kettlebell",
    ],
  },
  core: {
    maquinas: ["Crunch en máquina", "Rotación de tronco en polea"],
    libre: ["Plancha con lastre", "Rueda abdominal"],
    funcional: ["Plancha", "Dead bug", "Paseo del granjero"],
  },
};

const SPLITS = {
  3: [
    { name: "Cuerpo completo A", blocks: ["pierna", "empuje", "core"] },
    { name: "Cuerpo completo B", blocks: ["jalon", "pierna", "core"] },
    { name: "Cuerpo completo C", blocks: ["empuje", "jalon", "pierna"] },
  ],
  4: [
    { name: "Tren superior A", blocks: ["empuje", "jalon"] },
    { name: "Tren inferior A", blocks: ["pierna", "core"] },
    { name: "Tren superior B", blocks: ["jalon", "empuje"] },
    { name: "Tren inferior B", blocks: ["pierna", "core"] },
  ],
  5: [
    { name: "Empuje", blocks: ["empuje", "core"] },
    { name: "Jalón", blocks: ["jalon"] },
    { name: "Pierna", blocks: ["pierna"] },
    { name: "Tren superior", blocks: ["empuje", "jalon"] },
    { name: "Pierna y core", blocks: ["pierna", "core"] },
  ],
  6: [
    { name: "Empuje A", blocks: ["empuje"] },
    { name: "Jalón A", blocks: ["jalon"] },
    { name: "Pierna A", blocks: ["pierna", "core"] },
    { name: "Empuje B", blocks: ["empuje"] },
    { name: "Jalón B", blocks: ["jalon"] },
    { name: "Pierna B", blocks: ["pierna", "core"] },
  ],
};

const PRESCRIPTION = {
  musculo: { sets: "4", reps: "8–12", rest: "60–90 s" },
  grasa: { sets: "3", reps: "12–15", rest: "45 s" },
  fuerza: { sets: "5", reps: "3–6", rest: "2–3 min" },
  salud: { sets: "3", reps: "10–12", rest: "60 s" },
};

const VOLUME = { principiante: 3, intermedio: 4, avanzado: 5 };

/**
 * Reparte el volumen ENTRE los patrones del día, no de corrido.
 *
 * La versión anterior apilaba todos los ejercicios de todos los bloques y
 * luego cortaba con slice(): como cada bloque aporta 2-4 ejercicios, los
 * últimos desaparecían enteros. Un día "Cuerpo completo" (pierna + empuje +
 * core) para principiante devolvía solo ejercicios de pierna.
 *
 * Ahora se calcula cuántos ejercicios corresponden a cada bloque y se toman
 * de cada uno, garantizando que todos los patrones del día estén presentes.
 */
function buildRoutine({ goal, level, days, style }) {
  const pick = style === "mixto" ? null : style;
  const total = VOLUME[level] + 1;

  return SPLITS[days].map((day) => {
    const blocks = day.blocks;
    // Reparto: al menos uno por bloque; el resto se distribuye por orden.
    const perBlock = blocks.map(() => 1);
    let restantes = Math.max(total - blocks.length, 0);
    let i = 0;
    while (restantes > 0) {
      perBlock[i % blocks.length] += 1;
      restantes -= 1;
      i += 1;
    }

    const exercises = [];
    blocks.forEach((block, bi) => {
      const variant = pick ?? ["libre", "maquinas", "funcional"][bi % 3];
      const list = POOL[block][variant] ?? POOL[block].libre;
      for (let n = 0; n < perBlock[bi] && n < list.length; n++) {
        exercises.push(list[n]);
      }
    });

    return { name: day.name, exercises, ...PRESCRIPTION[goal] };
  });
}

/* --- Componente --------------------------------------------------------- */

export function RoutineModal() {
  const { open } = useModal();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({});
  const [saved, setSaved] = useState(false);

  const done = step >= QUESTIONS.length;
  const routine = done ? buildRoutine(answers) : null;

  const choose = (key, id) => {
    setAnswers((a) => ({ ...a, [key]: id }));
    setTimeout(() => setStep((s) => s + 1), 180);
  };

  const reset = () => {
    setStep(0);
    setAnswers({});
    setSaved(false);
  };

  return (
    <Modal id="rutina" eyebrow="En 60 segundos" title="Arma tu rutina" size="lg">
      <div className="flex flex-col gap-7">
        <Steps total={QUESTIONS.length + 1} current={step} />

        <AnimatePresence mode="wait">
          {!done ? (
            <motion.div
              key={step}
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col gap-6"
            >
              <div className="flex items-baseline gap-3">
                <span className="eyebrow text-flame-500">
                  {String(step + 1).padStart(2, "0")} / {QUESTIONS.length}
                </span>
                <h4 className="font-display text-[1.75rem] text-chalk">
                  {QUESTIONS[step].title}
                </h4>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {QUESTIONS[step].options.map((o) => (
                  <button
                    key={o.id}
                    onClick={() => choose(QUESTIONS[step].key, o.id)}
                    className={cn(
                      "group flex items-center justify-between gap-4 border border-ink-700 p-5 text-left transition-all duration-250",
                      "hover:border-flame-500 hover:bg-ink-850"
                    )}
                  >
                    <span className="text-[1rem] font-500 text-chalk">
                      {o.label}
                    </span>
                    <ArrowRight
                      size={16}
                      className="shrink-0 text-steel-500 transition-all duration-250 group-hover:translate-x-1 group-hover:text-flame-500"
                    />
                  </button>
                ))}
              </div>

              {step > 0 && (
                <button
                  onClick={() => setStep((s) => s - 1)}
                  className="flex items-center gap-2 self-start text-[0.82rem] text-steel-400 transition-colors hover:text-chalk"
                >
                  <ArrowLeft size={14} />
                  Anterior
                </button>
              )}
            </motion.div>
          ) : (
            <motion.div
              key="resultado"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col gap-7"
            >
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-col gap-2">
                  <span className="eyebrow text-flame-500">Tu rutina sugerida</span>
                  <h4 className="font-display text-[2rem] text-chalk">
                    {answers.days} días por semana
                  </h4>
                </div>
                <button
                  onClick={reset}
                  className="flex items-center gap-2 text-[0.82rem] text-steel-400 transition-colors hover:text-chalk"
                >
                  <RotateCcw size={14} />
                  Empezar de nuevo
                </button>
              </div>

              <div className="grid gap-px bg-ink-800 md:grid-cols-2">
                {routine.map((day, i) => (
                  <motion.div
                    key={day.name}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.07, duration: 0.45 }}
                    className="flex flex-col gap-4 bg-ink-950 p-6"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <h5 className="font-display text-[1.35rem] text-chalk">
                        {day.name}
                      </h5>
                      <span className="text-[0.7rem] uppercase tracking-[0.12em] text-steel-500">
                        Día {i + 1}
                      </span>
                    </div>

                    <ul className="flex flex-col gap-2">
                      {day.exercises.map((e) => (
                        <li
                          key={e}
                          className="flex items-baseline justify-between gap-3 border-b border-ink-800 pb-2 text-[0.88rem] last:border-0"
                        >
                          <span className="text-steel-300">{e}</span>
                          <span className="shrink-0 font-display text-[0.85rem] tracking-wide text-flame-500">
                            {day.sets}×{day.reps}
                          </span>
                        </li>
                      ))}
                    </ul>

                    <span className="text-[0.75rem] text-steel-500">
                      Descanso entre series: {day.rest}
                    </span>
                  </motion.div>
                ))}
              </div>

              {saved ? (
                <div className="border border-flame-500/40 bg-ink-850 p-5">
                  <p className="text-[0.9rem] leading-relaxed text-steel-300">
                    Rutina guardada. En la versión final te llegaría al WhatsApp
                    junto con los videos de cada ejercicio.
                  </p>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setSaved(true);
                  }}
                  className="flex flex-col gap-4 border border-ink-700 bg-ink-900 p-6"
                >
                  <span className="font-display text-[1.35rem] text-chalk">
                    Recibe esta rutina en tu WhatsApp
                  </span>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <Field className="flex-1">
                      <Input required placeholder="Tu nombre" />
                    </Field>
                    <Field className="flex-1">
                      <Input required type="tel" placeholder="300 000 0000" />
                    </Field>
                    <Button type="submit">Enviar</Button>
                  </div>
                </form>
              )}

              <Button variant="ghost" onClick={() => open("inscripcion")}>
                Quiero que un entrenador la ajuste por mí
                <ArrowRight size={14} />
              </Button>
            </motion.div>
          )}
        </AnimatePresence>

        <DemoNote>
          Rutina generada automáticamente como demostración. Un entrenador debe
          ajustarla a tu valoración, historial de lesiones y disponibilidad real.
        </DemoNote>
      </div>
    </Modal>
  );
}
