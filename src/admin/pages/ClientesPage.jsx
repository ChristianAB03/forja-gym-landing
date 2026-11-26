import { Search, UserPlus, X } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { useId } from "react";
import { useAuth } from "@/admin/auth/useAuth";
import { EstadoCliente, EstadoMensualidad } from "@/admin/components/EstadoPill";
import { Cargando, ErrorDeCarga, EstadoVacio } from "@/admin/components/Estados";
import { PageHeader } from "@/admin/components/PageHeader";
import { Paginacion } from "@/admin/components/Paginacion";
import { Selector } from "@/admin/components/Selector";
import { TablaResponsive } from "@/admin/components/TablaResponsive";
import { useBusqueda } from "@/admin/hooks/useBusqueda";
import { useConsulta } from "@/admin/hooks/useConsulta";
import { formatearCodigo, formatearFecha, textoDeDias } from "@/admin/lib/formato";
import {
  LONGITUD_MAXIMA_BUSQUEDA,
  conCambios,
  leerBusqueda,
  leerOpcion,
  leerPagina,
} from "@/admin/lib/parametros";
import { RUTA_CLIENTE_NUEVO, rutaDeCliente } from "@/admin/rutas";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";

const LIMITE = 20;
const OPCIONES_DE_ESTADO = ["true", "false"];

function UltimaMensualidad({ mensualidad }) {
  if (!mensualidad) return <EstadoMensualidad estado={null} />;
  return (
    <div className="flex flex-col gap-1.5">
      <EstadoMensualidad estado={mensualidad.estado} />
      <span className="text-[0.82rem] text-steel-300">
        Vence el {formatearFecha(mensualidad.fechaVencimiento)}
        <span className="block text-steel-400">
          {textoDeDias(mensualidad.diasRestantes)}
        </span>
      </span>
    </div>
  );
}

/**
 * Lista de clientes: búsqueda por nombre, documento o código, filtro activo /
 * inactivo y paginación. Todo se resuelve en el SERVIDOR (la página solo trae
 * 20 filas) y vive en la URL, así que se puede recargar, compartir o volver
 * «atrás» sin perder el filtro.
 */
