import { ArrowLeft, Check, LoaderCircle, Search } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "@/admin/auth/useAuth";
import { CampoDeTexto } from "@/admin/components/CampoDeTexto";
import { EstadoCliente, EstadoMensualidad } from "@/admin/components/EstadoPill";
import { Aviso, Cargando, ErrorDeCarga } from "@/admin/components/Estados";
import { PageHeader } from "@/admin/components/PageHeader";
import { useBusqueda } from "@/admin/hooks/useBusqueda";
import { useConsulta } from "@/admin/hooks/useConsulta";
import { useEnvio } from "@/admin/hooks/useEnvio";
import { CODIGOS_DE_SITUACION_CAMBIADA, describirError } from "@/admin/lib/errores";
import {
  ETIQUETAS_DE_SITUACION,
  formatearCodigo,
  formatearFecha,
  formatearPesos,
  nombreDeModalidad,
  textoDeDias,
  textoDeDuracion,
} from "@/admin/lib/formato";
import { LONGITUD_MAXIMA_BUSQUEDA, leerBusqueda } from "@/admin/lib/parametros";
import {
  RUTA_CLIENTE_NUEVO,
  RUTA_MENSUALIDADES,
  rutaDeCliente,
} from "@/admin/rutas";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { cn } from "@/lib/utils";

const ID_VALIDO = /^[0-9a-f]{24}$/i;
const MINIMO_BUSQUEDA = 2;

const TIPOS = {
  registro: {
    titulo: "Registrar",
    ayuda: "Primera mensualidad del cliente, o una con fecha de inicio propia.",
    ruta: "/api/admin/mensualidades",
    confirmar: "Confirmar y registrar la mensualidad",
    terminado: "Mensualidad registrada",
  },
  renovacion: {
    titulo: "Renovar",
    ayuda: "Continúa la mensualidad anterior: el sistema fija la fecha de inicio.",
    ruta: "/api/admin/mensualidades/renovar",
    confirmar: "Confirmar y renovar la mensualidad",
    terminado: "Mensualidad renovada",
  },
};

/** Cómo empieza la nueva mensualidad, explicado a partir de la situación que devuelve el backend. */
function explicarInicio(vista) {
  if (!vista.inicioCalculado) return "Fecha de inicio elegida por ti.";
  switch (vista.situacionPrevia) {
    case "sin_mensualidades":
      return "Es su primera mensualidad: empieza hoy.";
    case "vencida":
      return "La anterior ya venció: la nueva empieza hoy.";
    default:
      return "La anterior sigue en curso: la nueva empieza el día siguiente a su vencimiento.";
  }
}

/* ------------------------------------------------------------------ */
/* Paso 1: elegir al cliente                                           */
/* ------------------------------------------------------------------ */

