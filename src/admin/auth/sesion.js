import { ApiError } from "@/lib/api";

/*
 * Lectura defensiva de las respuestas de sesión del backend. Lo que llega de la
 * red no se da por bueno: si no tiene la forma esperada se rechaza, y nunca
 * llega a guardarse como sesión.
 */

// Margen para que el cierre local ocurra un poco ANTES de que el servidor
// rechace el token (el tiempo de ida y vuelta de la respuesta de inicio de sesión).
export const MARGEN_EXPIRACION_MS = 5_000;

/**
 * Dónde se guarda el token: una variable PRIVADA dentro de un cierre. No es
 * estado de React, ni un `ref` (ambos se ven en las herramientas de desarrollo
 * de React), ni una propiedad de un objeto que se pueda recorrer; solo se
 * alcanza a través de estas cuatro funciones. Nunca toca localStorage,
 * sessionStorage, cookies ni la URL.
 */
export function crearAlmacenDeSesion() {
  let token = null;
  let expiraEn = 0;

  return {
    leerToken: () => token,
    leerExpiracion: () => expiraEn,
    guardar(nuevoToken, expira) {
      token = nuevoToken;
      expiraEn = expira;
    },
    olvidar() {
      token = null;
      expiraEn = 0;
    },
  };
}

const respuestaInvalida = () =>
  new ApiError({
    status: 200,
    code: "INVALID_RESPONSE",
    message: "El servidor respondió de forma inesperada. Inténtalo de nuevo.",
  });

const esTexto = (valor) => typeof valor === "string" && valor.length > 0;

/** { id, nombre, email, rol } o lanza INVALID_RESPONSE. Solo esos cuatro campos. */
export function leerAdmin(cuerpo) {
  const admin = cuerpo?.data?.admin;
  if (
    !admin ||
    typeof admin !== "object" ||
    !esTexto(admin.id) ||
    !esTexto(admin.nombre) ||
    !esTexto(admin.email) ||
    !esTexto(admin.rol)
  ) {
    throw respuestaInvalida();
  }
  return { id: admin.id, nombre: admin.nombre, email: admin.email, rol: admin.rol };
}

/**
 * Respuesta de POST /api/auth/login → { token, admin, expiresAt }.
 *
 * `expiresAt` (milisegundos) se calcula con `expiresIn` —una DURACIÓN— y el
 * reloj de este equipo, no con la fecha del servidor: así un reloj mal puesto no
 * cierra la sesión antes de tiempo ni la deja abierta de más.
 */
export function leerSesion(cuerpo, ahora = Date.now()) {
  const datos = cuerpo?.data;
  const duracion = datos?.expiresIn;
  if (!esTexto(datos?.token) || !Number.isFinite(duracion) || duracion <= 0) {
    throw respuestaInvalida();
  }

  return {
    token: datos.token,
    admin: leerAdmin(cuerpo),
    expiresAt: ahora + Math.max(duracion * 1000 - MARGEN_EXPIRACION_MS, 0),
  };
}
