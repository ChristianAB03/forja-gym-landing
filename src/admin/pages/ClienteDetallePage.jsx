import {
  ArrowLeft,
  CalendarPlus,
  LoaderCircle,
  Pencil,
  RefreshCw,
} from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "@/admin/auth/useAuth";
import { CampoDeTexto } from "@/admin/components/CampoDeTexto";
import { CodigoCliente } from "@/admin/components/CodigoCliente";
import { EstadoCliente, EstadoMensualidad } from "@/admin/components/EstadoPill";
import {
  Aviso,
  Cargando,
  ErrorDeCarga,
  EstadoVacio,
} from "@/admin/components/Estados";
import { PageHeader } from "@/admin/components/PageHeader";
import { TablaResponsive } from "@/admin/components/TablaResponsive";
import { useConsulta } from "@/admin/hooks/useConsulta";
import { useEnvio } from "@/admin/hooks/useEnvio";
import { describirError } from "@/admin/lib/errores";
import {
  formatearFecha,
  formatearPesos,
  nombreDeModalidad,
  textoDeDias,
  textoDeDuracion,
} from "@/admin/lib/formato";
import { RUTA_CLIENTES, rutaMensualidadNueva } from "@/admin/rutas";
import { Button } from "@/components/ui/Button";

function Marcas({ mensualidad }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {mensualidad.esUltima && (
        <span className="border border-ink-600 px-2 py-1 text-[0.62rem] font-semibold uppercase tracking-[0.12em] text-steel-300">
          Última
        </span>
      )}
      {mensualidad.enCurso && (
        <span className="border border-flame-500/60 px-2 py-1 text-[0.62rem] font-semibold uppercase tracking-[0.12em] text-flame-400">
          En curso
        </span>
      )}
    </span>
  );
}

const nombreDelPlan = (m) => nombreDeModalidad(m.modalidad, m.modalidadNombre);

/** Formulario de edición: solo se envía lo que cambió. */
function EdicionDeDatos({ cliente, alGuardar, alCancelar }) {
  const { api } = useAuth();
  const { enviando, ejecutar } = useEnvio();
  const [campos, setCampos] = useState({
    nombre: cliente.nombre,
    documento: cliente.documento,
    telefono: cliente.telefono ?? "",
    email: cliente.email ?? "",
  });
  const [errores, setErrores] = useState({});
  const [errorGeneral, setErrorGeneral] = useState("");

  const cambiar = (nombre) => (evento) =>
    setCampos((actuales) => ({ ...actuales, [nombre]: evento.target.value }));

  async function enviar(evento) {
    evento.preventDefault();
    setErrorGeneral("");

    const cambios = {};
    if (campos.nombre.trim() !== cliente.nombre)
      cambios.nombre = campos.nombre.trim();
    if (campos.documento.trim() !== cliente.documento)
      cambios.documento = campos.documento.trim();
    if (campos.telefono.trim() !== (cliente.telefono ?? ""))
      cambios.telefono = campos.telefono.trim();
    if (campos.email.trim() !== (cliente.email ?? ""))
      cambios.email = campos.email.trim();

    if (Object.keys(cambios).length === 0) {
      setErrores({});
      setErrorGeneral("No hay cambios que guardar.");
      return;
    }

    await ejecutar(async () => {
      try {
        await api.patch(
          `/api/admin/clientes/${encodeURIComponent(cliente.id)}`,
          cambios
        );
        alGuardar();
      } catch (error) {
        const { mensaje, campos: delServidor } = describirError(error);
        setErrores(delServidor);
        setErrorGeneral(
          Object.keys(delServidor).length > 0
            ? "Revisa los campos marcados."
            : mensaje
        );
      }
    });
  }

  return (
    <form
      method="post"
      noValidate
      onSubmit={enviar}
      aria-busy={enviando}
      className="flex flex-col gap-6"
    >
      {errorGeneral && <Aviso tipo="error">{errorGeneral}</Aviso>}
      <div className="grid gap-6 sm:grid-cols-2">
        <CampoDeTexto
          etiqueta="Nombre completo"
          name="nombre"
          obligatorio
          value={campos.nombre}
          onChange={cambiar("nombre")}
          error={errores.nombre}
          maxLength={100}
        />
        <CampoDeTexto
          etiqueta="Documento"
          name="documento"
          obligatorio
          value={campos.documento}
          onChange={cambiar("documento")}
          error={errores.documento}
          maxLength={30}
        />
        <CampoDeTexto
          etiqueta="Teléfono"
          name="telefono"
          type="tel"
          value={campos.telefono}
          onChange={cambiar("telefono")}
          error={errores.telefono}
          ayuda="Déjalo vacío para borrarlo: sin él no puede consultar su mensualidad en la web."
          maxLength={30}
        />
        <CampoDeTexto
          etiqueta="Correo electrónico"
          name="email"
          type="email"
          autoCapitalize="none"
          value={campos.email}
          onChange={cambiar("email")}
          error={errores.email}
          ayuda="Déjalo vacío para borrarlo."
          maxLength={254}
        />
      </div>
      <p className="text-[0.8rem] text-steel-500">
        El código del cliente no se puede cambiar: lo genera el sistema.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="sm" disabled={enviando}>
          {enviando ? (
            <>
              <LoaderCircle
                className="h-4 w-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              Guardando…
            </>
          ) : (
            "Guardar cambios"
          )}
        </Button>
        <Button
          type="button"
          variant="quiet"
          size="sm"
          onClick={alCancelar}
          disabled={enviando}
        >
          Cancelar
        </Button>
      </div>
    </form>
  );
}

