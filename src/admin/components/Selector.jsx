import { ChevronDown } from "lucide-react";
import { Select } from "@/components/ui/Field";
import { cn } from "@/lib/utils";

/**
 * Lista desplegable con su etiqueta y una flecha visible (el `Select` base quita
 * la del navegador y sin ella no se distingue de un campo de texto).
 */
export function Selector({ etiqueta, className, children, ...props }) {
  return (
    <label className={cn("flex flex-col gap-2.5", className)}>
      <span className="eyebrow text-steel-400">{etiqueta}</span>
      <span className="relative block">
        <Select {...props}>{children}</Select>
        <ChevronDown
          className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-steel-400"
          aria-hidden="true"
        />
      </span>
    </label>
  );
}
