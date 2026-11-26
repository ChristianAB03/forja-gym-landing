import { useContext } from "react";
import { AuthContext } from "./AuthContext";

/**
 * Sesión del administrador:
 *
 *   status          "anonymous" | "authenticating" | "authenticated"
 *   isAuthenticated
 *   admin           { id, nombre, email, rol } o null
 *   expiresAt       momento (ms) en que se cierra la sesión, o null
 *   notice          "expired" si la sesión se cerró sola; null en el resto de casos
 *   login({ email, password })   Promise<admin>; lanza ApiError si falla
 *   logout()
 *   verifySession() Promise<boolean>; true solo si el servidor confirmó la sesión
 *   clearNotice()
 *   api             cliente HTTP que adjunta el token solo y cierra la sesión ante un 401
 */
export function useAuth() {
  const contexto = useContext(AuthContext);
  if (contexto === null) {
    throw new Error("useAuth debe usarse dentro de <AuthProvider>.");
  }
  return contexto;
}