function Dato({ etiqueta, children }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="eyebrow text-steel-400">{etiqueta}</dt>
      <dd className="break-words text-[0.95rem] text-chalk">{children}</dd>
    </div>
  );
}

/**
 * Ficha de un cliente: sus datos (editables), su estado (activar / desactivar) y
 * su historial de mensualidades. Un cliente NUNCA se borra: se desactiva y
 * conserva todo su historial.
 */
export function ClienteDetallePage() {
  const { id } = useParams();
  const { api } = useAuth();
  const { enviando, ejecutar } = useEnvio();

  const [editando, setEditando] = useState(false);
  const [confirmandoBaja, setConfirmandoBaja] = useState(false);
  const [aviso, setAviso] = useState(null); // { tipo, texto }

  const { datos, error, cargando, recargar } = useConsulta(
    (signal) =>
      api
        .get(`/api/admin/clientes/${encodeURIComponent(id)}/mensualidades`, {
          signal,
        })
        .then((r) => r.data),
    [id],
    { conservar: true }
  );

  // Con `conservar`, mientras llega otro cliente aún podrían estar los del anterior.
  const ficha = datos?.cliente?.id === id ? datos : null;
  const cliente = ficha?.cliente;

  async function cambiarEstado(activo) {
    setAviso(null);
    await ejecutar(async () => {
      try {
        await api.patch(`/api/admin/clientes/${encodeURIComponent(id)}/estado`, {
          activo,
        });
        setConfirmandoBaja(false);
        setAviso({
          tipo: "ok",
          texto: activo
            ? "Cliente reactivado."
            : "Cliente desactivado. Su historial se conserva.",
        });
        recargar();
      } catch (fallo) {
        setConfirmandoBaja(false);
        setAviso({ tipo: "error", texto: describirError(fallo).mensaje });
      }
    });
  }

  const volver = (
    <Link
      to={RUTA_CLIENTES}
      className="eyebrow inline-flex min-h-11 items-center gap-2 text-steel-300 hover:text-flame-400"
    >
      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
      Clientes
    </Link>
  );

  if (error && !ficha) {
    return (
      <div className="mx-auto max-w-5xl">
        {volver}
        <div className="mt-4">
          <ErrorDeCarga
            error={error}
            onReintentar={recargar}
            titulo="No se pudo cargar el cliente"
          />
        </div>
      </div>
    );
  }
  if (!ficha) {
    return (
      <div className="mx-auto max-w-5xl">
        {volver}
        <Cargando etiqueta="Cargando el cliente…" />
      </div>
    );
  }

  const ultima = cliente.ultimaMensualidad;
  const columnas = [
    {
      clave: "plan",
      titulo: "Plan",
      render: (m) => <span className="font-semibold">{nombreDelPlan(m)}</span>,
    },
    {
      clave: "inicio",
      titulo: "Inicio",
      render: (m) => formatearFecha(m.fechaInicio),
    },
    {
      clave: "vencimiento",
      titulo: "Vencimiento",
      render: (m) => formatearFecha(m.fechaVencimiento),
    },
    { clave: "valor", titulo: "Valor", render: (m) => formatearPesos(m.valor) },
    {
      clave: "estado",
      titulo: "Estado",
      render: (m) => (
        <div className="flex flex-col gap-1.5">
          <EstadoMensualidad estado={m.estado} />
          <span className="text-[0.8rem] text-steel-400">
            {textoDeDias(m.diasRestantes)}
          </span>
        </div>
      ),
    },
    { clave: "marcas", titulo: "", render: (m) => <Marcas mensualidad={m} /> },
  ];

  return (
    <div className="mx-auto max-w-5xl">
      {volver}
      <PageHeader
        className="mt-2"
        eyebrow="Cliente"
        titulo={cliente.nombre}
        descripcion={undefined}
        acciones={
          cliente.activo ? (
            <>
              <Button
                as={Link}
                to={rutaMensualidadNueva({ clienteId: cliente.id })}
                size="sm"
              >
                <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                Registrar mensualidad
              </Button>
              {ultima && (
                <Button
                  as={Link}
                  to={rutaMensualidadNueva({
                    clienteId: cliente.id,
                    tipo: "renovacion",
                  })}
                  variant="ghost"
                  size="sm"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Renovar
                </Button>
              )}
            </>
          ) : null
        }
      />
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
        <CodigoCliente codigo={cliente.codigoCliente} />
        <EstadoCliente activo={cliente.activo} />
      </div>

      {aviso && (
        <Aviso tipo={aviso.tipo} className="mt-6">
          {aviso.texto}
        </Aviso>
      )}
      {error && (
        <div className="mt-6">
          <ErrorDeCarga
            error={error}
            onReintentar={recargar}
            titulo="No se pudo actualizar la ficha"
          />
        </div>
      )}

      {/* ---------------------------- Datos ---------------------------- */}
      <section
        aria-labelledby="titulo-datos"
        className="mt-10 border border-ink-700 bg-ink-900 p-5 sm:p-7"
      >
        <div className="flex items-center justify-between gap-4">
          <h2 id="titulo-datos" className="font-display text-[1.7rem] text-chalk">
            Datos del cliente
          </h2>
          {!editando && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setAviso(null);
                setEditando(true);
              }}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Editar
            </Button>
          )}
        </div>

        {editando ? (
          <div className="mt-6">
            <EdicionDeDatos
              cliente={cliente}
              alCancelar={() => setEditando(false)}
              alGuardar={() => {
                setEditando(false);
                setAviso({ tipo: "ok", texto: "Datos actualizados." });
                recargar();
              }}
            />
          </div>
        ) : (
          <dl className="mt-6 grid gap-x-8 gap-y-5 sm:grid-cols-2">
            <Dato etiqueta="Nombre">{cliente.nombre}</Dato>
            <Dato etiqueta="Documento">{cliente.documento}</Dato>
            <Dato etiqueta="Teléfono">
              {cliente.telefono ?? (
                <>
                  —
                  <span className="mt-1 block text-[0.8rem] text-amber-300">
                    Sin teléfono no puede consultar su mensualidad en la web.
                  </span>
                </>
              )}
            </Dato>
            <Dato etiqueta="Correo">{cliente.email ?? "—"}</Dato>
          </dl>
        )}
      </section>

      {/* ---------------------------- Estado --------------------------- */}
      <section
        aria-labelledby="titulo-estado"
        className="mt-6 border border-ink-700 bg-ink-900 p-5 sm:p-7"
      >
        <h2 id="titulo-estado" className="font-display text-[1.7rem] text-chalk">
          Estado del cliente
        </h2>
        {cliente.activo ? (
          <>
            <p className="mt-3 max-w-xl text-[0.9rem] leading-relaxed text-steel-300">
              Un cliente nunca se borra. Si deja de venir, desactívalo: conserva
              todo su historial, pero no podrá recibir mensualidades hasta que lo
              reactives.
            </p>
            {confirmandoBaja ? (
              <div
                role="alertdialog"
                aria-labelledby="titulo-confirmar-baja"
                aria-describedby="texto-confirmar-baja"
                className="mt-5 border border-amber-500/40 bg-amber-500/5 p-5"
              >
                <p id="titulo-confirmar-baja" className="font-semibold text-chalk">
                  ¿Desactivar a {cliente.nombre}?
                </p>
                <p
                  id="texto-confirmar-baja"
                  className="mt-2 text-[0.88rem] leading-relaxed text-steel-300"
                >
                  Dejará de aparecer en las mensualidades y los contadores. Podrás
                  reactivarlo cuando quieras.
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button
                    size="sm"
                    onClick={() => cambiarEstado(false)}
                    disabled={enviando}
                  >
                    {enviando ? "Desactivando…" : "Sí, desactivar"}
                  </Button>
                  <Button
                    variant="quiet"
                    size="sm"
                    onClick={() => setConfirmandoBaja(false)}
                    disabled={enviando}
                  >
                    Cancelar
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="mt-5"
                onClick={() => setConfirmandoBaja(true)}
              >
                Desactivar cliente
              </Button>
            )}
          </>
        ) : (
          <>
            <p className="mt-3 max-w-xl text-[0.9rem] leading-relaxed text-steel-300">
              Este cliente está inactivo: no puede recibir mensualidades y no cuenta
              en los resúmenes. Su historial sigue intacto.
            </p>
            <Button
              size="sm"
              className="mt-5"
              onClick={() => cambiarEstado(true)}
              disabled={enviando}
            >
              {enviando ? "Reactivando…" : "Reactivar cliente"}
            </Button>
          </>
        )}
      </section>

      {/* ------------------------- Mensualidades ----------------------- */}
      <section aria-labelledby="titulo-mensualidades" className="mt-10">
        <h2
          id="titulo-mensualidades"
          className="font-display text-[1.9rem] text-chalk"
        >
          Mensualidades
        </h2>

        {ultima ? (
          <div className="mt-5 flex flex-col gap-4 border border-ink-700 bg-ink-900 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="eyebrow text-steel-400">Última mensualidad</p>
              <p className="mt-2 text-[1.05rem] font-semibold text-chalk">
                {nombreDelPlan(ultima)}
                {ultima.duracionMeses
                  ? ` · ${textoDeDuracion(ultima.duracionMeses)}`
                  : ""}
              </p>
              <p className="mt-1 text-[0.88rem] text-steel-300">
                {formatearFecha(ultima.fechaInicio)} →{" "}
                {formatearFecha(ultima.fechaVencimiento)} ·{" "}
                {formatearPesos(ultima.valor)}
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:items-end">
              <EstadoMensualidad estado={ultima.estado} />
              <span className="text-[0.85rem] text-steel-300">
                {textoDeDias(ultima.diasRestantes)}
              </span>
            </div>
          </div>
        ) : null}

        {ficha.items.length === 0 ? (
          <EstadoVacio
            titulo="Todavía no tiene mensualidades"
            className="mt-5"
            accion={
              cliente.activo ? (
                <Button
                  as={Link}
                  to={rutaMensualidadNueva({ clienteId: cliente.id })}
                  size="sm"
                >
                  Registrar la primera
                </Button>
              ) : null
            }
          >
            {cliente.activo
              ? "Registra su primera mensualidad para que pueda consultarla en la página pública."
              : "Reactiva al cliente para poder registrarle una mensualidad."}
          </EstadoVacio>
        ) : (
          <div className="mt-6">
            <h3 className="eyebrow text-steel-400">
              Historial · de la más reciente a la más antigua
            </h3>
            <div className="mt-3">
              <TablaResponsive
                titulo="Historial de mensualidades"
                columnas={columnas}
                filas={ficha.items}
                claveDeFila={(m) => m.id}
                ocupado={cargando}
                tarjeta={(m) => (
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <span className="font-semibold text-chalk">
                        {nombreDelPlan(m)}
                      </span>
                      <EstadoMensualidad estado={m.estado} />
                    </div>
                    <p className="text-[0.85rem] text-steel-300">
                      {formatearFecha(m.fechaInicio)} →{" "}
                      {formatearFecha(m.fechaVencimiento)} ·{" "}
                      {formatearPesos(m.valor)}
                    </p>
                    <Marcas mensualidad={m} />
                  </div>
                )}
              />
            </div>
            <p className="mt-4 text-[0.8rem] text-steel-500">
              Las mensualidades registradas no se modifican ni se borran: cada
              renovación es un registro nuevo.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