export function ClientesPage() {
  const { api } = useAuth();
  const [parametros, setParametros] = useSearchParams();
  const idBusqueda = useId();

  const q = leerBusqueda(parametros.get("q"));
  const activo = leerOpcion(parametros.get("activo"), OPCIONES_DE_ESTADO);
  const pagina = leerPagina(parametros.get("pagina"));

  const aplicar = (cambios, opciones) =>
    setParametros(conCambios(parametros, cambios), opciones);

  const busqueda = useBusqueda({
    aplicado: q,
    alAplicar: (texto) => aplicar({ q: texto }, { replace: true }),
  });

  const consulta = new URLSearchParams({ limite: String(LIMITE) });
  if (q) consulta.set("q", q);
  if (activo) consulta.set("activo", activo);
  if (pagina > 1) consulta.set("pagina", String(pagina));

  const { datos, error, cargando, recargar } = useConsulta(
    (signal) =>
      api.get(`/api/admin/clientes?${consulta}`, { signal }).then((r) => r.data),
    [consulta.toString()],
    { conservar: true }
  );

  const hayFiltros = q !== "" || activo !== undefined;
  function limpiar() {
    busqueda.cambiar("");
    setParametros(new URLSearchParams());
  }

  const columnas = [
    {
      clave: "nombre",
      titulo: "Nombre",
      render: (c) => (
        <Link
          to={rutaDeCliente(c.id)}
          className="font-semibold text-chalk hover:text-flame-400"
        >
          {c.nombre}
        </Link>
      ),
    },
    { clave: "documento", titulo: "Documento", render: (c) => c.documento },
    {
      clave: "codigo",
      titulo: "Código",
      render: (c) => (
        <code className="whitespace-nowrap font-mono text-[0.82rem] tracking-[0.06em]">
          {formatearCodigo(c.codigoCliente)}
        </code>
      ),
    },
    { clave: "telefono", titulo: "Teléfono", render: (c) => c.telefono ?? "—" },
    {
      clave: "estado",
      titulo: "Cliente",
      render: (c) => <EstadoCliente activo={c.activo} />,
    },
    {
      clave: "mensualidad",
      titulo: "Última mensualidad",
      render: (c) => <UltimaMensualidad mensualidad={c.ultimaMensualidad} />,
    },
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Clientes"
        titulo="Clientes"
        descripcion="Quién es cliente del gimnasio y cómo va su mensualidad."
        acciones={
          <Button as={Link} to={RUTA_CLIENTE_NUEVO} size="sm">
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Nuevo cliente
          </Button>
        }
      />

      <form
        role="search"
        aria-label="Buscar y filtrar clientes"
        onSubmit={(evento) => {
          evento.preventDefault();
          busqueda.aplicarYa();
        }}
        className="mt-9 grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem_auto] sm:items-end"
      >
        <div className="flex flex-col gap-2.5">
          <label htmlFor={idBusqueda} className="eyebrow text-steel-400">
            Buscar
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
              placeholder="Nombre, documento o código"
              autoComplete="off"
              spellCheck={false}
              className="pl-11"
            />
          </div>
        </div>

        <Selector
          etiqueta="Estado del cliente"
          value={activo ?? ""}
          onChange={(evento) => aplicar({ activo: evento.target.value })}
        >
          <option value="">Todos</option>
          <option value="true">Activos</option>
          <option value="false">Inactivos</option>
        </Selector>

        {hayFiltros && (
          <Button type="button" variant="quiet" size="sm" onClick={limpiar}>
            <X className="h-4 w-4" aria-hidden="true" />
            Limpiar
          </Button>
        )}
      </form>

      <section aria-label="Resultados" className="mt-8">
        {error && (
          <ErrorDeCarga
            error={error}
            onReintentar={recargar}
            titulo="No se pudo cargar la lista de clientes"
          />
        )}

        {!error && !datos && cargando && <Cargando etiqueta="Cargando clientes…" />}

        {!error &&
          datos &&
          datos.items.length === 0 &&
          (hayFiltros ? (
            <EstadoVacio
              titulo="Ningún cliente coincide"
              accion={
                <Button variant="ghost" size="sm" onClick={limpiar}>
                  Limpiar filtros
                </Button>
              }
            >
              Prueba con otro nombre, documento o código, o quita los filtros.
            </EstadoVacio>
          ) : (
            <EstadoVacio
              titulo="Aún no hay clientes"
              accion={
                <Button as={Link} to={RUTA_CLIENTE_NUEVO} size="sm">
                  Registrar el primer cliente
                </Button>
              }
            >
              Cuando registres clientes, aparecerán aquí con su código y el estado
              de su mensualidad.
            </EstadoVacio>
          ))}

        {!error && datos && datos.items.length > 0 && (
          <>
            <TablaResponsive
              titulo="Clientes"
              columnas={columnas}
              filas={datos.items}
              claveDeFila={(c) => c.id}
              ocupado={cargando}
              tarjeta={(c) => (
                <div className="flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <Link
                      to={rutaDeCliente(c.id)}
                      className="min-w-0 break-words text-[1.02rem] font-semibold text-chalk hover:text-flame-400"
                    >
                      {c.nombre}
                    </Link>
                    <EstadoCliente activo={c.activo} />
                  </div>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[0.85rem]">
                    <dt className="text-steel-400">Código</dt>
                    <dd>
                      <code className="font-mono tracking-[0.06em]">
                        {formatearCodigo(c.codigoCliente)}
                      </code>
                    </dd>
                    <dt className="text-steel-400">Documento</dt>
                    <dd>{c.documento}</dd>
                    <dt className="text-steel-400">Teléfono</dt>
                    <dd>{c.telefono ?? "—"}</dd>
                  </dl>
                  <UltimaMensualidad mensualidad={c.ultimaMensualidad} />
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
