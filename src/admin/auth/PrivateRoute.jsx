import { Navigate, Outlet, useLocation } from "react-router-dom";
import { RUTA_LOGIN } from "@/admin/rutas";
import { useAuth } from "./useAuth";

/**
 * Ruta privada: sin sesión de administrador NO se renderiza nada de lo que
 * cuelga de ella (ni un instante) y se envía a la pantalla de acceso, guardando
 * dónde se quería entrar para volver tras iniciar sesión.
 *
 * Es solo la puerta de la INTERFAZ: la protección real está en la API, que
 * exige un token válido en cada petición.
 */
export function PrivateRoute() {
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return (
      <Navigate
        to={RUTA_LOGIN}
        replace
        state={{ from: { pathname: location.pathname } }}
      />
    );
  }

  return <Outlet />;
}
