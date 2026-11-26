import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatearEntero } from "@/admin/lib/formato";
import { Button } from "@/components/ui/Button";

/**
 * Navegación entre páginas de una lista. Recibe la `paginacion` de la API
 * ({ pagina, limite, total, totalPaginas }); la aritmética de aquí solo describe
 * «mostrando X–Y de Z».
 */
export function Paginacion({ paginacion, onCambiar, ocupado = false }) {
  if (!paginacion || paginacion.total === 0) return null;

  const { pagina, limite, total, totalPaginas } = paginacion;
  const desde = (pagina - 1) * limite + 1;
  const hasta = Math.min(total, pagina * limite);

  return (
    <nav
      aria-label="Paginación"
      className="mt-6 flex flex-col items-center justify-between gap-4 sm:flex-row"
    >
      <p className="text-[0.85rem] text-steel-300" aria-live="polite">
        {desde > total
          ? `Esta página está vacía (hay ${formatearEntero(total)} en total).`
          : `Mostrando ${formatearEntero(desde)}–${formatearEntero(hasta)} de ${formatearEntero(total)}`}
      </p>
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="sm"
          disabled={pagina <= 1 || ocupado}
          onClick={() => onCambiar(pagina - 1)}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Anterior
        </Button>
        <span className="min-w-[6.5rem] text-center text-[0.85rem] text-steel-300">
          Página {pagina} de {totalPaginas}
        </span>
        <Button
          variant="ghost"
          size="sm"
          disabled={pagina >= totalPaginas || ocupado}
          onClick={() => onCambiar(pagina + 1)}
        >
          Siguiente
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
