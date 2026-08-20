import { useState } from "react";
import { Gift, Copy, Check, Snowflake } from "lucide-react";
import { Modal, DemoNote } from "@/components/ui/Modal";
import { useModal } from "@/lib/modal-context";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea, Chip } from "@/components/ui/Field";
import { SuccessState, DayPicker, TimePicker } from "./shared";
import { useAvailableDays } from "@/hooks/useAvailableDays";
import { coaches, plans, classes, brand, bookingSlots } from "@/data/site";

/* ---------------------------------------------------------------- */
/* Agendar visita gratuita                                           */
/* ---------------------------------------------------------------- */
export function VisitModal() {
  const days = useAvailableDays();
  const [day, setDay] = useState(days[0]?.key);
  const [time, setTime] = useState(bookingSlots[2]);
  const [done, setDone] = useState(false);

  return (
    <Modal id="visita" eyebrow="Sin costo" title="Agenda tu visita">
      {done ? (
        <SuccessState
          title="Visita registrada"
          body="Te esperamos en la fecha seleccionada. Trae ropa deportiva por si quieres probar los equipos el mismo día."
          onReset={() => setDone(false)}
          resetLabel="Agendar otra"
        />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setDone(true);
          }}
          className="flex flex-col gap-7"
        >
          <p className="leading-relaxed text-steel-300">
            Un entrenador te muestra las tres zonas, resuelve tus dudas y hace una
            valoración inicial. Toma unos 30 minutos.
          </p>

          <Field label="Elige el día">
            <DayPicker days={days} value={day} onChange={setDay} />
          </Field>

          <Field label="Elige la hora">
            <TimePicker times={bookingSlots} value={time} onChange={setTime} />
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Nombre completo">
              <Input required placeholder="Tu nombre" />
            </Field>
            <Field label="WhatsApp">
              <Input required type="tel" placeholder="300 000 0000" />
            </Field>
          </div>

          <Field label="¿Cuál es tu objetivo?">
            <Select defaultValue="hipertrofia">
              <option value="hipertrofia">Ganar masa muscular</option>
              <option value="grasa">Perder grasa</option>
              <option value="fuerza">Ganar fuerza</option>
              <option value="salud">Salud y bienestar general</option>
              <option value="funcional">Entrenamiento funcional</option>
            </Select>
          </Field>

          <Button type="submit" className="w-full">
            Confirmar visita
          </Button>

          <DemoNote>
            Maqueta de demostración: no se guarda ni se envía ninguna información.
            En la versión final esto llega al WhatsApp del gimnasio y se agenda
            automáticamente.
          </DemoNote>
        </form>
      )}
    </Modal>
  );
}

/* ---------------------------------------------------------------- */
/* Clase de prueba                                                   */
/* ---------------------------------------------------------------- */
export function TrialClassModal() {
  const days = useAvailableDays();
  const [day, setDay] = useState(days[0]?.key);
  const [pick, setPick] = useState(classes[0].id);
  const [done, setDone] = useState(false);

  return (
    <Modal id="clase" eyebrow="Primera vez sin costo" title="Clase de prueba">
      {done ? (
        <SuccessState
          title="Cupo reservado"
          body="Llega 10 minutos antes para el registro. Si no puedes asistir, avísanos por WhatsApp para liberar el cupo."
          onReset={() => setDone(false)}
          resetLabel="Reservar otra"
        />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setDone(true);
          }}
          className="flex flex-col gap-7"
        >
          <Field label="Elige el día">
            <DayPicker days={days} value={day} onChange={setDay} />
          </Field>

          <Field label="Elige la clase">
            <div className="flex flex-wrap gap-2">
              {classes.map((c) => (
                <Chip
                  key={c.id}
                  active={pick === c.id}
                  onClick={() => setPick(c.id)}
                >
                  {c.name} · {c.time}
                </Chip>
              ))}
            </div>
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Nombre">
              <Input required placeholder="Tu nombre" />
            </Field>
            <Field label="WhatsApp">
              <Input required type="tel" placeholder="300 000 0000" />
            </Field>
          </div>

          <Field label="¿Alguna lesión o condición que debamos saber?">
            <Textarea rows={3} placeholder="Opcional" />
          </Field>

          <Button type="submit" className="w-full">
            Reservar mi cupo
          </Button>
          <DemoNote>Pantalla de demostración.</DemoNote>
        </form>
      )}
    </Modal>
  );
}

