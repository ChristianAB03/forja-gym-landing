/*
 * Rutas del panel de administración.
 *
 * Módulo SIN React: lo importan el enrutador del panel, el servidor de
 * desarrollo (vite.config.js) y las pruebas.
 */
export const RUTA_LOGIN = "/admin/login";
export const RUTA_PANEL = "/admin";
export const RUTA_CLIENTES = "/admin/clientes";
export const RUTA_CLIENTE_NUEVO = "/admin/clientes/nuevo";
export const RUTA_MENSUALIDADES = "/admin/mensualidades";
export const RUTA_MENSUALIDAD_NUEVA = "/admin/mensualidades/nueva";

/** Detalle de un cliente. El id viene de la API (24 hex), pero se codifica por si acaso. */
export function rutaDeCliente(id) {
  return `${RUTA_CLIENTES}/${encodeURIComponent(id)}`;
}

/**
 * Registrar o renovar una mensualidad, opcionalmente ya con el cliente elegido:
 *   rutaMensualidadNueva({ clienteId, tipo: "renovacion" })
 */
export function rutaMensualidadNueva({ clienteId, tipo } = {}) {
  const parametros = new URLSearchParams();
  if (clienteId) parametros.set("cliente", clienteId);
  if (tipo) parametros.set("tipo", tipo);
  const texto = parametros.toString();
  return texto ? `${RUTA_MENSUALIDAD_NUEVA}?${texto}` : RUTA_MENSUALIDAD_NUEVA;
}

/** ¿Pertenece la ruta al panel? Solo `/admin` y `/admin/…`: no `/administrador` ni `/adminx`. */
export function esRutaAdmin(pathname) {
  return (
    typeof pathname === "string" &&
    (pathname === RUTA_PANEL || pathname.startsWith(`${RUTA_PANEL}/`))
  );
}

/**
 * Adónde volver tras iniciar sesión. `from` viene del estado de navegación y se
 * trata como NO confiable: solo se acepta una ruta interna del panel (y nunca la
 * de acceso); cualquier otra cosa lleva al panel.
 */
export function destinoTrasLogin(from) {
  const ruta = from?.pathname;
  if (
    typeof ruta !== "string" ||
    !esRutaAdmin(ruta) ||
    ruta === RUTA_LOGIN ||
    ruta.startsWith(`${RUTA_LOGIN}/`) ||
    ruta.includes("//") ||
    ruta.includes("\\")
  ) {
    return RUTA_PANEL;
  }
  return ruta;
}
