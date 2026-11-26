import { useEffect, useRef, useState } from "react";
import {
  CalendarClock,
  CircleAlert,
  Hourglass,
  Loader2,
  Phone,
  Search,
  SearchX,
  ServerOff,
  Tag,
  Timer,
  TriangleAlert,
  User,
  Wallet,
  WifiOff,
} from "lucide-react";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Reveal } from "@/components/ui/Reveal";
import { Field, Input } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import {
  Fila,
  MensajeDeConsulta,
  ResultadoDeMensualidad,
} from "@/components/sections/ConsultaResultado";
import {
  FORMATO_CEDULA,
  FORMATO_DIGITOS,
  clasificarErrorDeConsulta,
  consultarMensualidad,
  normalizarCedulaEscrita,
  normalizarDigitosEscritos,
} from "@/lib/consulta";
import { cn } from "@/lib/utils";

/* Lo que mostrará el resultado, anticipado con guiones mientras no hay consulta. */
const CAMPOS_DE_EJEMPLO = [
  { id: "nombre", icon: User, label: "Nombre del cliente" },
  { id: "estado", icon: CircleAlert, label: "Estado de la mensualidad" },
  { id: "vence", icon: CalendarClock, label: "Fecha de vencimiento" },
  { id: "dias", icon: Timer, label: "Días restantes" },
  { id: "plan", icon: Tag, label: "Plan contratado" },
  { id: "valor", icon: Wallet, label: "Valor de renovación" },
  { id: "contacto", icon: Phone, label: "Contacto del gimnasio" },
];

const MENSAJE_CEDULA_LOCAL =
  "Revisa tu número de documento: debe tener entre 5 y 20 números o letras, sin símbolos (los puntos y espacios no importan).";
const MENSAJE_CEDULA_SERVIDOR =
  "El número de documento no tiene un formato válido. Revísalo e inténtalo de nuevo.";
const MENSAJE_DIGITOS =
  "Escribe solo los últimos 4 dígitos del teléfono que registraste en el gimnasio.";

// Si el servicio tarda más de esto, se avisa de que puede estar despertando
// (el hosting gratuito se duerme tras un rato sin visitas y tarda en volver).
const ESPERA_LARGA_MS = 6000;

/** «unos 14 minutos», «1 minuto», «menos de un minuto»; sin dato, «unos minutos». */
function tiempoDeEspera(segundos) {
  if (!Number.isInteger(segundos) || segundos <= 0) return "unos minutos";
  if (segundos < 60) return "menos de un minuto";
  const minutos = Math.ceil(segundos / 60);
  return minutos === 1 ? "1 minuto" : `unos ${minutos} minutos`;
}

/** Qué decirle a la persona en cada fallo (`tipo` viene de clasificarErrorDeConsulta). */
function describirFallo({ tipo, segundos, mensaje }) {
  switch (tipo) {
    case "sin_resultado":
      return {
        icono: SearchX,
        titulo: "No encontramos tu mensualidad",
        rol: "status",
        contacto: true,
        texto:
          "No encontramos información de mensualidad con esos datos. Revisa tu número de documento y los últimos 4 dígitos de tu teléfono; si el problema continúa o no has registrado un teléfono, comunícate con el gimnasio.",
      };
    case "limite":
      return {
        icono: Hourglass,
        titulo: "Has alcanzado el límite de consultas",
        texto: `${mensaje ?? "Has realizado demasiadas consultas en poco tiempo."} Podrás consultar de nuevo en ${tiempoDeEspera(segundos)}.`,
      };
    case "no_disponible":
      return {
        icono: ServerOff,
        titulo: "Servicio no disponible por ahora",
        texto:
          "El servicio de consulta no está disponible temporalmente. Inténtalo de nuevo en unos minutos.",
      };
    case "sin_conexion":
      return {
        icono: WifiOff,
        titulo: "Sin conexión con el servicio",
        texto:
          "No pudimos comunicarnos con el servicio. Revisa tu conexión a internet e inténtalo de nuevo; si continúa, el servicio puede estar temporalmente no disponible.",
      };
    default:
      return {
        icono: TriangleAlert,
        titulo: "No pudimos consultar",
        texto:
          "No fue posible realizar la consulta en este momento. Inténtalo nuevamente.",
      };
  }
}

