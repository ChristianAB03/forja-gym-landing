import { useCallback, useRef, useState } from "react";

/**
 * Envía algo a la API UNA sola vez a la vez. Un doble clic (o Enter dos veces)
 * mientras la petición sigue en curso se ignora: no crea dos clientes ni dos
 * mensualidades. `enviando` sirve para deshabilitar el botón y mostrar el
 * estado; la protección real es el cerrojo interno, que no depende de que React
 * haya repintado ya el botón.
 *
 *   const { enviando, ejecutar } = useEnvio();
 *   await ejecutar(() => api.post("/api/admin/clientes", datos));
 */
export function useEnvio() {
  const [enviando, setEnviando] = useState(false);
  const enCurso = useRef(false);

  const ejecutar = useCallback(async (accion) => {
    if (enCurso.current) return undefined;
    enCurso.current = true;
    setEnviando(true);
    try {
      return await accion();
    } finally {
      enCurso.current = false;
      setEnviando(false);
    }
  }, []);

  return { enviando, ejecutar };
}
