import { LoaderCircle, RotateCw, TriangleAlert } from "lucide-react";
import { describirError } from "@/admin/lib/errores";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

/** Indicador de carga. `role="status"` lo anuncia a los lectores de pantalla. */
export function Cargando({ etiqueta = "Cargando…", className }) {
  return (
    <p
      role="status"
      className={cn(
        "flex items-center gap-3 py-10 text-[0.9rem] text-steel-300",
        className
      )}
    >
      <LoaderCircle
        className="h-4 w-4 animate-spin text-flame-400 motion-reduce:animate-none"
        aria-hidden="true"
      />
      {etiqueta}
    </p>
  );
}

/** Pantalla vacía: dice QUÉ falta y, si se puede, qué hacer. */
export function EstadoVacio({ titulo, children, accion, className }) {
  return (
    <div
      className={cn(
        "border border-dashed border-ink-600 px-6 py-12 text-center",
        className
      )}
    >
      <p className="font-display text-[1.6rem] text-chalk">{titulo}</p>
      {children && (
        <p className="mx-auto mt-3 max-w-md text-[0.92rem] leading-relaxed text-steel-300">
          {children}
        </p>
      )}
      {accion && (
        <div className="mt-6 flex flex-wrap justify-center gap-3">{accion}</div>
      )}
    </div>
  );
}

/** Mensaje de error con (si se pasa) botón de reintentar. */
export function ErrorDeCarga({
  error,
  onReintentar,
  titulo = "No se pudieron cargar los datos",
}) {
  const { mensaje } = describirError(error);
  return (
    <div
      role="alert"
      className="flex flex-col gap-4 border border-red-500/50 bg-red-500/10 px-5 py-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <TriangleAlert
          className="mt-0.5 h-5 w-5 shrink-0 text-red-300"
          aria-hidden="true"
        />
        <div>
          <p className="font-semibold text-chalk">{titulo}</p>
          <p className="mt-1 text-[0.9rem] leading-relaxed text-red-200">
            {mensaje}
          </p>
        </div>
      </div>
      {onReintentar && (
        <Button
          variant="ghost"
          size="sm"
          onClick={onReintentar}
          className="shrink-0"
        >
          <RotateCw className="h-4 w-4" aria-hidden="true" />
          Reintentar
        </Button>
      )}
    </div>
  );
}

const TIPOS_DE_AVISO = {
  error: "border-red-500/50 bg-red-500/10 text-red-200",
  ok: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200",
  info: "border-ink-600 bg-ink-900 text-steel-300",
};

/** Aviso en línea. Los errores usan `role="alert"` (se anuncian ya); el resto, `status`. */
export function Aviso({ tipo = "info", children, className }) {
  return (
    <p
      role={tipo === "error" ? "alert" : "status"}
      className={cn(
        "border px-4 py-3 text-[0.9rem] leading-relaxed",
        TIPOS_DE_AVISO[tipo],
        className
      )}
    >
      {children}
    </p>
  );
}
