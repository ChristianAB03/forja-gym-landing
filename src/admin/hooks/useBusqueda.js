import { useCallback, useEffect, useRef, useState } from "react";

const RETARDO_POR_DEFECTO_MS = 350;

/**
 * Caja de búsqueda con retardo: el texto cambia en cada tecla, pero la consulta
 * solo se lanza cuando se deja de teclear (o al pulsar Enter), para no bombardear
 * a la API.
 *
 *   const { texto, cambiar, aplicarYa } = useBusqueda({
 *     aplicado: q,                      // el valor que ya está aplicado (p. ej. en la URL)
 *     alAplicar: (nuevo) => ...,        // se llama con el texto sin espacios sobrantes
 *   });
 *
 * `alAplicar` solo se llama si el texto es DISTINTO del aplicado. Los cambios de
 * estado ocurren dentro del temporizador, nunca de forma síncrona en el efecto.
 */
export function useBusqueda({
  aplicado,
  alAplicar,
  retardoMs = RETARDO_POR_DEFECTO_MS,
}) {
  const [texto, setTexto] = useState(aplicado);

  const alAplicarRef = useRef(alAplicar);
  useEffect(() => {
    alAplicarRef.current = alAplicar;
  });

  useEffect(() => {
    if (texto.trim() === aplicado) return undefined;
    const id = setTimeout(() => alAplicarRef.current(texto.trim()), retardoMs);
    return () => clearTimeout(id);
  }, [texto, aplicado, retardoMs]);

  const aplicarYa = useCallback(() => {
    const limpio = texto.trim();
    if (limpio !== aplicado) alAplicarRef.current(limpio);
  }, [texto, aplicado]);

  return { texto, cambiar: setTexto, aplicarYa };
}
