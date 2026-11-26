import mongoose from "../../src/config/mongoose.js";
import { esModalidadValida } from "../../src/config/tarifas.js";
import { Client } from "../../src/models/Client.js";
import { Membership } from "../../src/models/Membership.js";
import { idsValidos } from "../../src/repositories/ids.js";
import { exigirRango } from "../../src/repositories/membership.repository.js";
import { coincideConBusqueda } from "../../src/utils/busqueda.js";
import { normalizarDocumento } from "../../src/validators/client.validator.js";

/**
 * Réplicas EN MEMORIA de los repositorios del panel (clientes y mensualidades).
 *
 * Cumplen el MISMO contrato que los repositorios reales (src/repositories/*.js) y
 * una suite de contrato (test/contract/) se ejecuta contra las dos, así que una
 * réplica que se desviara de MongoDB lo delataría esa suite.
 *
 * Qué reutilizan de verdad: los MODELOS de Mongoose. Cada alta pasa por
 * `new Modelo(datos).validate()`, con lo que los normalizadores, los validadores y
 * el gancho de `nombreBusqueda` son los de producción. Lo único que simulan a mano
 * es lo que pone MongoDB y no Mongoose: los ÍNDICES ÚNICOS (con el mismo error
 * E11000 y las mismas claves), las consultas, el orden y la paginación.
 *
 * ATOMICIDAD: la comprobación de unicidad y la inserción ocurren en un bloque
 * síncrono, sin ningún `await` entre medias, igual que MongoDB inserta un
 * documento y su entrada de índice de forma atómica. Entre dos llamadas, en
 * cambio, el bucle de eventos puede intercalar otras: `ganchos` permite forzar
 * el peor entrelazado en las pruebas de concurrencia.
 */

function errorDuplicado(coleccion, indice, keyPattern, keyValue) {
  return Object.assign(
    new Error(
      `E11000 duplicate key error collection: forja-test.${coleccion} index: ${indice}`
    ),
    { name: "MongoServerError", code: 11000, keyPattern, keyValue }
  );
}

function aRegistroDeCliente(interno) {
  return {
    id: interno.id,
    nombre: interno.nombre,
    ...(interno.documento === undefined ? {} : { documento: interno.documento }),
    codigoCliente: interno.codigoCliente,
    telefono: interno.telefono ?? null,
    email: interno.email ?? null,
    activo: interno.activo,
    createdAt: interno.createdAt,
    updatedAt: interno.updatedAt,
  };
}

function aRegistroDeMensualidad(interno) {
  return {
    id: interno.id,
    clienteId: interno.clienteId,
    modalidad: interno.modalidad ?? null,
    duracionMeses: interno.duracionMeses ?? null,
    secuencia: interno.secuencia ?? null,
    fechaInicio: interno.fechaInicio,
    fechaVencimiento: interno.fechaVencimiento,
    valor: interno.valor,
    valorRenovacion: interno.valorRenovacion,
    createdAt: interno.createdAt,
    updatedAt: interno.updatedAt,
  };
}

const comparar = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Crea los dos repositorios sobre el mismo «almacenamiento».
 *
 * @param {object} [opciones]
 * @param {object} [opciones.ganchos]  funciones async opcionales para provocar entrelazados:
 *   despuesDeLeerHistorial(clienteId), antesDeInsertarMensualidad(datos)
 * @param {boolean} [opciones.sinIndiceDeSecuencia]  CONTROL NEGATIVO de las pruebas
 *   de concurrencia: omite el índice único (clienteId, secuencia) para demostrar
 *   que SIN él las operaciones simultáneas sí crean períodos superpuestos.
 */
