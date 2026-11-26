import { cn } from "@/lib/utils";

/** Cabecera de cada pantalla: etiqueta, título, descripción y las acciones principales. */
export function PageHeader({ eyebrow, titulo, descripcion, acciones, className }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow text-flame-400">{eyebrow}</p>}
        <h1 className="font-display mt-3 break-words text-[clamp(2.2rem,6vw,3.5rem)] text-chalk">
          {titulo}
        </h1>
        {descripcion && (
          <p className="mt-3 max-w-2xl text-[0.95rem] leading-relaxed text-steel-300">
            {descripcion}
          </p>
        )}
      </div>
      {acciones && (
        <div className="flex flex-wrap items-center gap-3">{acciones}</div>
      )}
    </div>
  );
}