/* ---------------------------------------------------------------- */
/* Inscripción                                                       */
/* ---------------------------------------------------------------- */
export function EnrollModal() {
  const [plan, setPlan] = useState("premium");
  const [done, setDone] = useState(false);
  const { open } = useModal();

  return (
    <Modal
      id="inscripcion"
      eyebrow="Matrícula"
      title="Inscríbete en línea"
      size="lg"
    >
      {done ? (
        <SuccessState
          title="Inscripción recibida"
          body="El siguiente paso es el pago. Puedes hacerlo en línea o directamente en recepción el día que llegues."
          onReset={() => open("pagos")}
          resetLabel="Ir a pagar"
        />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setDone(true);
          }}
          className="flex flex-col gap-7"
        >
          <Field label="Plan">
            <div className="grid gap-3 sm:grid-cols-3">
              {plans.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPlan(p.id)}
                  className={`flex flex-col gap-1.5 border p-4 text-left transition-colors duration-250 ${
                    plan === p.id
                      ? "border-flame-500 bg-ink-850"
                      : "border-ink-700 hover:border-steel-400"
                  }`}
                >
                  <span className="font-display text-[1.4rem] text-chalk">
                    {p.name}
                  </span>
                  <span className="text-[0.75rem] text-steel-400">{p.kicker}</span>
                </button>
              ))}
            </div>
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Nombre completo">
              <Input required placeholder="Como aparece en tu documento" />
            </Field>
            <Field label="Documento">
              <Input required placeholder="CC / TI / CE" />
            </Field>
            <Field label="Fecha de nacimiento">
              <Input required type="date" />
            </Field>
            <Field label="WhatsApp">
              <Input required type="tel" placeholder="300 000 0000" />
            </Field>
            <Field label="Correo">
              <Input required type="email" placeholder="tu@correo.com" />
            </Field>
            <Field label="Contacto de emergencia">
              <Input required placeholder="Nombre y teléfono" />
            </Field>
          </div>

          <Field
            label="Condiciones médicas"
            hint="Nos permite adaptar las cargas y evitar ejercicios contraindicados."
          >
            <Textarea
              rows={3}
              placeholder="Lesiones, cirugías, hipertensión, etc. Opcional."
            />
          </Field>

          <label className="flex items-start gap-3 text-[0.85rem] leading-relaxed text-steel-300">
            <input
              type="checkbox"
              required
              className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-flame-500)]"
            />
            Acepto el reglamento interno y el tratamiento de mis datos personales
            conforme a la Ley 1581 de 2012.
          </label>

          <div className="flex flex-col gap-3 sm:flex-row">
            <Button type="submit" className="flex-1">
              Completar inscripción
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => open("pagos")}
              className="flex-1"
            >
              Ver medios de pago
            </Button>
          </div>
          <DemoNote>Pantalla de demostración.</DemoNote>
        </form>
      )}
    </Modal>
  );
}

/* ---------------------------------------------------------------- */
/* Reserva de entrenador                                             */
/* ---------------------------------------------------------------- */
export function CoachModal() {
  const days = useAvailableDays();
  const [coach, setCoach] = useState(coaches[0].id);
  const [day, setDay] = useState(days[0]?.key);
  const [time, setTime] = useState(bookingSlots[5]);
  const [done, setDone] = useState(false);

  return (
    <Modal id="entrenador" eyebrow="Sesión uno a uno" title="Reserva tu entrenador">
      {done ? (
        <SuccessState
          title="Sesión reservada"
          body="Tu entrenador revisará tu historial antes de la sesión para llegar con un plan listo."
          onReset={() => setDone(false)}
          resetLabel="Reservar otra"
        />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setDone(true);
          }}
          className="flex flex-col gap-7"
        >
          <Field label="Entrenador">
            <div className="grid gap-2.5 sm:grid-cols-2">
              {coaches.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCoach(c.id)}
                  className={`flex items-center gap-3 border p-3 text-left transition-colors duration-250 ${
                    coach === c.id
                      ? "border-flame-500 bg-ink-850"
                      : "border-ink-700 hover:border-steel-400"
                  }`}
                >
                  <img
                    src={c.src}
                    alt=""
                    className="h-11 w-11 shrink-0 object-cover grayscale"
                  />
                  <span className="flex flex-col gap-0.5">
                    <span className="text-[0.9rem] font-600 text-chalk">
                      {c.name}
                    </span>
                    <span className="text-[0.75rem] text-steel-400">{c.role}</span>
                  </span>
                </button>
              ))}
            </div>
          </Field>

          <Field label="Día">
            <DayPicker days={days} value={day} onChange={setDay} />
          </Field>

          <Field label="Hora">
            <TimePicker times={bookingSlots} value={time} onChange={setTime} />
          </Field>

          <Field label="Tu nombre">
            <Input required placeholder="Nombre y apellido" />
          </Field>

          <Button type="submit" className="w-full">
            Confirmar sesión
          </Button>
          <DemoNote>Pantalla de demostración.</DemoNote>
        </form>
      )}
    </Modal>
  );
}

