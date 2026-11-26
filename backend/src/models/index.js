import { Admin } from "./Admin.js";
import { Client } from "./Client.js";
import { Membership } from "./Membership.js";

export { Admin, Client, Membership };

export const MODELOS = Object.freeze([Client, Membership, Admin]);

/**
 * Crea las colecciones y construye los índices de TODOS los modelos, y espera
 * a que terminen.
 *
 * Es imprescindible: la unicidad del documento, del código de cliente, del
 * correo y del inicio de cada mensualidad la garantizan los índices únicos de
 * MongoDB. Si no existen, esas restricciones no existen y se podrían guardar
 * duplicados. Mongoose los crea solo al conectar, pero sin esperar; server.js
 * llama a esta función antes de abrir el puerto, para que ninguna solicitud
 * se atienda antes de que los índices estén listos.
 *
 * Falla (y con ella el arranque) si MongoDB rechaza un índice; p. ej., si ya
 * hay datos duplicados que impiden crear uno único.
 */
export async function initModels() {
  await Promise.all(MODELOS.map((modelo) => modelo.init()));
}
