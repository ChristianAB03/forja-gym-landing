import {
  presentarCliente,
  presentarMensualidad,
  presentarPaginacion,
} from "../presenters/panel.presenter.js";
import { AppError } from "../utils/AppError.js";
import { translateMongooseError } from "../utils/mongooseErrors.js";
import {
  obtenerMembresiaVigente,
  obtenerUltimaMembresia,
  ordenarHistorial,
} from "./membership.service.js";

/**
 * Gestión de clientes del panel: alta, consulta, búsqueda, edición, baja y
 * reactivación, e historial de mensualidades.
 *
 * REGLAS
 *   - El código de cliente lo genera el sistema (modelo Client): ni se recibe ni
 *     se puede cambiar.
 *   - Un cliente NUNCA se borra: se desactiva y conserva su historial. Mientras
 *     esté inactivo no recibe mensualidades (mensualidad.service.js).
 *   - El documento es único (índice de MongoDB): un duplicado devuelve 409 sin
 *     repetir el documento en el mensaje.
 *
 * Depende de repositorios inyectados (src/repositories/*), así que se prueba sin
 * MongoDB. `ahora` es el reloj: se puede fijar en las pruebas.
 */

/* El código es de 10 caracteres de un alfabeto de 30: una colisión es
   prácticamente imposible (con 10 000 clientes, ~1 entre 12 millones), pero si
   ocurre solo hay que generar otro. */
const INTENTOS_DE_CODIGO = 3;

function clienteNoEncontrado() {
  return new AppError(404, "Cliente no encontrado.", { code: "CLIENT_NOT_FOUND" });
}

function esColisionDeCodigo(err) {
  return err?.code === 11000 && err.keyPattern && "codigoCliente" in err.keyPattern;
}

const aErrorDeLaApi = (err) => translateMongooseError(err) ?? err;

export function createClienteService({
  clientes,
  mensualidades,
  ahora = () => new Date(),
}) {
  const ultimaPresentada = (historial, ahoraActual) => {
    const ultima = obtenerUltimaMembresia(historial);
    return ultima
      ? presentarMensualidad(ultima, { ahora: ahoraActual, esUltima: true })
      : null;
  };

  async function cargar(id) {
    const cliente = await clientes.buscarPorId(id);
    if (!cliente) throw clienteNoEncontrado();
    return cliente;
  }

  return {
    /** @param {{ nombre, documento, telefono?, email? }} datos ya validados */
    async crear(datos) {
      for (let intento = 1; ; intento++) {
        try {
          return presentarCliente(await clientes.crear(datos));
        } catch (err) {
          if (esColisionDeCodigo(err) && intento < INTENTOS_DE_CODIGO) continue;
          throw aErrorDeLaApi(err);
        }
      }
    },

    async obtener(id) {
      const cliente = await cargar(id);
      const historial = await mensualidades.historialDeCliente(id);
      return presentarCliente(cliente, {
        ultimaMensualidad: ultimaPresentada(historial, ahora()),
      });
    },

    /**
     * Una página de clientes, cada uno con el resumen de su última mensualidad.
     * El historial de TODA la página se trae con una sola consulta.
     */
    async listar({ busqueda, activo, orden, pagina, limite }) {
      const { items, total } = await clientes.listar({
        busqueda,
        activo,
        orden,
        pagina,
        limite,
      });
      const filas = await mensualidades.historialDeClientes(items.map((c) => c.id));
      const ahoraActual = ahora();

      const porCliente = new Map();
      for (const fila of filas) {
        const lista = porCliente.get(fila.clienteId) ?? [];
        lista.push(fila);
        porCliente.set(fila.clienteId, lista);
      }

      return {
        items: items.map((cliente) =>
          presentarCliente(cliente, {
            ultimaMensualidad: ultimaPresentada(
              porCliente.get(cliente.id) ?? [],
              ahoraActual
            ),
          })
        ),
        paginacion: presentarPaginacion({ pagina, limite, total }),
      };
    },

    /** @param {object} cambios nombre, documento, telefono, email (ya validados; el código no se puede enviar) */
    async editar(id, cambios) {
      let actualizado;
      try {
        actualizado = await clientes.actualizar(id, cambios);
      } catch (err) {
        throw aErrorDeLaApi(err);
      }
      if (!actualizado) throw clienteNoEncontrado();

      const historial = await mensualidades.historialDeCliente(id);
      return presentarCliente(actualizado, {
        ultimaMensualidad: ultimaPresentada(historial, ahora()),
      });
    },

    /** Activa o desactiva. No borra nada: el historial se conserva. Es idempotente. */
    async cambiarEstado(id, activo) {
      const actualizado = await clientes.actualizar(id, { activo });
      if (!actualizado) throw clienteNoEncontrado();

      const historial = await mensualidades.historialDeCliente(id);
      return presentarCliente(actualizado, {
        ultimaMensualidad: ultimaPresentada(historial, ahora()),
      });
    },

    /** El historial completo del cliente, de la más reciente a la más antigua. */
    async historial(id) {
      const cliente = await cargar(id);
      const registros = await mensualidades.historialDeCliente(id);
      const ahoraActual = ahora();

      const ultima = obtenerUltimaMembresia(registros);
      const enCurso = obtenerMembresiaVigente(registros, ahoraActual);

      return {
        cliente: presentarCliente(cliente, {
          ultimaMensualidad: ultima
            ? presentarMensualidad(ultima, { ahora: ahoraActual, esUltima: true })
            : null,
        }),
        items: ordenarHistorial(registros, { descendente: true }).map((registro) =>
          presentarMensualidad(registro, {
            ahora: ahoraActual,
            esUltima: registro.id === ultima?.id,
            enCursoId: enCurso?.id ?? null,
          })
        ),
      };
    },
  };
}