/* ---------------------------------------------------------------- */
/* Congelar membresía                                                */
/* ---------------------------------------------------------------- */
export function FreezeModal() {
  const [done, setDone] = useState(false);

  return (
    <Modal id="congelar" eyebrow="Membresía" title="Congelar tu plan">
      {done ? (
        <SuccessState
          title="Congelamiento activo"
          body="Tu membresía queda pausada en las fechas indicadas y los días se suman al final del periodo."
          onReset={() => setDone(false)}
          resetLabel="Hacer otra solicitud"
        />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setDone(true);
          }}
          className="flex flex-col gap-7"
        >
          <div className="flex items-start gap-4 border border-ink-700 bg-ink-850 p-5">
            <Snowflake size={20} className="mt-0.5 shrink-0 text-flame-500" />
            <p className="text-[0.9rem] leading-relaxed text-steel-300">
              Viajes, enfermedad o trabajo: pausas tu plan y no pierdes los días
              pagados. El plan Premium incluye hasta 15 días al año.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Desde">
              <Input required type="date" />
            </Field>
            <Field label="Hasta">
              <Input required type="date" />
            </Field>
          </div>

          <Field label="Motivo">
            <Select defaultValue="viaje">
              <option value="viaje">Viaje</option>
              <option value="salud">Salud o lesión</option>
              <option value="trabajo">Carga laboral</option>
              <option value="otro">Otro</option>
            </Select>
          </Field>

          <Field label="Documento del titular">
            <Input required placeholder="Número de documento" />
          </Field>

          <Button type="submit" className="w-full">
            Solicitar congelamiento
          </Button>
          <DemoNote>Pantalla de demostración.</DemoNote>
        </form>
      )}
    </Modal>
  );
}

/* ---------------------------------------------------------------- */
/* Referidos                                                         */
/* ---------------------------------------------------------------- */
export function ReferralModal() {
  const [copied, setCopied] = useState(false);
  const code = "CENTRAL-2026";

  const copy = () => {
    navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  return (
    <Modal id="referidos" eyebrow="Programa de referidos" title="Trae a un amigo">
      <div className="flex flex-col gap-7">
        <div className="flex items-start gap-4 border border-ink-700 bg-ink-850 p-5">
          <Gift size={20} className="mt-0.5 shrink-0 text-flame-500" />
          <p className="text-[0.9rem] leading-relaxed text-steel-300">
            Cada persona que se inscriba con tu código suma días gratis a tu
            membresía, y ella recibe descuento en su primer mes.
          </p>
        </div>

        <div className="grid gap-px bg-ink-800 sm:grid-cols-3">
          {[
            { n: "01", t: "Comparte tu código", b: "Se genera al inscribirte." },
            {
              n: "02",
              t: "Tu amigo se inscribe",
              b: "Lo presenta en recepción o lo escribe en línea.",
            },
            {
              n: "03",
              t: "Ambos ganan",
              b: "Días extra para ti, descuento para él.",
            },
          ].map((s) => (
            <div key={s.n} className="flex flex-col gap-2 bg-ink-900 p-5">
              <span className="font-display text-[1.1rem] text-flame-500">
                {s.n}
              </span>
              <span className="font-600 text-chalk">{s.t}</span>
              <span className="text-[0.82rem] leading-relaxed text-steel-400">
                {s.b}
              </span>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-3">
          <span className="eyebrow text-steel-400">Tu código de ejemplo</span>
          <div className="flex items-center gap-3 border border-ink-700 bg-ink-950 p-4">
            <span className="flex-1 font-display text-[1.6rem] tracking-[0.1em] text-chalk">
              {code}
            </span>
            <button
              type="button"
              onClick={copy}
              className="flex items-center gap-2 border border-ink-600 px-4 py-2.5 text-[0.78rem] font-600 uppercase tracking-[0.1em] text-steel-300 transition-colors hover:border-flame-500 hover:text-flame-400"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? "Copiado" : "Copiar"}
            </button>
          </div>
        </div>

        <DemoNote>
          Ejemplo de demostración para {brand.full}. Las condiciones exactas las
          define el gimnasio.
        </DemoNote>
      </div>
    </Modal>
  );
}