function BuscadorDeCliente({ alElegir }) {
  const { api } = useAuth();
  const [aplicado, setAplicado] = useState("");
  const busqueda = useBusqueda({ aplicado, alAplicar: setAplicado });
  const q = leerBusqueda(aplicado);

  const { datos, error, cargando } = useConsulta(
    (signal) =>
      q.length < MINIMO_BUSQUEDA
        ? Promise.resolve(null)
        : api
            .get(
              `/api/admin/clientes?${new URLSearchParams({ q, activo: "true", limite: "6" })}`,
              { signal }
            )
            .then((r) => r.data),
    [q]
  );

  return (
    <div>
      <label htmlFor="buscar-cliente" className="eyebrow text-steel-400">
        Buscar cliente
      </label>
      <div className="relative mt-2.5">
        <Search
          className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-steel-400"
          aria-hidden="true"
        />
        <Input
          id="buscar-cliente"
          type="search"
          value={busqueda.texto}
          onChange={(evento) => busqueda.cambiar(evento.target.value)}
          onKeyDown={(evento) => {
            if (evento.key === "Enter") {
              evento.preventDefault();
              busqueda.aplicarYa();
            }
          }}
          maxLength={LONGITUD_MAXIMA_BUSQUEDA}
          placeholder="Nombre, documento o código"
          autoComplete="off"
          spellCheck={false}
          className="pl-11"
        />
      </div>
      <p className="mt-2 text-[0.78rem] text-steel-500">
        Solo aparecen clientes activos. Escribe al menos {MINIMO_BUSQUEDA}{" "}
        caracteres.
      </p>

      <div aria-live="polite" className="mt-4">
        {error && <ErrorDeCarga error={error} titulo="No se pudo buscar" />}
        {!error && q.length >= MINIMO_BUSQUEDA && cargando && (
          <Cargando etiqueta="Buscando…" className="py-4" />
        )}
        {!error && !cargando && datos && datos.items.length === 0 && (
          <p className="border border-dashed border-ink-600 px-4 py-4 text-[0.9rem] text-steel-300">
            Ningún cliente activo coincide con «{q}».
          </p>
        )}
        {!error && datos && datos.items.length > 0 && (
          <ul className="divide-y divide-ink-800 border border-ink-700">
            {datos.items.map((cliente) => (
              <li key={cliente.id}>
                <button
                  type="button"
                  onClick={() => alElegir(cliente.id)}
                  className="flex w-full flex-col gap-1 px-4 py-3.5 text-left transition-colors hover:bg-ink-900 focus-visible:bg-ink-900 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="font-semibold text-chalk">{cliente.nombre}</span>
                  <span className="flex flex-wrap items-center gap-3 text-[0.82rem] text-steel-300">
                    <code className="font-mono tracking-[0.06em]">
                      {formatearCodigo(cliente.codigoCliente)}
                    </code>
                    <EstadoMensualidad
                      estado={cliente.ultimaMensualidad?.estado ?? null}
                    />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Paso 3: la vista previa                                             */
/* ------------------------------------------------------------------ */

function VistaPrevia({ vista }) {
  return (
    <div className="border border-ink-600 bg-ink-900 p-5 sm:p-7">
      <p className="eyebrow text-flame-400">Revisa antes de confirmar</p>

      <dl className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2">
        <div>
          <dt className="eyebrow text-steel-400">Plan</dt>
          <dd className="mt-1.5 text-[1.1rem] font-semibold text-chalk">
            {vista.tarifa.nombre} · {textoDeDuracion(vista.tarifa.duracionMeses)}
          </dd>
        </div>
        <div>
          <dt className="eyebrow text-steel-400">Valor a cobrar</dt>
          <dd className="font-display mt-1 text-[2.4rem] leading-none text-chalk">
            {formatearPesos(vista.valor)}
          </dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="eyebrow text-steel-400">Período</dt>
          <dd className="mt-1.5 text-[1.05rem] text-chalk">
            <strong className="font-semibold">
              {formatearFecha(vista.periodo.fechaInicio)}
            </strong>
            {"  →  "}
            <strong className="font-semibold">
              {formatearFecha(vista.periodo.fechaVencimiento)}
            </strong>
            <span className="mt-1 block text-[0.85rem] text-steel-300">
              {explicarInicio(vista)}
              {vista.inicioEnElFuturo ? " Todavía no ha empezado." : ""}
            </span>
          </dd>
        </div>
        <div>
          <dt className="eyebrow text-steel-400">Situación actual</dt>
          <dd className="mt-1.5 text-[0.95rem] text-chalk">
            {ETIQUETAS_DE_SITUACION[vista.situacionPrevia]}
          </dd>
        </div>
        <div>
          <dt className="eyebrow text-steel-400">Quedará</dt>
          <dd className="mt-1.5">
            <EstadoMensualidad estado={vista.estadoResultante} />
          </dd>
        </div>
      </dl>

      {vista.mensualidadPrevia && (
        <p className="mt-6 border-t border-ink-700 pt-5 text-[0.85rem] leading-relaxed text-steel-300">
          Mensualidad anterior:{" "}
          {nombreDeModalidad(
            vista.mensualidadPrevia.modalidad,
            vista.mensualidadPrevia.modalidadNombre
          )}
          , del {formatearFecha(vista.mensualidadPrevia.fechaInicio)} al{" "}
          {formatearFecha(vista.mensualidadPrevia.fechaVencimiento)} (
          {textoDeDias(vista.mensualidadPrevia.diasRestantes).toLowerCase()}). No se
          modifica: la nueva es un registro aparte.
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* La página                                                           */
/* ------------------------------------------------------------------ */

/**
 * Registrar o renovar una mensualidad, en tres pasos que se ven a la vez:
 *   1. el cliente;   2. el plan (y, solo al registrar, una fecha de inicio);
 *   3. la VISTA PREVIA que calcula el backend, que se confirma o se descarta.
 *
 * El administrador elige una MODALIDAD; el precio y el vencimiento los pone el
 * backend y se muestran antes de confirmar. Lo único que se envía es
 * { clienteId, modalidad, fechaInicio }: jamás un valor ni un vencimiento. Se
 * envía la fecha de inicio que se vio, así, si otra persona renovó mientras
 * tanto, el servidor lo detecta y avisa en vez de cobrar dos veces.
 */
export function MensualidadNuevaPage() {
  const { api } = useAuth();
  const [parametros] = useSearchParams();
  const { enviando, ejecutar } = useEnvio();

  const clienteDeLaUrl = ID_VALIDO.test(parametros.get("cliente") ?? "")
    ? parametros.get("cliente")
    : null;
  const tipoDeLaUrl = parametros.get("tipo") === "renovacion" ? "renovacion" : null;

  const [clienteId, setClienteId] = useState(clienteDeLaUrl);
  const [tipoElegido, setTipoElegido] = useState(null);
  const [modalidad, setModalidad] = useState(null);
  const [fechaInicio, setFechaInicio] = useState("");
  const [errorDeEnvio, setErrorDeEnvio] = useState(null); // { mensaje, codigo }
  const [terminado, setTerminado] = useState(null);

  const tarifas = useConsulta(
    (signal) =>
      api.get("/api/admin/tarifas", { signal }).then((r) => r.data.tarifas),
    []
  );
  const ficha = useConsulta(
    (signal) =>
      clienteId
        ? api
            .get(
              `/api/admin/clientes/${encodeURIComponent(clienteId)}/mensualidades`,
              { signal }
            )
            .then((r) => r.data)
        : Promise.resolve(null),
    [clienteId]
  );

  const cliente = ficha.datos?.cliente ?? null;
  const tieneHistorial = (ficha.datos?.items.length ?? 0) > 0;
  const tipo =
    tipoElegido ?? tipoDeLaUrl ?? (tieneHistorial ? "renovacion" : "registro");
  const tipoEfectivo = tipo === "renovacion" && !tieneHistorial ? "registro" : tipo;
  const textos = TIPOS[tipoEfectivo];

  const listoParaCalcular = Boolean(cliente?.activo && modalidad);
  const fechaElegida = tipoEfectivo === "registro" ? fechaInicio : "";

  const vista = useConsulta(
    (signal) =>
      listoParaCalcular
        ? api
            .post(
              "/api/admin/mensualidades/previsualizar",
              {
                clienteId,
                modalidad,
                tipo: tipoEfectivo,
                ...(fechaElegida ? { fechaInicio: fechaElegida } : {}),
              },
              { signal }
            )
            .then((r) => r.data.vistaPrevia)
        : Promise.resolve(null),
    [listoParaCalcular, clienteId, modalidad, tipoEfectivo, fechaElegida]
  );

  function elegirCliente(id) {
    setClienteId(id);
    setModalidad(null);
    setTipoElegido(null);
    setFechaInicio("");
    setErrorDeEnvio(null);
  }

  async function confirmar() {
    if (!vista.datos) return;
    setErrorDeEnvio(null);

    await ejecutar(async () => {
      try {
        // Solo tres datos. El valor y el vencimiento no viajan: los pone el backend.
        const respuesta = await api.post(textos.ruta, {
          clienteId,
          modalidad,
          fechaInicio: vista.datos.periodo.fechaInicio,
        });
        setTerminado(respuesta.data);
      } catch (error) {
        const { mensaje, codigo } = describirError(error);
        setErrorDeEnvio({ mensaje, codigo });
      }
    });
  }

  function empezarDeNuevo() {
    setTerminado(null);
    elegirCliente(null);
  }

  /* ------------------------- Resultado final ------------------------- */
  if (terminado) {
    const m = terminado.mensualidad;
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader
          eyebrow="Mensualidades"
          titulo={TIPOS[terminado.tipo].terminado}
        />
        <section
          aria-labelledby="titulo-terminado"
          className="mt-9 border border-emerald-500/40 bg-emerald-500/5 p-6 sm:p-8"
        >
          <p className="flex items-center gap-2.5 text-emerald-300">
            <Check className="h-5 w-5" aria-hidden="true" />
            <span id="titulo-terminado" className="font-semibold">
              {TIPOS[terminado.tipo].terminado} para {terminado.cliente.nombre}.
            </span>
          </p>
          <dl className="mt-7 grid gap-x-8 gap-y-5 sm:grid-cols-2">
            <div>
              <dt className="eyebrow text-steel-400">Plan</dt>
              <dd className="mt-1.5 text-chalk">
                {nombreDeModalidad(m.modalidad, m.modalidadNombre)}
              </dd>
            </div>
            <div>
              <dt className="eyebrow text-steel-400">Valor</dt>
              <dd className="mt-1.5 text-chalk">{formatearPesos(m.valor)}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="eyebrow text-steel-400">Período</dt>
              <dd className="mt-1.5 text-chalk">
                {formatearFecha(m.fechaInicio)} →{" "}
                {formatearFecha(m.fechaVencimiento)}
              </dd>
            </div>
            <div>
              <dt className="eyebrow text-steel-400">Estado</dt>
              <dd className="mt-1.5">
                <EstadoMensualidad estado={m.estado} />
              </dd>
            </div>
          </dl>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button as={Link} to={rutaDeCliente(terminado.cliente.id)} size="sm">
              Ver cliente
            </Button>
            <Button as={Link} to={RUTA_MENSUALIDADES} variant="ghost" size="sm">
              Ver mensualidades
            </Button>
            <Button variant="quiet" size="sm" onClick={empezarDeNuevo}>
              Registrar otra
            </Button>
          </div>
        </section>
      </div>
    );
  }

  /* ----------------------------- Formulario --------------------------- */
  const situacionCambio =
    errorDeEnvio && CODIGOS_DE_SITUACION_CAMBIADA.has(errorDeEnvio.codigo);

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        to={cliente ? rutaDeCliente(cliente.id) : RUTA_MENSUALIDADES}
        className="eyebrow inline-flex min-h-11 items-center gap-2 text-steel-300 hover:text-flame-400"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        {cliente ? cliente.nombre : "Mensualidades"}
      </Link>
      <PageHeader
        className="mt-2"
        eyebrow="Mensualidades"
        titulo={
          clienteId && tipoEfectivo === "renovacion"
            ? "Renovar mensualidad"
            : "Registrar mensualidad"
        }
        descripcion="Elige al cliente y el plan. El sistema calcula el valor y el vencimiento, y los ves antes de confirmar."
      />

      {/* ----------------------------- 1. Cliente ----------------------------- */}
      <section aria-labelledby="paso-cliente" className="mt-9">
        <h2 id="paso-cliente" className="font-display text-[1.6rem] text-chalk">
          1 · Cliente
        </h2>
        <div className="mt-4">
          {!clienteId && <BuscadorDeCliente alElegir={elegirCliente} />}

          {clienteId && ficha.error && (
            <ErrorDeCarga
              error={ficha.error}
              onReintentar={ficha.recargar}
              titulo="No se pudo cargar el cliente"
            />
          )}
          {clienteId && !ficha.error && !cliente && (
            <Cargando etiqueta="Cargando el cliente…" className="py-4" />
          )}

          {cliente && (
            <div className="flex flex-col gap-4 border border-ink-700 bg-ink-900 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="truncate text-[1.1rem] font-semibold text-chalk">
                  {cliente.nombre}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2 text-[0.85rem] text-steel-300">
                  <code className="font-mono tracking-[0.06em]">
                    {formatearCodigo(cliente.codigoCliente)}
                  </code>
                  <EstadoCliente activo={cliente.activo} />
                  <EstadoMensualidad
                    estado={cliente.ultimaMensualidad?.estado ?? null}
                  />
                </p>
              </div>
              <Button variant="quiet" size="sm" onClick={() => elegirCliente(null)}>
                Cambiar cliente
              </Button>
            </div>
          )}

          {cliente && !cliente.activo && (
            <Aviso tipo="error" className="mt-4">
              Este cliente está inactivo y no puede recibir mensualidades.{" "}
              <Link to={rutaDeCliente(cliente.id)} className="underline">
                Reactívalo desde su ficha
              </Link>{" "}
              para continuar.
            </Aviso>
          )}
        </div>
      </section>

      {cliente?.activo && (
        <>
          {/* ------------------------- 2. Plan ------------------------- */}
          <section aria-labelledby="paso-plan" className="mt-12">
            <h2 id="paso-plan" className="font-display text-[1.6rem] text-chalk">
              2 · Plan
            </h2>

            {tieneHistorial && (
              <fieldset className="mt-4">
                <legend className="eyebrow text-steel-400">
                  ¿Qué vas a hacer?
                </legend>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {Object.entries(TIPOS).map(([clave, t]) => (
                    <label key={clave} className="relative block cursor-pointer">
                      <input
                        type="radio"
                        name="tipo"
                        value={clave}
                        checked={tipoEfectivo === clave}
                        onChange={() => {
                          setTipoElegido(clave);
                          setErrorDeEnvio(null);
                        }}
                        className="peer sr-only"
                      />
                      <span className="block border border-ink-600 p-4 transition-colors peer-checked:border-flame-500 peer-checked:bg-ink-850 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-flame-500">
                        <span className="block font-semibold text-chalk">
                          {t.titulo}
                        </span>
                        <span className="mt-1 block text-[0.82rem] leading-snug text-steel-300">
                          {t.ayuda}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            <fieldset className="mt-6">
              <legend className="eyebrow text-steel-400">Modalidad</legend>
              {tarifas.error && (
                <div className="mt-3">
                  <ErrorDeCarga
                    error={tarifas.error}
                    onReintentar={tarifas.recargar}
                    titulo="No se pudieron cargar las tarifas"
                  />
                </div>
              )}
              {tarifas.cargando && !tarifas.error && (
                <Cargando etiqueta="Cargando las tarifas…" className="py-4" />
              )}
              {tarifas.datos && (
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  {tarifas.datos.map((t) => (
                    <label
                      key={t.modalidad}
                      className="relative block cursor-pointer"
                    >
                      <input
                        type="radio"
                        name="modalidad"
                        value={t.modalidad}
                        checked={modalidad === t.modalidad}
                        onChange={() => {
                          setModalidad(t.modalidad);
                          setErrorDeEnvio(null);
                        }}
                        className="peer sr-only"
                      />
                      <span
                        className={cn(
                          "flex h-full flex-col justify-between gap-5 border border-ink-600 p-4 transition-colors",
                          "peer-checked:border-flame-500 peer-checked:bg-ink-850",
                          "peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-flame-500"
                        )}
                      >
                        <span>
                          <span className="block font-semibold text-chalk">
                            {t.nombre}
                          </span>
                          <span className="mt-0.5 block text-[0.82rem] text-steel-300">
                            {textoDeDuracion(t.duracionMeses)}
                          </span>
                        </span>
                        <span className="font-display text-[1.9rem] leading-none text-chalk">
                          {formatearPesos(t.valor)}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </fieldset>

            {tipoEfectivo === "registro" && (
              <CampoDeTexto
                className="mt-6 max-w-xs"
                etiqueta="Fecha de inicio (opcional)"
                type="date"
                value={fechaInicio}
                onChange={(evento) => {
                  setFechaInicio(evento.target.value);
                  setErrorDeEnvio(null);
                }}
                ayuda="Si la dejas vacía, el sistema usa la fecha que corresponde."
              />
            )}
          </section>

          {/* ----------------------- 3. Confirmación ---------------------- */}
          {modalidad && (
            <section aria-labelledby="paso-confirmar" className="mt-12">
              <h2
                id="paso-confirmar"
                className="font-display text-[1.6rem] text-chalk"
              >
                3 · Confirmar
              </h2>

              <div className="mt-4" aria-live="polite" aria-busy={vista.cargando}>
                {vista.error && (
                  <ErrorDeCarga
                    error={vista.error}
                    onReintentar={vista.recargar}
                    titulo="No se pudo calcular la mensualidad"
                  />
                )}
                {vista.cargando && !vista.error && (
                  <Cargando
                    etiqueta="Calculando el período y el valor…"
                    className="py-4"
                  />
                )}
                {vista.datos && <VistaPrevia vista={vista.datos} />}
              </div>

              {errorDeEnvio && (
                <div className="mt-5">
                  <Aviso tipo="error">{errorDeEnvio.mensaje}</Aviso>
                  {situacionCambio && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="mt-3"
                      onClick={() => {
                        setErrorDeEnvio(null);
                        vista.recargar();
                      }}
                    >
                      Actualizar la vista previa
                    </Button>
                  )}
                </div>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Button
                  onClick={confirmar}
                  disabled={enviando || !vista.datos || vista.cargando}
                >
                  {enviando ? (
                    <>
                      <LoaderCircle
                        className="h-4 w-4 animate-spin motion-reduce:animate-none"
                        aria-hidden="true"
                      />
                      Guardando…
                    </>
                  ) : (
                    textos.confirmar
                  )}
                </Button>
                <Button
                  as={Link}
                  to={rutaDeCliente(cliente.id)}
                  variant="quiet"
                  aria-disabled={enviando}
                >
                  Cancelar
                </Button>
              </div>
              <p role="status" className="sr-only">
                {enviando ? "Guardando la mensualidad…" : ""}
              </p>
            </section>
          )}
        </>
      )}

      {!clienteId && (
        <p className="mt-10 text-[0.85rem] text-steel-500">
          ¿El cliente todavía no existe?{" "}
          <Link to={RUTA_CLIENTE_NUEVO} className="underline">
            Regístralo primero
          </Link>
          .
        </p>
      )}
    </div>
  );
}
