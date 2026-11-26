import { CalendarPlus, RefreshCw, Search, X } from "lucide-react";
import { useId } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "@/admin/auth/useAuth";
import { EstadoMensualidad } from "@/admin/components/EstadoPill";
import { Cargando, ErrorDeCarga, EstadoVacio } from "@/admin/components/Estados";
import { PageHeader } from "@/admin/components/PageHeader";
import { Paginacion } from "@/admin/components/Paginacion";
import { Selector } from "@/admin/components/Selector";
import { TablaResponsive } from "@/admin/components/TablaResponsive";
import { useBusqueda } from "@/admin/hooks/useBusqueda";
import { useConsulta } from "@/admin/hooks/useConsulta";
import {
  ETIQUETAS_DE_ESTADO,
  formatearCodigo,
  formatearFecha,
  formatearPesos,
  nombreDeModalidad,
  textoDeDias,
} from "@/admin/lib/formato";
import {
  LONGITUD_MAXIMA_BUSQUEDA,
  conCambios,
  leerBusqueda,
  leerOpcion,
  leerPagina,
} from "@/admin/lib/parametros";
import {
  RUTA_MENSUALIDAD_NUEVA,
  rutaDeCliente,
  rutaMensualidadNueva,
} from "@/admin/rutas";
import { Button } from "@/components/ui/Button";
import { Chip, Input } from "@/components/ui/Field";

const LIMITE = 20;
const ESTADOS = ["vigente", "por_vencer", "vencida"];
const MODALIDADES = [
  ["mensual", "Mensual"],
  ["semestral", "Semestral"],
  ["anual", "Anual"],
];
const ORDENES = [
  ["vencimiento_asc", "Vencimiento: primero los más próximos"],
  ["vencimiento_desc", "Vencimiento: primero los más lejanos"],
  ["nombre_asc", "Nombre del cliente (A–Z)"],
];

const FILTROS_DE_ESTADO = [
  [undefined, "Todas"],
  ...ESTADOS.map((estado) => [estado, ETIQUETAS_DE_ESTADO[estado]]),
];

/**
 * Mensualidades: la ÚLTIMA mensualidad de cada cliente activo, que es lo que
 * decide si está al día. Se filtra por estado (vigentes, por vencer, vencidas),
 * por modalidad o por cliente/código, y se ordena y pagina en el SERVIDOR. El
 * historial completo de un cliente está en su ficha.
 */
