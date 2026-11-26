import { createClientRepository } from "../repositories/client.repository.js";
import { createMembershipRepository } from "../repositories/membership.repository.js";
import { createClienteService } from "./cliente.service.js";
import { createDashboardService } from "./dashboard.service.js";
import { createMensualidadService } from "./mensualidad.service.js";

/**
 * Los servicios del panel de administración, ya conectados entre sí.
 *
 * Los repositorios se pueden inyectar (las pruebas pasan réplicas en memoria
 * con el mismo contrato); sin ellos se usan los reales sobre MongoDB.
 *
 * @param {object} [opciones]
 * @param {object} [opciones.repositorios]  { clientes, mensualidades }
 * @param {() => Date} [opciones.ahora]     reloj (se fija en las pruebas)
 */
export function createPanelServices({
  repositorios = {},
  ahora = () => new Date(),
} = {}) {
  const clientes = repositorios.clientes ?? createClientRepository();
  const mensualidades = repositorios.mensualidades ?? createMembershipRepository();

  return {
    clientes: createClienteService({ clientes, mensualidades, ahora }),
    mensualidades: createMensualidadService({ clientes, mensualidades, ahora }),
    dashboard: createDashboardService({ clientes, mensualidades, ahora }),
  };
}
