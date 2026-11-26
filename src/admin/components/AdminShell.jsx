import { CalendarClock, LayoutDashboard, LogOut, Users } from "lucide-react";
import { useEffect, useRef } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/admin/auth/useAuth";
import { RUTA_CLIENTES, RUTA_MENSUALIDADES, RUTA_PANEL } from "@/admin/rutas";
import { Button } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { cn } from "@/lib/utils";

const ENLACES = [
  { a: RUTA_PANEL, etiqueta: "Resumen", Icono: LayoutDashboard, exacto: true },
  { a: RUTA_CLIENTES, etiqueta: "Clientes", Icono: Users },
  { a: RUTA_MENSUALIDADES, etiqueta: "Mensualidades", Icono: CalendarClock },
];

/**
 * Armazón de las pantallas privadas del panel. Su navegación es PROPIA y no tiene
 * nada que ver con la del sitio público:
 *
 *   - pantallas anchas (lg+): barra lateral fija con la marca y los tres módulos;
 *   - pantallas estrechas: pestañas fijas abajo, al alcance del pulgar;
 *   - en todas: una cabecera con la persona con sesión y «Cerrar sesión».
 *
 * El logotipo NO es un enlace al sitio público: salir de esta página recarga el
 * navegador y, como la sesión vive solo en memoria, la cerraría sin querer.
 */
function EnlacesDeNavegacion({ orientacion }) {
  const vertical = orientacion === "vertical";
  return (
    <ul className={cn(vertical ? "flex flex-col gap-1" : "grid grid-cols-3")}>
      {ENLACES.map(({ a, etiqueta, Icono, exacto }) => (
        <li key={a}>
          <NavLink
            to={a}
            end={exacto}
            className={({ isActive }) =>
              cn(
                "flex items-center transition-colors duration-200",
                vertical
                  ? "min-h-11 gap-3 border-l-2 px-4 text-[0.85rem] font-semibold uppercase tracking-[0.14em]"
                  : "min-h-14 flex-col justify-center gap-1 px-1 text-[0.62rem] font-semibold uppercase tracking-[0.12em]",
                isActive
                  ? vertical
                    ? "border-flame-500 bg-ink-900 text-chalk"
                    : "text-flame-400"
                  : vertical
                    ? "border-transparent text-steel-300 hover:bg-ink-900 hover:text-chalk"
                    : "text-steel-300 hover:text-chalk"
              )
            }
          >
            <Icono
              className={vertical ? "h-[1.1rem] w-[1.1rem]" : "h-5 w-5"}
              aria-hidden="true"
            />
            {etiqueta}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

export function AdminShell() {
  const { admin, logout } = useAuth();
  const { pathname } = useLocation();
  const principal = useRef(null);

  // Al cambiar de pantalla, el foco pasa al contenido: quien navega con teclado
  // o con lector de pantalla no se queda en el enlace que acaba de usar.
  useEffect(() => {
    principal.current?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <div className="min-h-[100svh] bg-ink-950 text-chalk lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:bg-flame-500 focus:px-4 focus:py-3 focus:text-ink-950"
      >
        Saltar al contenido
      </a>

      <aside className="sticky top-0 hidden h-[100svh] flex-col gap-10 border-r border-ink-800 px-3 py-6 lg:flex">
        <Logo className="px-4" />
        <nav aria-label="Secciones del panel">
          <EnlacesDeNavegacion orientacion="vertical" />
        </nav>
      </aside>

      <div className="flex min-h-[100svh] min-w-0 flex-col">
        <header className="border-b border-ink-800">
          <div className="flex h-16 items-center justify-between gap-4 px-5 md:px-10 lg:h-[4.5rem] xl:px-14">
            <Logo compact className="lg:hidden" />
            <span className="hidden lg:block" />
            <div className="flex items-center gap-3 sm:gap-4">
              <span className="max-w-[10rem] truncate text-[0.9rem] text-steel-300 sm:max-w-[16rem]">
                {admin?.nombre}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={logout}
                aria-label="Cerrar sesión"
                className="whitespace-nowrap"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Cerrar sesión</span>
              </Button>
            </div>
          </div>
        </header>

        <main
          id="contenido"
          ref={principal}
          tabIndex={-1}
          className="w-full flex-1 px-5 pb-28 pt-8 outline-none md:px-10 md:pt-10 lg:pb-14 xl:px-14"
        >
          <Outlet />
        </main>
      </div>

      <nav
        aria-label="Secciones del panel"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-700 bg-ink-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <EnlacesDeNavegacion orientacion="horizontal" />
      </nav>
    </div>
  );
}
