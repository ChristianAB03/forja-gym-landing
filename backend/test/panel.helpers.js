import { createPanelServices } from "../src/services/panel.js";
import { createPublicServices } from "../src/services/publica.js";
import { crearAdminDePrueba, crearAuth } from "./auth.helpers.js";
import { crearRepositoriosEnMemoria } from "./fakes/repositorios.js";
import { startApp } from "./helpers.js";

/** 10:00 en Bogotá del 10 de marzo de 2027: «hoy» de casi todas las pruebas del panel. */
export const HOY = "2027-03-10";
export const AHORA = new Date(`${HOY}T15:00:00Z`);

export const JSON_HEADERS = { "Content-Type": "application/json" };

// Los límites reales (300 solicitudes; 30 consultas públicas) harían fallar a las
// pruebas que repiten muchas solicitudes: se suben salvo en las que los prueban
// (esas pasan `PUBLIC_LOOKUP_RATE_LIMIT_MAX: undefined` para volver al valor real).
const LIMITES_ALTOS = {
  LOGIN_RATE_LIMIT_MAX: "100000",
  RATE_LIMIT_MAX: "100000",
  PUBLIC_LOOKUP_RATE_LIMIT_MAX: "100000",
};

/**
 * El panel REAL (createApp + servicios + controladores + validadores +
 * criptografía de la sesión) con repositorios en memoria y un reloj que la prueba
 * puede mover (`reloj.ahora = new Date(...)`). La misma aplicación sirve también
 * la consulta PÚBLICA (`/api/public`), conectada a las mismas réplicas y al mismo
 * reloj: los datos se preparan por el panel y se consultan como un visitante.
 */
export async function montarPanel({ env = {}, hooks = {}, dbState } = {}) {
  const { admin } = await crearAdminDePrueba({ email: "ana@forja-prueba.test" });
  const auth = crearAuth({ admins: [admin] });
  const repos = crearRepositoriosEnMemoria({ ganchos: hooks });
  const reloj = { ahora: AHORA };
  const panel = createPanelServices({
    repositorios: { clientes: repos.clientes, mensualidades: repos.mensualidades },
    ahora: () => reloj.ahora,
  });
  const publica = createPublicServices({
    repositorios: { clientes: repos.clientes, mensualidades: repos.mensualidades },
    ahora: () => reloj.ahora,
  });
  const app = await startApp({
    env: { ...LIMITES_ALTOS, ...env },
    authService: auth.authService,
    panel,
    publica,
    dbState,
  });
  const { token } = await auth.tokenService.sign(admin.id);

  const enviar = (metodo, ruta, cuerpo, headers = {}) => {
    const body =
      cuerpo === undefined
        ? undefined
        : typeof cuerpo === "string"
          ? cuerpo
          : JSON.stringify(cuerpo);
    return app.request(ruta, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined
          ? {}
          : { ...JSON_HEADERS, "Content-Length": Buffer.byteLength(body) }),
        ...headers,
      },
      body,
    });
  };

  return {
    app,
    admin,
    auth,
    repos,
    reloj,
    panel,
    publica,
    token,
    /** Solicitudes con la sesión del administrador. */
    api: {
      get: (ruta, headers) => enviar("GET", ruta, undefined, headers),
      post: (ruta, cuerpo, headers) => enviar("POST", ruta, cuerpo, headers),
      patch: (ruta, cuerpo, headers) => enviar("PATCH", ruta, cuerpo, headers),
      delete: (ruta, headers) => enviar("DELETE", ruta, undefined, headers),
      put: (ruta, cuerpo, headers) => enviar("PUT", ruta, cuerpo, headers),
    },
    /** Solicitudes SIN sesión (o con la cabecera que se indique). */
    anonimo: (metodo, ruta, cuerpo, headers = {}) => {
      const body = cuerpo === undefined ? undefined : JSON.stringify(cuerpo);
      return app.request(ruta, {
        method: metodo,
        headers: {
          ...(body === undefined
            ? {}
            : { ...JSON_HEADERS, "Content-Length": Buffer.byteLength(body) }),
          ...headers,
        },
        body,
      });
    },
    fijarHoy(fecha, hora = "15:00:00") {
      reloj.ahora = new Date(`${fecha}T${hora}Z`);
    },
    async cerrar() {
      repos.cerrar();
      await app.close();
    },
  };
}

/** Atajos para preparar datos por la propia API. */
export async function crearCliente(ctx, datos = {}) {
  const res = await ctx.api.post("/api/admin/clientes", {
    nombre: "Ana Pérez",
    documento: "1012345678",
    ...datos,
  });
  if (res.status !== 201)
    throw new Error(`No se pudo crear el cliente: ${res.status} ${res.text}`);
  return res.json().data.cliente;
}

export async function registrarMensualidad(
  ctx,
  clienteId,
  modalidad = "mensual",
  extra = {}
) {
  const res = await ctx.api.post("/api/admin/mensualidades", {
    clienteId,
    modalidad,
    ...extra,
  });
  if (res.status !== 201)
    throw new Error(`No se pudo registrar: ${res.status} ${res.text}`);
  return res.json().data;
}

export async function renovarMensualidad(
  ctx,
  clienteId,
  modalidad = "mensual",
  extra = {}
) {
  const res = await ctx.api.post("/api/admin/mensualidades/renovar", {
    clienteId,
    modalidad,
    ...extra,
  });
  if (res.status !== 201)
    throw new Error(`No se pudo renovar: ${res.status} ${res.text}`);
  return res.json().data;
}
