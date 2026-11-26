import { CalendarPlus, UserPlus } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/admin/auth/useAuth";
import { EstadoMensualidad } from "@/admin/components/EstadoPill";
import { Cargando, EstadoVacio, ErrorDeCarga } from "@/admin/components/Estados";
import { PageHeader } from "@/admin/components/PageHeader";
import { useConsulta } from "@/admin/hooks/useConsulta";
import {
  formatearEntero,
  formatearFecha,
  formatearFechaLarga,
  nombreDeModalidad,
  textoDeDias,
} from "@/admin/lib/formato";
import {
  RUTA_CLIENTES,
  RUTA_CLIENTE_NUEVO,
  RUTA_MENSUALIDADES,
  RUTA_MENSUALIDAD_NUEVA,
  rutaDeCliente,
} from "@/admin/rutas";
import { Button } from "@/components/ui/Button";

const FORMATO_HORA = new Intl.DateTimeFormat("es-CO", {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "America/Bogota",
});

function Indicador({ etiqueta, valor, nota, a }) {
  return (
    <Link
      to={a}
      className="group flex min-h-[9.5rem] flex-col justify-between gap-5 border border-ink-700 bg-ink-900 p-5 text-chalk transition-colors duration-200 hover:border-flame-500"
    >
      <span className="eyebrow break-words text-steel-400 transition-colors group-hover:text-flame-400">
        {etiqueta}
      </span>
      <span className="font-display text-[3.4rem] leading-none text-chalk">
        {valor === undefined ? "—" : formatearEntero(valor)}
      </span>
      <span className="text-[0.8rem] leading-snug text-steel-300">{nota}</span>
    </Link>
  );
}

/**
 * Resumen del gimnasio. SOLO datos reales (GET /api/admin/dashboard): clientes y
 * el estado de la ÚLTIMA mensualidad de cada cliente activo. Cada indicador
 * lleva a la lista ya filtrada. Nada de gráficos ni cifras de relleno.
 */
export function PanelPage() {
  const { admin, api, expiresAt } = useAuth();
  const primerNombre = admin?.nombre?.split(" ")[0] ?? "";

  const { datos, error, cargando, recargar } = useConsulta(
    (signal) => api.get("/api/admin/dashboard", { signal }).then((r) => r.data),
    []
  );

  const acciones = (
    <>
      <Button as={Link} to={RUTA_CLIENTE_NUEVO} variant="ghost" size="sm">
        <UserPlus className="h-4 w-4" aria-hidden="true" />
        Nuevo cliente
      </Button>
      <Button as={Link} to={RUTA_MENSUALIDAD_NUEVA} size="sm">
        <CalendarPlus className="h-4 w-4" aria-hidden="true" />
        Registrar mensualidad
      </Button>
    </>
  );

  const mensualidades = datos?.mensualidades;
  const clientes = datos?.clientes;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Resumen"
        titulo={`Hola, ${primerNombre}`}
        descripcion={
          datos
            ? `Hoy es ${formatearFechaLarga(datos.hoy)}. Esto es lo que hay ahora en el gimnasio.`
            : "Esto es lo que hay ahora en el gimnasio."
        }
        acciones={acciones}
      />

      {error && (
        <div className="mt-10">
          <ErrorDeCarga
            error={error}
            onReintentar={recargar}
            titulo="No se pudo cargar el resumen"
          />
        </div>
      )}
      {cargando && !datos && !error && <Cargando etiqueta="Cargando el resumen…" />}

      {!error && (
        <section aria-label="Indicadores" className="mt-10">
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-5">
            <li className="col-span-2 md:col-span-1">
              <Indicador
                etiqueta="Clientes activos"
                valor={clientes?.activos}
                nota={
                  clientes
                    ? `${formatearEntero(clientes.total)} en total · ${formatearEntero(clientes.inactivos)} inactivos`
                    : " "
                }
                a={`${RUTA_CLIENTES}?activo=true`}
              />
            </li>
            <li>
              <Indicador
                etiqueta="Vigentes"
                valor={mensualidades?.vigentes}
                nota="Con tiempo por delante"
                a={`${RUTA_MENSUALIDADES}?estado=vigente`}
              />
            </li>
            <li>
              <Indicador
                etiqueta="Por vencer"
                valor={mensualidades?.porVencer}
                nota="Vencen en pocos días"
                a={`${RUTA_MENSUALIDADES}?estado=por_vencer`}
              />
            </li>
            <li>
              <Indicador
                etiqueta="Vencidas"
                valor={mensualidades?.vencidas}
                nota="Pendientes de renovar"
                a={`${RUTA_MENSUALIDADES}?estado=vencida`}
              />
            </li>
            <li>
              <Indicador
                etiqueta="Sin mensualidad"
                valor={mensualidades?.sinMensualidad}
                nota="Clientes activos sin ninguna"
                a={`${RUTA_CLIENTES}?activo=true`}
              />
            </li>
          </ul>
          <p className="mt-3 text-[0.78rem] text-steel-500">
            Los estados cuentan la última mensualidad de cada cliente activo.
          </p>
        </section>
      )}

      {datos && (
        <section aria-labelledby="titulo-proximos" className="mt-14">
          <div className="flex items-end justify-between gap-4">
            <h2
              id="titulo-proximos"
              className="font-display text-[1.9rem] text-chalk"
            >
              Próximos vencimientos
            </h2>
            <Link
              to={RUTA_MENSUALIDADES}
              className="eyebrow inline-flex min-h-11 items-center text-steel-300 hover:text-flame-400"
            >
              Ver todas
            </Link>
          </div>

          {datos.proximosVencimientos.length === 0 ? (
            <EstadoVacio titulo="No hay vencimientos próximos" className="mt-5">
              Cuando un cliente activo tenga una mensualidad que aún no ha vencido,
              aparecerá aquí.
            </EstadoVacio>
          ) : (
            <ul className="mt-5 divide-y divide-ink-800 border border-ink-700">
              {datos.proximosVencimientos.map((m) => (
                <li
                  key={m.id}
                  className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <Link
                      to={rutaDeCliente(m.cliente.id)}
                      className="block truncate text-[1rem] font-semibold text-chalk hover:text-flame-400"
                    >
                      {m.cliente.nombre}
                    </Link>
                    <p className="mt-1 text-[0.82rem] text-steel-300">
                      {nombreDeModalidad(m.modalidad, m.modalidadNombre)} · vence el{" "}
                      {formatearFecha(m.fechaVencimiento)}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="text-[0.85rem] text-steel-300">
                      {textoDeDias(m.diasRestantes)}
                    </span>
                    <EstadoMensualidad estado={m.estado} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <p className="mt-14 border-t border-ink-800 pt-6 text-[0.8rem] leading-relaxed text-steel-500">
        Sesión de <span className="text-steel-300">{admin?.email}</span>. Vive solo
        en esta pestaña y se cierra sola a las {FORMATO_HORA.format(expiresAt)}: si
        recargas la página tendrás que iniciar sesión de nuevo.
      </p>
    </div>
  );
}