export function MensualidadesPage() {
  const { api } = useAuth();
  const [parametros, setParametros] = useSearchParams();
  const idBusqueda = useId();

  const q = leerBusqueda(parametros.get("q"));
  const estado = leerOpcion(parametros.get("estado"), ESTADOS);
  const modalidad = leerOpcion(
    parametros.get("modalidad"),
    MODALIDADES.map(([clave]) => clave)
  );
  const orden = leerOpcion(
    parametros.get("orden"),
    ORDENES.map(([clave]) => clave)
  );
  const pagina = leerPagina(parametros.get("pagina"));

  const aplicar = (cambios, opciones) =>
    setParametros(conCambios(parametros, cambios), opciones);

  const busqueda = useBusqueda({
    aplicado: q,
    alAplicar: (texto) => aplicar({ q: texto }, { replace: true }),
  });

  const consulta = new URLSearchParams({ limite: String(LIMITE) });
  if (q) consulta.set("q", q);
  if (estado) consulta.set("estado", estado);
  if (modalidad) consulta.set("modalidad", modalidad);
  if (orden) consulta.set("orden", orden);
  if (pagina > 1) consulta.set("pagina", String(pagina));

  const { datos, error, cargando, recargar } = useConsulta(
    (signal) =>
      api
        .get(`/api/admin/mensualidades?${consulta}`, { signal })
        .then((r) => r.data),
    [consulta.toString()],
    { conservar: true }
  );

  const hayFiltros = q !== "" || estado !== undefined || modalidad !== undefined;
  function limpiar() {
    busqueda.cambiar("");
    setParametros(new URLSearchParams());
  }

  const renovar = (m) => (
    <Button
      as={Link}
      to={rutaMensualidadNueva({ clienteId: m.cliente.id, tipo: "renovacion" })}
      variant="ghost"
      size="sm"
      aria-label={`Renovar la mensualidad de ${m.cliente.nombre}`}
    >
      <RefreshCw className="h-4 w-4" aria-hidden="true" />
      Renovar
    </Button>
  );

  const columnas = [
    {
      clave: "cliente",
      titulo: "Cliente",
      render: (m) => (
        <Link
          to={rutaDeCliente(m.cliente.id)}
          className="font-semibold text-chalk hover:text-flame-400"
        >
          {m.cliente.nombre}
        </Link>
      ),
    },
    {
      clave: "codigo",
      titulo: "Código",
      render: (m) => (
        <code className="whitespace-nowrap font-mono text-[0.82rem] tracking-[0.06em]">
          {formatearCodigo(m.cliente.codigoCliente)}
        </code>
      ),
    },
    {
      clave: "plan",
      titulo: "Plan",
      render: (m) => nombreDeModalidad(m.modalidad, m.modalidadNombre),
    },
    { clave: "valor", titulo: "Valor", render: (m) => formatearPesos(m.valor) },
    {
      clave: "inicio",
      titulo: "Inicio",
      render: (m) => formatearFecha(m.fechaInicio),
    },
    {
      clave: "vencimiento",
      titulo: "Vencimiento",
      render: (m) => (
        <>
          {formatearFecha(m.fechaVencimiento)}
          <span className="block text-[0.8rem] text-steel-400">
            {textoDeDias(m.diasRestantes)}
          </span>
        </>
      ),
    },
    {
      clave: "estado",
      titulo: "Estado",
      render: (m) => <EstadoMensualidad estado={m.estado} />,
    },
    { clave: "accion", titulo: "", render: renovar },
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Mensualidades"
        titulo="Mensualidades"
        descripcion="La última mensualidad de cada cliente activo. Para ver el historial completo de uno, abre su ficha."
        acciones={
          <Button as={Link} to={RUTA_MENSUALIDAD_NUEVA} size="sm">
            <CalendarPlus className="h-4 w-4" aria-hidden="true" />
            Registrar mensualidad
          </Button>
        }
      />

      <form
        role="search"
        aria-label="Buscar y filtrar mensualidades"
        onSubmit={(evento) => {
          evento.preventDefault();
          busqueda.aplicarYa();
        }}
        className="mt-9 flex flex-col gap-5"
      >
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end">
          <div className="flex flex-col gap-2.5">
            <label htmlFor={idBusqueda} className="eyebrow text-steel-400">
              Buscar por cliente o código
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-steel-400"
                aria-hidden="true"
              />
              <Input
                id={idBusqueda}
                type="search"
                value={busqueda.texto}
                onChange={(evento) => busqueda.cambiar(evento.target.value)}
                maxLength={LONGITUD_MAXIMA_BUSQUEDA}
                placeholder="Nombre o código"
                autoComplete="off"
                spellCheck={false}
                className="pl-11"
              />
            </div>
          </div>

          <Selector
            etiqueta="Modalidad"
            value={modalidad ?? ""}
            onChange={(evento) => aplicar({ modalidad: evento.target.value })}
          >
            <option value="">Todas</option>
            {MODALIDADES.map(([clave, etiqueta]) => (
              <option key={clave} value={clave}>
                {etiqueta}
              </option>
            ))}
          </Selector>

          {hayFiltros && (
            <Button type="button" variant="quiet" size="sm" onClick={limpiar}>
              <X className="h-4 w-4" aria-hidden="true" />
              Limpiar
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <fieldset className="min-w-0">
            <legend className="eyebrow mb-2.5 text-steel-400">Estado</legend>
            <div className="flex flex-wrap gap-2">
              {FILTROS_DE_ESTADO.map(([clave, etiqueta]) => (
                <Chip
                  key={etiqueta}
                  active={estado === clave}
                  aria-pressed={estado === clave}
                  onClick={() => aplicar({ estado: clave })}
                >
                  {etiqueta}
                </Chip>
              ))}
            </div>
          </fieldset>

          <Selector
            etiqueta="Ordenar por"
            className="min-w-[15rem]"
            value={orden ?? ORDENES[0][0]}
            onChange={(evento) => aplicar({ orden: evento.target.value })}
          >
            {ORDENES.map(([clave, etiqueta]) => (
              <option key={clave} value={clave}>
                {etiqueta}
              </option>
            ))}
          </Selector>
        </div>
      </form>

      <section aria-label="Resultados" className="mt-8">
        {error && (
          <ErrorDeCarga
            error={error}
            onReintentar={recargar}
            titulo="No se pudo cargar la lista de mensualidades"
          />
        )}

        {!error && !datos && cargando && (
          <Cargando etiqueta="Cargando mensualidades…" />
        )}

        {!error &&
          datos &&
          datos.items.length === 0 &&
          (hayFiltros ? (
            <EstadoVacio
              titulo="Ninguna mensualidad coincide"
              accion={
                <Button variant="ghost" size="sm" onClick={limpiar}>
                  Limpiar filtros
                </Button>
              }
            >
              No hay mensualidades de clientes activos con esos filtros.
            </EstadoVacio>
          ) : (
            <EstadoVacio
              titulo="Aún no hay mensualidades"
              accion={
                <Button as={Link} to={RUTA_MENSUALIDAD_NUEVA} size="sm">
                  Registrar la primera
                </Button>
              }
            >
              Aquí aparecerá la última mensualidad de cada cliente activo.
            </EstadoVacio>
          ))}

        {!error && datos && datos.items.length > 0 && (
          <>
            <TablaResponsive
              titulo="Mensualidades"
              columnas={columnas}
              filas={datos.items}
              claveDeFila={(m) => m.id}
              ocupado={cargando}
              tarjeta={(m) => (
                <div className="flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <Link
                      to={rutaDeCliente(m.cliente.id)}
                      className="min-w-0 break-words text-[1.02rem] font-semibold text-chalk hover:text-flame-400"
                    >
                      {m.cliente.nombre}
                    </Link>
                    <EstadoMensualidad estado={m.estado} />
                  </div>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[0.85rem]">
                    <dt className="text-steel-400">Código</dt>
                    <dd>
                      <code className="font-mono tracking-[0.06em]">
                        {formatearCodigo(m.cliente.codigoCliente)}
                      </code>
                    </dd>
                    <dt className="text-steel-400">Plan</dt>
                    <dd>
                      {nombreDeModalidad(m.modalidad, m.modalidadNombre)} ·{" "}
                      {formatearPesos(m.valor)}
                    </dd>
                    <dt className="text-steel-400">Período</dt>
                    <dd>
                      {formatearFecha(m.fechaInicio)} →{" "}
                      {formatearFecha(m.fechaVencimiento)}
                    </dd>
                    <dt className="text-steel-400">Vencimiento</dt>
                    <dd>{textoDeDias(m.diasRestantes)}</dd>
                  </dl>
                  {renovar(m)}
                </div>
              )}
            />
            <Paginacion
              paginacion={datos.paginacion}
              ocupado={cargando}
              onCambiar={(nueva) => aplicar({ pagina: nueva })}
            />
          </>
        )}
      </section>
    </div>
  );
}
