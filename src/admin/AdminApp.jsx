import { BrowserRouter } from "react-router-dom";
import { AdminRoutes } from "@/admin/AdminRoutes";
import { AuthProvider } from "@/admin/auth/AuthProvider";

/**
 * Aplicación del panel de administración. Es una página aparte (admin.html): el
 * sitio público no carga nada de esto, ni el enrutador.
 */
export default function AdminApp() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AdminRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
