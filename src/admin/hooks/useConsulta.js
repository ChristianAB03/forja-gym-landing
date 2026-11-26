import { useCallback, useEffect, useRef, useState } from "react";

const VACIO = { clave: null, datos: null, error: null };

/**
 * Carga datos de la API y los mantiene sincronizados con unas «claves» (los
 * filtros, la página, el id…). Cuando cambian, lanza una consulta nueva y
 * CANCELA la anterior: una respuesta lenta nunca pisa a una más reciente.
 *
 *   const { datos, error, cargando, recargar } = useConsulta(
 *     (signal) => api.get("/api/admin/clientes", { signal }).then((r) => r.data),
 *     [pagina, filtro]
 *   );
 *
 * `cargando` es verdadero desde que cambian las claves hasta que llega la
 * respuesta de ESAS claves. Mientras tanto:
 *   - con `conservar: true` se siguen devolviendo los datos anteriores (útil en
 *     las listas: al cambiar de página no se vacía la pantalla);
 *   - con `conservar: false` (por defecto) `datos` es null: no se enseñan los
 *     datos de OTRO recurso (p. ej. el cliente A bajo la dirección del B).
 * Un error solo se informa si corresponde a las claves actuales.
 *
 * No hay ningún `setState` síncrono dentro del efecto: el estado cambia solo
 * cuando la respuesta llega.
 */
export function useConsulta(cargar, claves, { conservar = false } = {}) {
  const [intento, setIntento] = useState(0);
  const [resultado, setResultado] = useState(VACIO);

  const cargarRef = useRef(cargar);
  useEffect(() => {
    cargarRef.current = cargar;
  });

  const clave = JSON.stringify([claves, intento]);

  useEffect(() => {
    const control = new AbortController();
    Promise.resolve()
      .then(() => cargarRef.current(control.signal))
      .then(
        (datos) => {
          if (!control.signal.aborted) setResultado({ clave, datos, error: null });
        },
        (error) => {
          if (!control.signal.aborted) setResultado({ clave, datos: null, error });
        }
      );
    return () => control.abort();
  }, [clave]);

  const recargar = useCallback(() => setIntento((n) => n + 1), []);

  const vigente = resultado.clave === clave;
  return {
    datos: vigente || conservar ? resultado.datos : null,
    error: vigente ? resultado.error : null,
    cargando: !vigente,
    recargar,
  };
}
