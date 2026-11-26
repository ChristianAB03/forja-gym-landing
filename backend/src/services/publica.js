import { createClientRepository } from "../repositories/client.repository.js";
import { createMembershipRepository } from "../repositories/membership.repository.js";
import { createConsultaPublicaService } from "./consultaPublica.service.js";

/**
 * Los servicios de la parte PÚBLICA de la API (sin sesión), ya conectados.
 *
 * Los repositorios se pueden inyectar (las pruebas pasan réplicas en memoria con
 * el mismo contrato); sin ellos se usan los reales sobre MongoDB.
 *
 * @param {object} [opciones]
 * @param {object} [opciones.repositorios]  { clientes, mensualidades }
 * @param {() => Date} [opciones.ahora]     reloj (se fija en las pruebas)
 */
export function createPublicServices({
  repositorios = {},
  ahora = () => new Date(),
} = {}) {
  const clientes = repositorios.clientes ?? createClientRepository();
  const mensualidades = repositorios.mensualidades ?? createMembershipRepository();

  return {
    consulta: createConsultaPublicaService({ clientes, mensualidades, ahora }),
  };
}
