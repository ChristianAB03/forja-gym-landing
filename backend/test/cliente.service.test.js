import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createClienteService } from "../src/services/cliente.service.js";
import { crearRepositoriosEnMemoria } from "./fakes/repositorios.js";

/*
 * Servicio de clientes con repositorios en memoria: lo que no se ve desde HTTP
 * (el reintento del código, los errores traducidos) y las garantías de siempre.
 */
const AHORA = new Date("2027-03-10T15:00:00Z");

function montar({ envolver } = {}) {
  const repos = crearRepositoriosEnMemoria();
  const clientes = envolver ? envolver(repos.clientes) : repos.clientes;
  const servicio = createClienteService({
    clientes,
    mensualidades: repos.mensualidades,
    ahora: () => AHORA,
  });
  return { repos, servicio, cerrar: () => repos.cerrar() };
}

const duplicadoDeCodigo = () =>
  Object.assign(
    new Error("E11000 duplicate key error index: codigo_cliente_unico"),
    {
      name: "MongoServerError",
      code: 11000,
      keyPattern: { codigoCliente: 1 },
    }
  );

describe("cliente.service: alta", () => {
  it("si el código generado ya existe (casi imposible), genera otro y sigue: el administrador no lo nota", async () => {
    let intentos = 0;
    const { servicio, cerrar } = montar({
      envolver: (repo) => ({
        ...repo,
        crear: async (datos) => {
          if (++intentos < 3) throw duplicadoDeCodigo();
          return repo.crear(datos);
        },
      }),
    });
    try {
      const cliente = await servicio.crear({
        nombre: "Ana Pérez",
        documento: "1012345678",
      });
      assert.equal(intentos, 3);
      assert.match(cliente.codigoCliente, /^FG[A-Z0-9]{10}$/);
    } finally {
      cerrar();
    }
  });

  it("tras tres colisiones seguidas se rinde con un 409 claro (no reintenta sin fin)", async () => {
    let intentos = 0;
    const { servicio, cerrar } = montar({
      envolver: (repo) => ({
        ...repo,
        crear: async () => {
          intentos++;
          throw duplicadoDeCodigo();
        },
      }),
    });
    try {
      await assert.rejects(
        servicio.crear({ nombre: "Ana Pérez", documento: "1012345678" }),
        {
          statusCode: 409,
          code: "DUPLICATE_KEY",
        }
      );
      assert.equal(intentos, 3);
    } finally {
      cerrar();
    }
  });

  it("un documento repetido NO se reintenta: es un 409 a la primera, sin repetir el documento", async () => {
    let intentos = 0;
    const { servicio, cerrar } = montar({
      envolver: (repo) => ({
        ...repo,
        crear: async (datos) => {
          intentos++;
          return repo.crear(datos);
        },
      }),
    });
    try {
      await servicio.crear({ nombre: "Ana Pérez", documento: "1012345678" });
      const error = await servicio
        .crear({ nombre: "Otra Persona", documento: "1.012.345.678" })
        .catch((e) => e);
      assert.equal(error.statusCode, 409);
      assert.ok(!JSON.stringify(error).includes("1012345678"));
      assert.equal(intentos, 2, "una sola vez por llamada");
    } finally {
      cerrar();
    }
  });
});

describe("cliente.service: errores y estado", () => {
  it("un cliente inexistente es un 404 CLIENT_NOT_FOUND en cada operación", async () => {
    const { servicio, cerrar } = montar();
    const id = "a".repeat(24);
    try {
      for (const operacion of [
        () => servicio.obtener(id),
        () => servicio.editar(id, { nombre: "Ana Pérez" }),
        () => servicio.cambiarEstado(id, false),
        () => servicio.historial(id),
      ]) {
        await assert.rejects(operacion(), {
          statusCode: 404,
          code: "CLIENT_NOT_FOUND",
        });
      }
    } finally {
      cerrar();
    }
  });

  it("desactivar y reactivar conserva el cliente y es idempotente", async () => {
    const { servicio, cerrar } = montar();
    try {
      const { id } = await servicio.crear({
        nombre: "Ana Pérez",
        documento: "1012345678",
      });
      assert.equal((await servicio.cambiarEstado(id, false)).activo, false);
      assert.equal((await servicio.cambiarEstado(id, false)).activo, false);
      assert.equal((await servicio.cambiarEstado(id, true)).activo, true);
      assert.equal((await servicio.obtener(id)).nombre, "Ana Pérez");
    } finally {
      cerrar();
    }
  });

  it("el filtro «activo» y la búsqueda llegan al repositorio tal cual", async () => {
    const { servicio, cerrar } = montar();
    try {
      const a = await servicio.crear({
        nombre: "Ana Uno",
        documento: "1012345001",
      });
      await servicio.crear({ nombre: "Beto Dos", documento: "1012345002" });
      await servicio.cambiarEstado(a.id, false);

      const base = { busqueda: null, orden: "nombre_asc", pagina: 1, limite: 10 };
      assert.deepEqual(
        (await servicio.listar({ ...base, activo: false })).items.map(
          (c) => c.nombre
        ),
        ["Ana Uno"]
      );
      assert.deepEqual(
        (await servicio.listar({ ...base, activo: true })).items.map(
          (c) => c.nombre
        ),
        ["Beto Dos"]
      );
      assert.equal((await servicio.listar({ ...base })).items.length, 2);
    } finally {
      cerrar();
    }
  });
});
