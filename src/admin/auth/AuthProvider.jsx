import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { API_URL, createApiClient } from "@/lib/api";
import { AuthContext } from "./AuthContext";
import { crearAlmacenDeSesion, leerAdmin, leerSesion } from "./sesion";

/*
 * Estado de la sesión del administrador.
 *
 * DÓNDE VIVE EL TOKEN: solo en memoria, en una variable privada de un cierre
 * (`crearAlmacenDeSesion`). No está en el estado de React ni en un `ref` (se
 * verían en las herramientas de React), ni en localStorage, sessionStorage,
 * cookies o la URL, ni se imprime en la consola.
 * Consecuencia que se asume a propósito: al recargar la página o cerrar la
 * pestaña la sesión se pierde y hay que iniciar sesión de nuevo. Guardar el
 * token donde sobreviva a una recarga lo dejaría al alcance de cualquier script
 * que se ejecute en la página (XSS); una cookie entre dominios distintos
 * (Vercel y Render) exigiría SameSite=None, Secure y defensa CSRF.
 *
 * LA SESIÓN SE CIERRA SOLA cuando:
 *   - pasa su duración (temporizador), o se comprueba al volver a la pestaña;
 *   - cualquier petición con sesión recibe un 401 (caducó o la cuenta se desactivó).
 * En esos casos se avisa en la pantalla de acceso (`notice: "expired"`).
 */
export function AuthProvider({ children, baseUrl = API_URL, fetchImpl }) {
  const [almacen] = useState(crearAlmacenDeSesion);
  const loginEnCursoRef = useRef(null);

  const [sesion, setSesion] = useState(null); // { admin, expiresAt } | null
  const [autenticando, setAutenticando] = useState(false);
  const [aviso, setAviso] = useState(null); // "expired" | null

  const cerrar = useCallback(
    (motivo = null) => {
      almacen.olvidar();
      setSesion(null);
      setAviso(motivo);
    },
    [almacen]
  );

  const client = useMemo(
    () =>
      createApiClient({
        baseUrl,
        fetchImpl,
        getToken: almacen.leerToken,
        // Un 401 que llega TARDE (de una petición anterior) no debe cerrar una
        // sesión NUEVA: solo se cierra si el token sigue siendo el que falló.
        onUnauthorized: ({ token }) => {
          if (almacen.leerToken() === token) cerrar("expired");
        },
      }),
    [baseUrl, fetchImpl, almacen, cerrar]
  );

  const login = useCallback(
    ({ email, password }) => {
      // Un doble clic no lanza dos inicios de sesión: se reutiliza el que está en curso.
      if (loginEnCursoRef.current) return loginEnCursoRef.current;

      setAviso(null);
      setAutenticando(true);

      const intento = (async () => {
        try {
          const cuerpo = await client.post(
            "/api/auth/login",
            { email, password },
            { auth: false }
          );
          const nueva = leerSesion(cuerpo);
          almacen.guardar(nueva.token, nueva.expiresAt);
          setSesion({ admin: nueva.admin, expiresAt: nueva.expiresAt });
          return nueva.admin;
        } finally {
          loginEnCursoRef.current = null;
          setAutenticando(false);
        }
      })();

      loginEnCursoRef.current = intento;
      return intento;
    },
    [client, almacen]
  );

  const logout = useCallback(() => cerrar(null), [cerrar]);
  const clearNotice = useCallback(() => setAviso(null), []);

  /**
   * Pregunta al servidor si la sesión sigue valiendo (GET /api/auth/me).
   * Devuelve true SOLO si el servidor la confirmó. Un 401 cierra la sesión (lo
   * hace el cliente HTTP); un fallo de red no dice nada sobre la sesión y la
   * deja como está.
   */
  const verifySession = useCallback(async () => {
    const token = almacen.leerToken();
    if (!token) return false;
    if (Date.now() >= almacen.leerExpiracion()) {
      cerrar("expired");
      return false;
    }

    try {
      const cuerpo = await client.get("/api/auth/me");
      const admin = leerAdmin(cuerpo);
      if (almacen.leerToken() !== token) return false; // mientras tanto cambió la sesión
      setSesion((actual) => (actual ? { ...actual, admin } : actual));
      return true;
    } catch {
      return false;
    }
  }, [client, almacen, cerrar]);

  const autenticado = sesion !== null;
  const expiraEn = sesion?.expiresAt ?? 0;

  // Cierre automático al cumplirse la duración de la sesión.
  useEffect(() => {
    if (!autenticado) return undefined;
    const id = setTimeout(
      () => cerrar("expired"),
      Math.max(expiraEn - Date.now(), 0)
    );
    return () => clearTimeout(id);
  }, [autenticado, expiraEn, cerrar]);

  // Al volver a la pestaña (tras un rato, o tras suspender el equipo) se
  // comprueba la sesión: los temporizadores pueden haberse retrasado y la cuenta
  // pudo desactivarse mientras tanto.
  useEffect(() => {
    if (!autenticado) return undefined;
    const alVolver = () => {
      if (document.visibilityState === "visible") void verifySession();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [autenticado, verifySession]);

  const valor = useMemo(
    () => ({
      status: autenticado
        ? "authenticated"
        : autenticando
          ? "authenticating"
          : "anonymous",
      isAuthenticated: autenticado,
      admin: sesion?.admin ?? null,
      expiresAt: sesion?.expiresAt ?? null,
      notice: aviso,
      login,
      logout,
      verifySession,
      clearNotice,
      api: client,
    }),
    [
      autenticado,
      autenticando,
      sesion,
      aviso,
      login,
      logout,
      verifySession,
      clearNotice,
      client,
    ]
  );

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}
