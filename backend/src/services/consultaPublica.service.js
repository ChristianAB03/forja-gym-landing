import { presentarConsultaPublica } from "../presenters/consultaPublica.presenter.js";
import { coincidenUltimosDigitos } from "../validators/client.validator.js";

/**
 * Identificador que ningún cliente puede tener (un ObjectId real lleva la fecha
 * de creación, así que nunca es todo ceros). Se usa para hacer la segunda
 * consulta aunque no haya cliente.
 */
const SIN_CLIENTE = "000000000000000000000000";

/**
 * La consulta pública de mensualidad: dados el documento de una persona y los
 * últimos 4 dígitos de su teléfono, qué se le puede enseñar. SOLO LEE: no hay
 * ninguna escritura en este servicio.
 *
 *   1. Busca al cliente por su documento (el repositorio solo lee id, nombre,
 *      activo y teléfono: el documento y el correo ni salen de la base de datos).
 *   2. Comprueba que esté activo y que los 4 dígitos sean el final de su teléfono
 *      registrado. Sin teléfono registrado no hay forma de comprobarlo: no pasa.
 *   3. Solo entonces trae la ÚLTIMA mensualidad (la que termina más tarde: si
 *      renovó por adelantado, la renovación). Una sola fila, nunca el historial.
 *   4. Construye la respuesta con la lista blanca del presentador público; el
 *      estado y los días restantes los calcula el backend con la fecha de Bogotá.
 *
 * Devuelve `null` en TODOS los casos que desde fuera deben ser indistinguibles:
 * documento no registrado, cliente inactivo, sin teléfono, dígitos que no
 * coinciden o sin mensualidades. El controlador responde lo mismo a todos. Además
 * se hacen SIEMPRE las dos consultas (con un identificador que no existe cuando
 * no se ha comprobado a nadie), para que ni el número de viajes a la base de datos
 * delate si un documento está registrado; y así tampoco se lee la mensualidad de
 * quien no ha superado la comprobación.
 *
 * Los errores de la base de datos se relanzan SIN su texto original: un mensaje
 * del controlador de MongoDB podría repetir el filtro de la consulta, es decir,
 * el documento, y acabaría en el registro del servidor.
 *
 * @param {object} deps
 * @param {object} deps.clientes       repositorio de clientes
 * @param {object} deps.mensualidades  repositorio de mensualidades
 * @param {() => Date} [deps.ahora]    reloj (se fija en las pruebas)
 */
export function createConsultaPublicaService({
  clientes,
  mensualidades,
  ahora = () => new Date(),
}) {
  async function leer(cedula, digitos) {
    try {
      const cliente = await clientes.buscarParaConsultaPublica(cedula);
      const comprobado =
        cliente?.activo === true &&
        coincidenUltimosDigitos(cliente.telefono, digitos)
          ? cliente
          : null;
      const ultima = await mensualidades.ultimaDeCliente(
        comprobado?.id ?? SIN_CLIENTE
      );
      return { cliente: comprobado, ultima };
    } catch (error) {
      // Solo el tipo y el código del fallo: nada que pueda contener datos personales.
      const codigo = error?.code === undefined ? "" : ` (${String(error.code)})`;
      throw new Error(
        `Consulta pública: fallo al leer la base de datos: ${error?.name ?? "Error"}${codigo}`
      );
    }
  }

  return {
    /**
     * @param {string} cedula   ya validada y normalizada (como se guarda)
     * @param {string} digitos  los 4 últimos del teléfono, ya validados
     */
    async consultar(cedula, digitos) {
      const { cliente, ultima } = await leer(cedula, digitos);
      if (!cliente || !ultima) return null;

      return presentarConsultaPublica({
        cliente,
        mensualidad: ultima,
        ahora: ahora(),
      });
    },
  };
}