function MensajeDeFallo({ fallo }) {
  const { icono, titulo, texto, rol, contacto } = describirFallo(fallo);
  return (
    <MensajeDeConsulta icono={icono} titulo={titulo} rol={rol} contacto={contacto}>
      {texto}
    </MensajeDeConsulta>
  );
}

function ErrorDeCampo({ id, children }) {
  return (
    <p
      id={id}
      role="alert"
      className="flex items-start gap-2 text-[0.82rem] leading-relaxed text-red-400"
    >
      <CircleAlert size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
      {children}
    </p>
  );
}

/** Un campo de texto con icono, ayuda y error enlazados. */
function CampoDeConsulta({
  etiqueta,
  ayuda,
  icono: Icono,
  id,
  error,
  className,
  ...propiedades
}) {
  const idAyuda = `${id}-ayuda`;
  const idError = `${id}-error`;
  return (
    <div className="flex flex-col gap-3">
      <Field label={etiqueta} hint={ayuda} hintId={idAyuda}>
        <div className="relative">
          <Icono
            size={17}
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-steel-500"
          />
          {/* Sin `name`: un envío nativo del formulario no puede ponerlo en la URL. */}
          <Input
            autoComplete="off"
            spellCheck="false"
            aria-label={etiqueta}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${idAyuda} ${idError}` : idAyuda}
            className={cn(
              "pl-11 tracking-[0.08em] placeholder:tracking-normal placeholder:normal-case",
              error && "border-red-500/70 focus:border-red-500",
              className
            )}
            {...propiedades}
          />
        </div>
      </Field>
      {error && <ErrorDeCampo id={idError}>{error}</ErrorDeCampo>}
    </div>
  );
}

const SIN_ERRORES = Object.freeze({ cedula: "", digitos: "" });

/**
 * La sección «Consulta tu mensualidad». El visitante escribe su cédula o número
 * de documento y los últimos 4 dígitos de su teléfono registrado y ve el estado
 * de su plan; no hay cuentas, contraseñas, códigos ni sesión.
 *
 * Qué hace este componente:
 *   - valida el formato ANTES de enviar (para no gastar una consulta en un error
 *     de tecleo), pero el backend vuelve a validar y decide todo;
 *   - envía UNA consulta a la vez (un doble clic o dos Intro no la duplican);
 *   - al empezar otra, o al editar un dato, borra el resultado anterior;
 *   - cancela la consulta en vuelo si se edita un dato o se desmonta;
 *   - no guarda NADA en el navegador: ni los datos ni el resultado (ni
 *     localStorage, ni sessionStorage, ni cookies, ni la URL);
 *   - no enseña detalles técnicos: cada fallo tiene un texto pensado para personas.
 *
 * `consultar` se puede sustituir (las pruebas pasan uno falso).
 */
export function MembershipLookup({ consultar = consultarMensualidad }) {
  const [cedula, setCedula] = useState("");
  const [digitos, setDigitos] = useState("");
  const [errores, setErrores] = useState(SIN_ERRORES);
  // { fase: "inactiva" } · { fase: "cargando", lenta } · { fase: "exito", datos } · { fase: "fallo", tipo, … }
  const [consulta, setConsulta] = useState({ fase: "inactiva" });

  const enCurso = useRef(false); // el cerrojo: una sola consulta a la vez
  const numeroDeConsulta = useRef(0); // para ignorar respuestas de consultas ya canceladas
  const controlador = useRef(null);

  function cancelar() {
    numeroDeConsulta.current += 1;
    controlador.current?.abort();
    enCurso.current = false;
  }

  // Al desmontar, la consulta en vuelo se cancela y su respuesta ya no pinta nada.
  useEffect(() => {
    const consultas = numeroDeConsulta;
    const cancelacion = controlador;
    return () => {
      consultas.current += 1;
      cancelacion.current?.abort();
    };
  }, []);

  // Avisa si la espera se alarga. Solo cambia el estado desde el temporizador.
  useEffect(() => {
    if (consulta.fase !== "cargando") return undefined;
    const temporizador = setTimeout(() => {
      setConsulta((actual) =>
        actual.fase === "cargando" ? { ...actual, lenta: true } : actual
      );
    }, ESPERA_LARGA_MS);
    return () => clearTimeout(temporizador);
  }, [consulta.fase]);

  async function enviar(evento) {
    evento.preventDefault();
    if (enCurso.current) return;

    const documento = normalizarCedulaEscrita(cedula);
    const ultimos = normalizarDigitosEscritos(digitos);
    const nuevos = {
      cedula: FORMATO_CEDULA.test(documento) ? "" : MENSAJE_CEDULA_LOCAL,
      digitos: FORMATO_DIGITOS.test(ultimos) ? "" : MENSAJE_DIGITOS,
    };
    setErrores(nuevos);
    if (nuevos.cedula || nuevos.digitos) {
      setConsulta({ fase: "inactiva" });
      return;
    }

    const numero = ++numeroDeConsulta.current;
    const propio = new AbortController();
    controlador.current = propio;
    enCurso.current = true;
    // Empieza de cero: el resultado anterior desaparece mientras se procesa esta consulta.
    setConsulta({ fase: "cargando", lenta: false });

    try {
      const datos = await consultar(
        { cedula: documento, ultimosDigitosTelefono: ultimos },
        { signal: propio.signal }
      );
      if (numero !== numeroDeConsulta.current) return;
      setConsulta({ fase: "exito", datos });
    } catch (error) {
      if (numero !== numeroDeConsulta.current || propio.signal.aborted) return;
      const fallo = clasificarErrorDeConsulta(error);
      if (fallo.tipo === "formato") {
        const enDigitos = fallo.campos.includes("ultimosDigitosTelefono");
        setErrores({
          cedula:
            fallo.campos.includes("cedula") || !enDigitos
              ? MENSAJE_CEDULA_SERVIDOR
              : "",
          digitos: enDigitos ? MENSAJE_DIGITOS : "",
        });
        setConsulta({ fase: "inactiva" });
      } else {
        setConsulta({ fase: "fallo", ...fallo });
      }
    } finally {
      if (numero === numeroDeConsulta.current) enCurso.current = false;
    }
  }

  /** Editar un dato descarta lo que se estaba viendo (o esperando). */
  function descartar(campo) {
    setErrores((actual) => ({ ...actual, [campo]: "" }));
    // El resultado de una persona no se queda en pantalla junto a otros datos.
    if (consulta.fase !== "inactiva") {
      cancelar();
      setConsulta({ fase: "inactiva" });
    }
  }

  function cambiarCedula(evento) {
    setCedula(evento.target.value);
    descartar("cedula");
  }

  function cambiarDigitos(evento) {
    setDigitos(evento.target.value);
    descartar("digitos");
  }

  const cargando = consulta.fase === "cargando";

  return (
    <section id="consulta" className="relative py-24 md:py-32">
      <div className="shell flex flex-col gap-14">
        <SectionHeader
          index="02"
          eyebrow="Consulta de mensualidad"
          title={
            <>
              Consulta tu mensualidad
              <br />
              con tu documento
            </>
          }
          lead="Escribe tu cédula o número de documento y los últimos 4 dígitos de tu teléfono registrado. No necesitas usuario ni contraseña."
          className="lg:max-w-[42rem]"
        />

        <div className="grid gap-px overflow-hidden border border-ink-800 bg-ink-800 lg:grid-cols-2">
          {/* Formulario */}
          <Reveal className="flex flex-col justify-center bg-ink-950 p-7 md:p-10">
            <form onSubmit={enviar} noValidate className="flex flex-col gap-6">
              {/* inputMode "text": el sistema también registra documentos con letras. */}
              <CampoDeConsulta
                id="cedula"
                etiqueta="Cédula o número de documento"
                ayuda="Puedes escribirlo con o sin puntos."
                icono={Search}
                error={errores.cedula}
                value={cedula}
                onChange={cambiarCedula}
                placeholder="Tu número de documento"
                maxLength={32}
                autoCapitalize="characters"
                inputMode="text"
                className="uppercase"
              />
              <CampoDeConsulta
                id="digitos"
                etiqueta="Últimos 4 dígitos de tu teléfono"
                ayuda="Del teléfono que registraste en el gimnasio."
                icono={Phone}
                error={errores.digitos}
                value={digitos}
                onChange={cambiarDigitos}
                placeholder="4 dígitos"
                // Sin maxLength 4: pegar el teléfono entero se rechaza en vez de recortarse.
                maxLength={20}
                inputMode="numeric"
              />

              <Button
                type="submit"
                size="lg"
                disabled={cargando}
                aria-busy={cargando}
                className="w-full sm:w-auto"
              >
                {cargando ? (
                  <>
                    <Loader2
                      size={16}
                      className="animate-spin"
                      aria-hidden="true"
                    />
                    Consultando
                  </>
                ) : (
                  <>
                    <Search size={16} aria-hidden="true" />
                    Consultar mensualidad
                  </>
                )}
              </Button>

              <p className="text-[0.74rem] leading-relaxed text-steel-500">
                Solo usamos estos datos para comprobar que eres tú y mostrarte tu
                mensualidad.
              </p>
            </form>
          </Reveal>

          {/* Espacio de resultado */}
          <div className="bg-ink-900 p-7 md:p-10">
            <div
              aria-live="polite"
              className="flex h-full flex-col justify-center gap-6"
            >
              {consulta.fase === "exito" ? (
                <ResultadoDeMensualidad datos={consulta.datos} />
              ) : consulta.fase === "fallo" ? (
                <MensajeDeFallo fallo={consulta} />
              ) : (
                <>
                  <div className="flex items-center justify-between gap-4">
                    <span className="eyebrow text-steel-400">
                      {cargando ? "Consultando" : "Lo que verás"}
                    </span>
                    {cargando && (
                      <span className="inline-flex items-center gap-2 border border-ink-700 bg-ink-950 px-3 py-1.5">
                        <Loader2
                          size={12}
                          className="animate-spin text-flame-500"
                          aria-hidden="true"
                        />
                        <span className="eyebrow text-[0.58rem] text-steel-300">
                          Buscando tu mensualidad
                        </span>
                      </span>
                    )}
                  </div>

                  <dl
                    aria-busy={cargando}
                    className="flex flex-col divide-y divide-ink-800 border-y border-ink-800"
                  >
                    {CAMPOS_DE_EJEMPLO.map(({ id, icon, label }) => (
                      <Fila key={id} icon={icon} label={label}>
                        <span className="text-steel-500" aria-hidden="true">
                          —
                        </span>
                      </Fila>
                    ))}
                  </dl>

                  <p className="text-[0.78rem] leading-relaxed text-steel-500">
                    {cargando && consulta.lenta
                      ? "El servicio está despertando y puede tardar hasta un minuto en responder. Gracias por esperar."
                      : cargando
                        ? "Estamos buscando tu mensualidad…"
                        : "Al consultar, aquí aparecerá el detalle de tu mensualidad. Solo mostramos tu nombre abreviado y los datos de tu plan: nunca tu documento ni tus datos de contacto."}
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
