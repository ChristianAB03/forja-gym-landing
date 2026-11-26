import { useEffect, useId, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import {
  ArrowLeft,
  Clock,
  Eye,
  EyeOff,
  LoaderCircle,
  TriangleAlert,
} from "lucide-react";
import { destinoTrasLogin } from "@/admin/rutas";
import { describirErrorDeLogin } from "@/admin/auth/mensajes";
import { useAuth } from "@/admin/auth/useAuth";
import { validarCredenciales } from "@/admin/auth/validar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { Logo } from "@/components/ui/Logo";
import { cn } from "@/lib/utils";

const ESPERA_AVISO_MS = 6_000;

/**
 * El servidor gratuito se duerme tras 15 minutos sin uso y tarda hasta un
 * minuto en despertar. Se monta solo mientras se espera la respuesta, y su
 * temporizador nace y muere con él.
 */
function AvisoServidorLento() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => setVisible(true), ESPERA_AVISO_MS);
    return () => clearTimeout(id);
  }, []);

  if (!visible) return null;
  return (
    <p role="status" className="text-[0.85rem] leading-relaxed text-steel-300">
      El servidor puede tardar hasta un minuto en despertar si llevaba rato sin uso.
      Gracias por esperar.
    </p>
  );
}

/** Pantalla de acceso del administrador. No hay registro: las cuentas las crea un comando manual. */
export function LoginPage() {
  const { isAuthenticated, status, login, notice, clearNotice } = useAuth();
  const location = useLocation();

  const idTitulo = useId();
  const idEmail = useId();
  const idPassword = useId();
  const idErrorEmail = `${idEmail}-error`;
  const idErrorPassword = `${idPassword}-error`;

  const [verPassword, setVerPassword] = useState(false);
  const [errores, setErrores] = useState({});
  const [errorServidor, setErrorServidor] = useState("");

  const cargando = status === "authenticating";

  // Ya con sesión: no tiene sentido ver el acceso; se vuelve adonde se quería ir.
  if (isAuthenticated) {
    return <Navigate to={destinoTrasLogin(location.state?.from)} replace />;
  }

  async function enviar(evento) {
    evento.preventDefault();
    if (cargando) return;

    const formulario = evento.currentTarget; // se guarda: tras un `await` ya vale null
    const datos = new FormData(formulario);
    const email = String(datos.get("email") ?? "");
    const password = String(datos.get("password") ?? "");

    clearNotice();
    setErrorServidor("");

    const invalidos = validarCredenciales({ email, password });
    setErrores(invalidos);
    if (invalidos.email) return formulario.elements.email.focus();
    if (invalidos.password) return formulario.elements.password.focus();

    try {
      await login({ email: email.trim(), password });
    } catch (error) {
      const { mensaje, campos } = describirErrorDeLogin(error);
      setErrores(campos);
      setErrorServidor(mensaje);
      // La contraseña no se deja escrita tras un fallo; el correo sí, para no reescribirlo.
      const campoPassword = formulario.elements.password;
      campoPassword.value = "";
      campoPassword.focus();
    }
  }

  return (
    <div className="flex min-h-[100svh] flex-col bg-ink-950">
      <header className="shell flex items-center justify-between gap-4 py-6">
        <a href="/" aria-label="Forja Gym: volver al sitio">
          <Logo />
        </a>
        <a
          href="/"
          className="eyebrow inline-flex min-h-11 items-center gap-2 text-steel-300 hover:text-chalk"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Volver al sitio
        </a>
      </header>

      <main className="flex flex-1 items-center justify-center px-5 pb-20 pt-6">
        <section aria-labelledby={idTitulo} className="w-full max-w-[26rem]">
          <p className="eyebrow text-flame-400">Acceso restringido</p>
          <h1
            id={idTitulo}
            className="font-display mt-4 text-[clamp(2.6rem,10vw,3.75rem)] text-chalk"
          >
            Entrar al panel
          </h1>
          <p className="mt-4 text-[0.95rem] leading-relaxed text-steel-300">
            Solo para el equipo de Forja Gym. Las cuentas no se crean desde esta
            página: pídela a quien administra el sistema.
          </p>

          <form
            method="post"
            noValidate
            onSubmit={enviar}
            aria-busy={cargando}
            className="mt-9 flex flex-col gap-6"
          >
            {notice === "expired" && (
              <p
                role="status"
                className="flex items-start gap-3 border border-ink-600 bg-ink-900 px-4 py-3 text-[0.9rem] leading-relaxed text-steel-300"
              >
                <Clock
                  className="mt-0.5 h-4 w-4 shrink-0 text-flame-400"
                  aria-hidden="true"
                />
                Tu sesión expiró. Inicia sesión de nuevo.
              </p>
            )}

            {errorServidor && (
              <p
                role="alert"
                className="flex items-start gap-3 border border-red-500/50 bg-red-500/10 px-4 py-3 text-[0.9rem] leading-relaxed text-red-300"
              >
                <TriangleAlert
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                {errorServidor}
              </p>
            )}

            <div className="flex flex-col gap-2.5">
              <label htmlFor={idEmail} className="eyebrow text-steel-400">
                Correo electrónico
              </label>
              <Input
                id={idEmail}
                name="email"
                type="email"
                inputMode="email"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                aria-invalid={errores.email ? "true" : undefined}
                aria-describedby={errores.email ? idErrorEmail : undefined}
                className={errores.email ? "border-red-500/70" : undefined}
              />
              {errores.email && (
                <p id={idErrorEmail} className="text-[0.82rem] text-red-400">
                  {errores.email}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2.5">
              <label htmlFor={idPassword} className="eyebrow text-steel-400">
                Contraseña
              </label>
              <div className="relative">
                <Input
                  id={idPassword}
                  name="password"
                  type={verPassword ? "text" : "password"}
                  autoComplete="current-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  aria-invalid={errores.password ? "true" : undefined}
                  aria-describedby={errores.password ? idErrorPassword : undefined}
                  className={cn("pr-14", errores.password && "border-red-500/70")}
                />
                <button
                  type="button"
                  onClick={() => setVerPassword((visible) => !visible)}
                  aria-pressed={verPassword}
                  aria-label="Mostrar contraseña"
                  className="absolute inset-y-0 right-0 grid w-12 place-items-center text-steel-400 transition-colors hover:text-chalk"
                >
                  {verPassword ? (
                    <EyeOff
                      className="h-[1.15rem] w-[1.15rem]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Eye className="h-[1.15rem] w-[1.15rem]" aria-hidden="true" />
                  )}
                </button>
              </div>
              {errores.password && (
                <p id={idErrorPassword} className="text-[0.82rem] text-red-400">
                  {errores.password}
                </p>
              )}
            </div>

            <Button type="submit" size="lg" disabled={cargando} className="w-full">
              {cargando ? (
                <>
                  <LoaderCircle
                    className="h-4 w-4 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                  Verificando…
                </>
              ) : (
                "Entrar"
              )}
            </Button>

            {/* Anuncio para lectores de pantalla: existe siempre para que el cambio se lea. */}
            <p role="status" className="sr-only">
              {cargando ? "Verificando credenciales…" : ""}
            </p>
            {cargando && <AvisoServidorLento />}
          </form>
        </section>
      </main>
    </div>
  );
}
