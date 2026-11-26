import { Navigate, Route, Routes } from "react-router-dom";
import { PrivateRoute } from "@/admin/auth/PrivateRoute";
import { AdminShell } from "@/admin/components/AdminShell";
import { ClienteDetallePage } from "@/admin/pages/ClienteDetallePage";
import { ClienteNuevoPage } from "@/admin/pages/ClienteNuevoPage";
import { ClientesPage } from "@/admin/pages/ClientesPage";
import { LoginPage } from "@/admin/pages/LoginPage";
import { MensualidadNuevaPage } from "@/admin/pages/MensualidadNuevaPage";
import { MensualidadesPage } from "@/admin/pages/MensualidadesPage";
import { PanelPage } from "@/admin/pages/PanelPage";
import { RUTA_LOGIN, RUTA_PANEL } from "@/admin/rutas";

/**
 * Rutas del panel. Todo lo privado cuelga de <PrivateRoute> (sin sesión no se
 * monta NADA) y comparte el armazón con la navegación (<AdminShell>).
 *
 *   /admin/login                  pública (solo para entrar)
 *   /admin                        resumen
 *   /admin/clientes               lista, búsqueda y filtros
 *   /admin/clientes/nuevo         alta de un cliente
 *   /admin/clientes/:id           ficha: datos, estado e historial
 *   /admin/mensualidades          la última mensualidad de cada cliente activo
 *   /admin/mensualidades/nueva    registrar o renovar (con vista previa)
 *   cualquier otra → /admin (que, sin sesión, lleva al acceso)
 */
export function AdminRoutes() {
  return (
    <Routes>
      <Route path={RUTA_LOGIN} element={<LoginPage />} />
      <Route path={RUTA_PANEL} element={<PrivateRoute />}>
        <Route element={<AdminShell />}>
          <Route index element={<PanelPage />} />
          <Route path="clientes" element={<ClientesPage />} />
          <Route path="clientes/nuevo" element={<ClienteNuevoPage />} />
          <Route path="clientes/:id" element={<ClienteDetallePage />} />
          <Route path="mensualidades" element={<MensualidadesPage />} />
          <Route path="mensualidades/nueva" element={<MensualidadNuevaPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to={RUTA_PANEL} replace />} />
    </Routes>
  );
}
