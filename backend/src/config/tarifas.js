/**
 * Tarifas de Forja Gym: LA ÚNICA fuente de precios y duraciones del sistema.
 *
 * Hay exactamente tres modalidades. No hay pruebas gratuitas, planes de cortesía
 * ni mensualidades de valor cero, y el panel NO permite escribir un precio a
 * mano: el administrador elige una modalidad y el backend pone el valor.
 *
 *   mensual     1 mes     $   70.000
 *   semestral   6 meses   $  350.000
 *   anual      12 meses   $  700.000
 *
 * Dinero: pesos colombianos ENTEROS. La duración son MESES CALENDARIO (no 30,
 * 180 ni 365 días): ver `calcularVencimiento` en utils/dateUtils.js.
 *
 * CÓMO SE CAMBIA UNA TARIFA: se edita el número de aquí y se despliega. Afecta
 * solo a las mensualidades que se registren DESPUÉS: cada mensualidad guarda una
 * fotografía de lo que costó (`valor`, inmutable), así que las anteriores
 * conservan su importe original. No hay nada que migrar.
 *
 * Qué NO se puede hacer desde aquí (a propósito): añadir una cuarta modalidad
 * (el esquema y los validadores la rechazarían) ni poner un valor de 0.
 */
const TARIFAS = Object.freeze({
  mensual: Object.freeze({ nombre: "Mensual", duracionMeses: 1, valor: 70_000 }),
  semestral: Object.freeze({
    nombre: "Semestral",
    duracionMeses: 6,
    valor: 350_000,
  }),
  anual: Object.freeze({ nombre: "Anual", duracionMeses: 12, valor: 700_000 }),
});

/** Los identificadores de las modalidades, en el orden en que se muestran. */
export const MODALIDADES = Object.freeze(Object.keys(TARIFAS));

export function esModalidadValida(valor) {
  return typeof valor === "string" && Object.hasOwn(TARIFAS, valor);
}

/** Duración en meses calendario de una modalidad (número entero). */
export function duracionDeModalidad(modalidad) {
  return obtenerTarifa(modalidad).duracionMeses;
}

/**
 * La tarifa VIGENTE de una modalidad: { modalidad, nombre, duracionMeses, valor }.
 * Lanza TypeError si no existe: quien llama ya validó la entrada.
 */
export function obtenerTarifa(modalidad) {
  if (!esModalidadValida(modalidad)) {
    throw new TypeError(`Modalidad desconocida: ${String(modalidad).slice(0, 30)}`);
  }
  return { modalidad, ...TARIFAS[modalidad] };
}

/** El catálogo completo, para mostrarlo en el panel. */
export function listarTarifas() {
  return MODALIDADES.map(obtenerTarifa);
}