export function crearRepositoriosEnMemoria({
  ganchos = {},
  sinIndiceDeSecuencia = false,
} = {}) {
  const clientes = new Map(); // id -> interno
  const mensualidades = new Map(); // id -> interno
  let reloj = Date.UTC(2027, 0, 1);
  const marca = () => new Date((reloj += 1000)); // crece siempre: orden de alta determinista
  const llamadas = [];

  // El validador de Membership consulta Client.exists (una consulta a MongoDB).
  // Aquí se resuelve contra el almacén en memoria.
  const existeOriginal = Client.exists;
  Client.exists = async (filtro) =>
    clientes.has(String(filtro?._id)) ? { _id: filtro._id } : null;

  /* ------------------------------ clientes ------------------------------ */

  function comprobarUnicosDeCliente(candidato, { ignorarId } = {}) {
    for (const otro of clientes.values()) {
      if (otro.id === ignorarId) continue;
      if (otro.documento === candidato.documento) {
        throw errorDuplicado(
          "clientes",
          "documento_unico",
          { documento: 1 },
          {
            documento: candidato.documento,
          }
        );
      }
      if (otro.codigoCliente === candidato.codigoCliente) {
        throw errorDuplicado(
          "clientes",
          "codigo_cliente_unico",
          { codigoCliente: 1 },
          { codigoCliente: candidato.codigoCliente }
        );
      }
    }
  }

  const repoClientes = {
    async crear(datos) {
      llamadas.push(["clientes.crear"]);
      const doc = new Client(datos);
      await doc.validate();
      const objeto = doc.toObject();
      const interno = {
        id: String(objeto._id),
        nombre: objeto.nombre,
        documento: objeto.documento,
        codigoCliente: objeto.codigoCliente,
        telefono: objeto.telefono,
        email: objeto.email,
        activo: objeto.activo,
        nombreBusqueda: objeto.nombreBusqueda,
        createdAt: marca(),
        updatedAt: null,
      };
      interno.updatedAt = interno.createdAt;

      comprobarUnicosDeCliente(interno); // síncrono hasta guardar: atómico
      clientes.set(interno.id, interno);
      return aRegistroDeCliente(interno);
    },

    async buscarPorId(id) {
      llamadas.push(["clientes.buscarPorId", id]);
      const interno = clientes.get(String(id));
      return interno ? aRegistroDeCliente(interno) : null;
    },

    async buscarParaConsultaPublica(documento) {
      llamadas.push(["clientes.buscarParaConsultaPublica"]);
      if (typeof documento !== "string") {
        throw new TypeError("El documento debe ser texto.");
      }
      // Mongoose aplica el normalizador del modelo también a los filtros.
      const buscado = normalizarDocumento(documento);
      const encontrados = [...clientes.values()].filter(
        (c) => c.documento === buscado
      );
      // Ninguno o más de uno (ambiguo): no se devuelve a nadie.
      if (encontrados.length !== 1) return null;
      // Solo lo que la consulta pública necesita: ni documento ni correo. El teléfono
      // se lee para compararlo con los 4 dígitos.
      const [interno] = encontrados;
      return {
        id: interno.id,
        nombre: interno.nombre,
        activo: interno.activo,
        telefono: interno.telefono ?? null,
      };
    },

    async buscarPorIds(ids) {
      llamadas.push(["clientes.buscarPorIds", ids.length]);
      return (ids.length === 0 ? [] : idsValidos(ids))
        .map((id) => clientes.get(String(id)))
        .filter(Boolean)
        .map(aRegistroDeCliente);
    },

    async actualizar(id, cambios) {
      llamadas.push(["clientes.actualizar", id]);
      const existente = clientes.get(String(id));
      if (!existente) return null;

      const doc = Client.hydrate({
        _id: new mongoose.Types.ObjectId(existente.id),
        nombre: existente.nombre,
        documento: existente.documento,
        codigoCliente: existente.codigoCliente,
        telefono: existente.telefono,
        email: existente.email,
        activo: existente.activo,
        nombreBusqueda: existente.nombreBusqueda,
        createdAt: existente.createdAt,
        updatedAt: existente.updatedAt,
      });
      doc.set(cambios);
      await doc.validate();
      const objeto = doc.toObject();

      const actualizado = {
        ...existente,
        nombre: objeto.nombre,
        documento: objeto.documento,
        telefono: objeto.telefono,
        email: objeto.email,
        activo: objeto.activo,
        nombreBusqueda: objeto.nombreBusqueda,
        updatedAt: marca(),
      };
      comprobarUnicosDeCliente(actualizado, { ignorarId: existente.id });
      clientes.set(existente.id, actualizado);
      return aRegistroDeCliente(actualizado);
    },

    async listar({
      busqueda = null,
      activo,
      orden = "nombre_asc",
      pagina,
      limite,
    }) {
      llamadas.push(["clientes.listar"]);
      let filas = [...clientes.values()].filter(
        (c) =>
          (activo === undefined || c.activo === activo) &&
          coincideConBusqueda(busqueda, c)
      );
      const ordenes = {
        nombre_asc: (a, b) =>
          comparar(a.nombreBusqueda, b.nombreBusqueda) || comparar(a.id, b.id),
        nombre_desc: (a, b) =>
          comparar(b.nombreBusqueda, a.nombreBusqueda) || comparar(b.id, a.id),
        recientes: (a, b) =>
          comparar(b.createdAt.getTime(), a.createdAt.getTime()) ||
          comparar(b.id, a.id),
      };
      if (typeof orden !== "string" || !Object.hasOwn(ordenes, orden)) {
        throw new TypeError(`Orden de clientes desconocido: ${String(orden)}`);
      }
      filas = filas.sort(ordenes[orden]);

      return {
        items: filas
          .slice((pagina - 1) * limite, pagina * limite)
          .map(aRegistroDeCliente),
        total: filas.length,
      };
    },

    async contar({ activo } = {}) {
      llamadas.push(["clientes.contar"]);
      return [...clientes.values()].filter(
        (c) => activo === undefined || c.activo === activo
      ).length;
    },
  };

  /* --------------------------- mensualidades ---------------------------- */

  function ultimaDe(internos) {
    // La que termina más tarde; a igual vencimiento, la que empieza más tarde.
    return internos.reduce((mejor, actual) => {
      const orden =
        comparar(actual.fechaVencimiento, mejor.fechaVencimiento) ||
        comparar(actual.fechaInicio, mejor.fechaInicio);
      return orden > 0 ? actual : mejor;
    });
  }

  /** La última mensualidad de cada cliente ACTIVO, filtrada y ordenada. */
  function ultimasFiltradas({ busqueda = null, rango, modalidad }) {
    exigirRango(rango);
    if (modalidad !== undefined && !esModalidadValida(modalidad)) {
      throw new TypeError("Modalidad no válida.");
    }
    const porCliente = new Map();
    for (const interno of mensualidades.values()) {
      const lista = porCliente.get(interno.clienteId) ?? [];
      lista.push(interno);
      porCliente.set(interno.clienteId, lista);
    }

    const filas = [];
    for (const [clienteId, lista] of porCliente) {
      const cliente = clientes.get(clienteId);
      if (!cliente || cliente.activo !== true) continue;

      const ultima = ultimaDe(lista);
      if (rango?.desde !== undefined && ultima.fechaVencimiento < rango.desde)
        continue;
      if (rango?.hasta !== undefined && ultima.fechaVencimiento > rango.hasta)
        continue;
      if (modalidad !== undefined && ultima.modalidad !== modalidad) continue;
      if (!coincideConBusqueda(busqueda, cliente)) continue;

      filas.push({ ultima, cliente });
    }
    return filas;
  }

  const repoMensualidades = {
    async crear(datos) {
      llamadas.push(["mensualidades.crear"]);
      await ganchos.antesDeInsertarMensualidad?.(datos);

      const doc = new Membership(datos);
      await doc.validate();
      const objeto = doc.toObject();
      const interno = {
        id: String(objeto._id),
        clienteId: String(objeto.clienteId),
        modalidad: objeto.modalidad,
        duracionMeses: objeto.duracionMeses,
        secuencia: objeto.secuencia,
        fechaInicio: objeto.fechaInicio,
        fechaVencimiento: objeto.fechaVencimiento,
        valor: objeto.valor,
        valorRenovacion: objeto.valorRenovacion,
        createdAt: marca(),
        updatedAt: null,
      };
      interno.updatedAt = interno.createdAt;

      // --- Bloque síncrono: «comprobar índices únicos + insertar» es atómico. ---
      for (const otra of mensualidades.values()) {
        if (otra.clienteId !== interno.clienteId) continue;
        if (otra.fechaInicio === interno.fechaInicio) {
          throw errorDuplicado(
            "mensualidades",
            "cliente_inicio_unico",
            { clienteId: 1, fechaInicio: 1 },
            { clienteId: interno.clienteId, fechaInicio: interno.fechaInicio }
          );
        }
        if (
          !sinIndiceDeSecuencia &&
          interno.secuencia !== undefined &&
          interno.secuencia >= 1 && // índice PARCIAL: solo si el campo existe
          otra.secuencia === interno.secuencia
        ) {
          throw errorDuplicado(
            "mensualidades",
            "cliente_secuencia_unica",
            { clienteId: 1, secuencia: 1 },
            { clienteId: interno.clienteId, secuencia: interno.secuencia }
          );
        }
      }
      mensualidades.set(interno.id, interno);
      // -------------------------------------------------------------------------
      return aRegistroDeMensualidad(interno);
    },

    async buscarPorId(id) {
      llamadas.push(["mensualidades.buscarPorId", id]);
      const interno = mensualidades.get(String(id));
      return interno ? aRegistroDeMensualidad(interno) : null;
    },

    async ultimaDeCliente(clienteId) {
      llamadas.push(["mensualidades.ultimaDeCliente", String(clienteId)]);
      const [id] = idsValidos([clienteId]);
      const suyas = [...mensualidades.values()].filter((m) => m.clienteId === id);
      return suyas.length === 0 ? null : aRegistroDeMensualidad(ultimaDe(suyas));
    },

    async historialDeCliente(clienteId) {
      llamadas.push(["mensualidades.historialDeCliente", String(clienteId)]);
      const historial = [...mensualidades.values()]
        .filter((m) => m.clienteId === String(clienteId))
        .sort((a, b) => comparar(a.fechaInicio, b.fechaInicio))
        .map(aRegistroDeMensualidad);
      await ganchos.despuesDeLeerHistorial?.(String(clienteId));
      return historial;
    },

    async historialDeClientes(clienteIds) {
      llamadas.push(["mensualidades.historialDeClientes", clienteIds.length]);
      const buscados = new Set(
        clienteIds.length === 0 ? [] : idsValidos(clienteIds)
      );
      return [...mensualidades.values()]
        .filter((m) => buscados.has(m.clienteId))
        .sort(
          (a, b) =>
            comparar(a.clienteId, b.clienteId) ||
            comparar(a.fechaInicio, b.fechaInicio)
        )
        .map(aRegistroDeMensualidad);
    },

    async listarUltimas({
      busqueda = null,
      rango,
      modalidad,
      orden = "vencimiento_asc",
      pagina,
      limite,
    }) {
      llamadas.push(["mensualidades.listarUltimas"]);
      const ordenes = {
        vencimiento_asc: (a, b) =>
          comparar(a.ultima.fechaVencimiento, b.ultima.fechaVencimiento) ||
          comparar(a.cliente.nombreBusqueda, b.cliente.nombreBusqueda) ||
          comparar(a.ultima.id, b.ultima.id),
        vencimiento_desc: (a, b) =>
          comparar(b.ultima.fechaVencimiento, a.ultima.fechaVencimiento) ||
          comparar(a.cliente.nombreBusqueda, b.cliente.nombreBusqueda) ||
          comparar(a.ultima.id, b.ultima.id),
        nombre_asc: (a, b) =>
          comparar(a.cliente.nombreBusqueda, b.cliente.nombreBusqueda) ||
          comparar(a.ultima.id, b.ultima.id),
      };
      if (typeof orden !== "string" || !Object.hasOwn(ordenes, orden)) {
        throw new TypeError(`Orden de mensualidades desconocido: ${String(orden)}`);
      }
      const filas = ultimasFiltradas({ busqueda, rango, modalidad }).sort(
        ordenes[orden]
      );

      return {
        items: filas.slice((pagina - 1) * limite, pagina * limite).map((fila) => ({
          mensualidad: aRegistroDeMensualidad(fila.ultima),
          cliente: {
            id: fila.cliente.id,
            nombre: fila.cliente.nombre,
            codigoCliente: fila.cliente.codigoCliente,
            activo: fila.cliente.activo,
          },
        })),
        total: filas.length,
      };
    },

    async contarUltimas({ rango, modalidad } = {}) {
      llamadas.push(["mensualidades.contarUltimas"]);
      return ultimasFiltradas({ rango, modalidad }).length;
    },
  };

  return {
    clientes: repoClientes,
    mensualidades: repoMensualidades,
    /** Para inspeccionar el estado desde las pruebas. */
    almacen: { clientes, mensualidades },
    llamadas,
    /** Devuelve `Client.exists` a su implementación real. Llamar al terminar. */
    cerrar() {
      Client.exists = existeOriginal;
    },
  };
}
