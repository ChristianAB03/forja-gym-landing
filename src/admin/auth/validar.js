/*
 * Validación del formulario de acceso, antes de enviar nada al servidor.
 *
 * Es una comodidad (avisa al instante y ahorra una petición): la validación que
 * cuenta es la del backend, que vuelve a comprobarlo todo. Las reglas replican
 * las del backend a propósito para que no discrepen.
 */

const EMAIL =
  /^[a-z0-9._%+'-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

// bcrypt solo procesa los 72 primeros BYTES; el backend rechaza lo que pase de ahí.
const MAX_BYTES_PASSWORD = 72;

export function validarCredenciales({ email, password }) {
  const errores = {};

  const correo = email.trim().toLowerCase();
  if (correo === "") {
    errores.email = "Ingresa tu correo electrónico.";
  } else if (
    correo.length > 254 ||
    correo.indexOf("@") > 64 ||
    !EMAIL.test(correo)
  ) {
    errores.email = "Escribe un correo válido, por ejemplo nombre@dominio.com.";
  }

  if (password === "") {
    errores.password = "Ingresa tu contraseña.";
  } else if (new TextEncoder().encode(password).length > MAX_BYTES_PASSWORD) {
    errores.password = "La contraseña no es válida.";
  }

  return errores;
}
