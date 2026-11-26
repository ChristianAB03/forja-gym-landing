import mongoose from "../src/config/mongoose.js";
import { definirContratoDeRepositorios } from "./contract/repositorios.contrato.js";
import { crearRepositoriosEnMemoria } from "./fakes/repositorios.js";

/**
 * El contrato de los repositorios ejecutado contra las RÉPLICAS EN MEMORIA que
 * usan las pruebas de servicios y de la API. La misma suite se ejecuta contra
 * MongoDB real en test/mongo/repositorios.mongo.test.js.
 */
definirContratoDeRepositorios({
  nombre: "réplicas en memoria",
  abrir: async () => {
    const repos = crearRepositoriosEnMemoria();
    return {
      clientes: repos.clientes,
      mensualidades: repos.mensualidades,
      async limpiar() {
        repos.almacen.clientes.clear();
        repos.almacen.mensualidades.clear();
      },
      /** Como una mensualidad guardada antes de la etapa 5: sin modalidad ni orden. */
      async insertarAnterior(datos) {
        const id = String(new mongoose.Types.ObjectId());
        repos.almacen.mensualidades.set(id, {
          id,
          ...datos,
          clienteId: String(datos.clienteId),
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      },
      /** Otro cliente con el MISMO documento, saltándose la unicidad (un índice ausente). */
      async conDocumentoRepetido(documento, prueba) {
        const id = String(new mongoose.Types.ObjectId());
        repos.almacen.clientes.set(id, {
          id,
          nombre: "Duplicado Prueba",
          documento,
          codigoCliente: "FGDUPLICADO1",
          activo: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        try {
          await prueba();
        } finally {
          repos.almacen.clientes.delete(id);
        }
      },
      async cerrar() {
        repos.cerrar();
      },
    };
  },
});
