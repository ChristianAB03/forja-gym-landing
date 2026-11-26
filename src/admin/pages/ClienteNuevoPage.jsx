import { ArrowLeft, CalendarPlus, LoaderCircle, UserCheck } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/admin/auth/useAuth";
import { CampoDeTexto } from "@/admin/components/CampoDeTexto";
import { CodigoCliente } from "@/admin/components/CodigoCliente";
import { Aviso } from "@/admin/components/Estados";
import { PageHeader } from "@/admin/components/PageHeader";
import { useEnvio } from "@/admin/hooks/useEnvio";
import { describirError } from "@/admin/lib/errores";
import { RUTA_CLIENTES, rutaDeCliente, rutaMensualidadNueva } from "@/admin/rutas";
import { Button } from "@/components/ui/Button";

const CAMPOS_VACIOS = { nombre: "", documento: "", telefono: "", email: "" };

/**
 * Alta de un cliente. El administrador escribe nombre, documento y, si los hay,
 * teléfono y correo. El CÓDIGO lo genera el backend (no se puede escribir ni
 * cambiar) y se muestra al terminar, listo para copiar.
 */
export function ClienteNuevoPage() {
  const { api } = useAuth();
  const { enviando, ejecutar } = useEnvio();

  const [campos, setCampos] = useState(CAMPOS_VACIOS);
  const [errores, setErrores] = useState({});
  const [errorGeneral, setErrorGeneral] = useState("");
  const [creado, setCreado] = useState(null);

  const cambiar = (nombre) => (evento) =>
    setCampos((actuales) => ({ ...actuales, [nombre]: evento.target.value }));

  async function enviar(evento) {
    evento.preventDefault();
    setErrorGeneral("");

    // Solo se envía lo que tiene contenido: el teléfono y el correo son opcionales.
    const cuerpo = {
      nombre: campos.nombre.trim(),
      documento: campos.documento.trim(),
    };
    if (campos.telefono.trim()) cuerpo.telefono = campos.telefono.trim();
    if (campos.email.trim()) cuerpo.email = campos.email.trim();

    const faltan = {};
    if (!cuerpo.nombre) faltan.nombre = "Escribe el nombre del cliente.";
    if (!cuerpo.documento) faltan.documento = "Escribe el documento del cliente.";
    setErrores(faltan);
    if (Object.keys(faltan).length > 0) {
      evento.currentTarget.elements[Object.keys(faltan)[0]]?.focus();
      return;
    }

    await ejecutar(async () => {
      try {
        const respuesta = await api.post("/api/admin/clientes", cuerpo);
        setCreado(respuesta.data.cliente);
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

  function registrarOtro() {
    setCampos(CAMPOS_VACIOS);
    setErrores({});
    setErrorGeneral("");
    setCreado(null);
  }

  if (creado) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader eyebrow="Clientes" titulo="Cliente registrado" />
        <section
          aria-labelledby="titulo-creado"
          className="mt-9 border border-emerald-500/40 bg-emerald-500/5 p-6 sm:p-8"
        >
          <p className="flex items-center gap-2.5 text-emerald-300">
            <UserCheck className="h-5 w-5" aria-hidden="true" />
            <span id="titulo-creado" className="font-semibold">
              {creado.nombre} ya es cliente del gimnasio.
            </span>
          </p>
          <p className="eyebrow mt-8 text-steel-400">Código del cliente</p>
          <CodigoCliente codigo={creado.codigoCliente} grande className="mt-3" />
          <p className="mt-4 max-w-xl text-[0.9rem] leading-relaxed text-steel-300">
            Identifica al cliente dentro del gimnasio: lo generó el sistema y no se
            puede cambiar.{" "}
            {creado.telefono
              ? "Para consultar su mensualidad en la página pública, el cliente usa su número de documento y los últimos 4 dígitos de su teléfono."
              : "No registraste su teléfono: agrégalo en su ficha para que pueda consultar su mensualidad en la página pública."}
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Button
              as={Link}
              to={rutaMensualidadNueva({ clienteId: creado.id })}
              size="sm"
            >
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              Registrar su mensualidad
            </Button>
            <Button
              as={Link}
              to={rutaDeCliente(creado.id)}
              variant="ghost"
              size="sm"
            >
              Ver cliente
            </Button>
            <Button variant="quiet" size="sm" onClick={registrarOtro}>
              Registrar otro cliente
            </Button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        to={RUTA_CLIENTES}
        className="eyebrow inline-flex min-h-11 items-center gap-2 text-steel-300 hover:text-flame-400"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Clientes
      </Link>
      <PageHeader
        className="mt-2"
        eyebrow="Clientes"
        titulo="Nuevo cliente"
        descripcion="El sistema genera su código. La mensualidad se registra después, en un paso aparte."
      />

      <form
        method="post"
        noValidate
        onSubmit={enviar}
        aria-busy={enviando}
        className="mt-9 flex flex-col gap-6"
      >
        {errorGeneral && <Aviso tipo="error">{errorGeneral}</Aviso>}

        <div className="grid gap-6 sm:grid-cols-2">
          <CampoDeTexto
            etiqueta="Nombre completo"
            name="nombre"
            obligatorio
            autoComplete="off"
            value={campos.nombre}
            onChange={cambiar("nombre")}
            error={errores.nombre}
            maxLength={100}
          />
          <CampoDeTexto
            etiqueta="Documento"
            name="documento"
            obligatorio
            autoComplete="off"
            inputMode="text"
            value={campos.documento}
            onChange={cambiar("documento")}
            error={errores.documento}
            ayuda="Se guarda sin puntos, espacios ni guiones. No puede repetirse."
            maxLength={30}
          />
          <CampoDeTexto
            etiqueta="Teléfono"
            name="telefono"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            value={campos.telefono}
            onChange={cambiar("telefono")}
            error={errores.telefono}
            ayuda="Opcional. Sin él no puede consultar su mensualidad en la web."
            maxLength={30}
          />
          <CampoDeTexto
            etiqueta="Correo electrónico"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={campos.email}
            onChange={cambiar("email")}
            error={errores.email}
            ayuda="Opcional."
            maxLength={254}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={enviando}>
            {enviando ? (
              <>
                <LoaderCircle
                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
                Registrando…
              </>
            ) : (
              "Registrar cliente"
            )}
          </Button>
          <Button as={Link} to={RUTA_CLIENTES} variant="quiet">
            Cancelar
          </Button>
        </div>
        <p role="status" className="sr-only">
          {enviando ? "Registrando el cliente…" : ""}
        </p>
      </form>
    </div>
  );
}
