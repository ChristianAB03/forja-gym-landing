import { useId } from "react";
import { Input } from "@/components/ui/Field";
import { cn } from "@/lib/utils";

/**
 * Campo de formulario accesible: etiqueta enlazada, ayuda y error asociados con
 * `aria-describedby`, y `aria-invalid` cuando hay error. El error llega ya
 * redactado (de la validación del servidor); aquí solo se muestra.
 */
export function CampoDeTexto({
  etiqueta,
  error,
  ayuda,
  obligatorio = false,
  className,
  ...props
}) {
  const id = useId();
  const idAyuda = `${id}-ayuda`;
  const idError = `${id}-error`;
  const descritoPor = [ayuda ? idAyuda : null, error ? idError : null]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={cn("flex flex-col gap-2.5", className)}>
      <label htmlFor={id} className="eyebrow text-steel-400">
        {etiqueta}
        {obligatorio && (
          <span aria-hidden="true" className="ml-1 text-flame-400">
            *
          </span>
        )}
      </label>
      <Input
        id={id}
        required={obligatorio}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={descritoPor || undefined}
        className={error ? "border-red-500/70" : undefined}
        {...props}
      />
      {ayuda && (
        <p id={idAyuda} className="text-[0.78rem] text-steel-500">
          {ayuda}
        </p>
      )}
      {error && (
        <p id={idError} className="text-[0.82rem] text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
