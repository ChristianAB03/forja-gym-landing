import mongoose from "../../src/config/mongoose.js";
import { Client } from "../../src/models/Client.js";
import { Membership } from "../../src/models/Membership.js";
import { createClientRepository } from "../../src/repositories/client.repository.js";
import { createMembershipRepository } from "../../src/repositories/membership.repository.js";
import { definirContratoDeRepositorios } from "../contract/repositorios.contrato.js";
import { HAY_MONGO, MOTIVO_DE_OMISION, abrirBaseDePrueba } from "./entorno.js";

/**
 * El MISMO contrato de repositorios, ahora contra los repositorios REALES
 * (Mongoose) sobre un MongoDB real: índices únicos, agregación de «última
 * mensualidad de cada cliente», búsqueda, orden y paginación.
 */
definirContratoDeRepositorios({
  nombre: "MongoDB real",
  omitir: HAY_MONGO ? false : MOTIVO_DE_OMISION,
  abrir: async () => {
    const base = await abrirBaseDePrueba();
    return {
      clientes: createClientRepository(),
      mensualidades: createMembershipRepository(),
      limpiar: base.limpiar,
      /** Inserción cruda, SIN pasar por el modelo: así eran las mensualidades de antes. */
      async insertarAnterior(datos) {
        await Membership.collection.insertOne({
          ...datos,
          clienteId: new mongoose.Types.ObjectId(datos.clienteId),
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      },
      /**
       * Otro cliente con el MISMO documento: hay que quitar el índice único de
       * verdad e insertar en crudo. Al terminar se borran y se restaura el índice.
       */
      async conDocumentoRepetido(documento, prueba) {
        await Client.collection.dropIndex("documento_unico");
        try {
          await Client.collection.insertOne({
            nombre: "Duplicado Prueba",
            documento,
            codigoCliente: "FGDUPLICADO1",
            activo: true,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
          await prueba();
        } finally {
          await Client.collection.deleteMany({ documento });
          await Client.createIndexes();
        }
      },
      cerrar: base.cerrar,
    };
  },
});
