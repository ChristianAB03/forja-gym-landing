import { cn } from "@/lib/utils";

/**
 * Una lista que en pantallas muy anchas (xl: ya con la barra lateral caben todas las columnas) es una TABLA y en las estrechas son
 * TARJETAS (nunca una tabla que se desborda lateralmente).
 *
 *   columnas   [{ clave, titulo, render(fila), className? }]  — la tabla
 *   tarjeta    (fila) => ReactNode                             — cada tarjeta
 *   titulo     descripción de la tabla para lectores de pantalla (<caption>)
 *   ocupado    true mientras se carga otra página: se atenúa y se marca aria-busy
 */
export function TablaResponsive({
  titulo,
  columnas,
  filas,
  claveDeFila,
  tarjeta,
  ocupado = false,
}) {
  return (
    <div
      aria-busy={ocupado}
      className={cn("transition-opacity duration-200", ocupado && "opacity-60")}
    >
      <div className="hidden overflow-x-auto xl:block">
        <table className="w-full min-w-[48rem] border-collapse text-left text-[0.9rem]">
          <caption className="sr-only">{titulo}</caption>
          <thead>
            <tr className="border-b border-ink-600">
              {columnas.map((columna) => (
                <th
                  key={columna.clave}
                  scope="col"
                  className={cn(
                    "eyebrow whitespace-nowrap px-3 py-3.5 font-semibold text-steel-400",
                    columna.className
                  )}
                >
                  {columna.titulo}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.map((fila) => (
              <tr
                key={claveDeFila(fila)}
                className="border-b border-ink-800 transition-colors hover:bg-ink-900"
              >
                {columnas.map((columna) => (
                  <td
                    key={columna.clave}
                    className={cn(
                      "px-3 py-4 align-top text-chalk",
                      columna.className
                    )}
                  >
                    {columna.render(fila)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="grid gap-3 md:grid-cols-2 xl:hidden" aria-label={titulo}>
        {filas.map((fila) => (
          <li
            key={claveDeFila(fila)}
            className="border border-ink-700 bg-ink-900 p-4"
          >
            {tarjeta(fila)}
          </li>
        ))}
      </ul>
    </div>
  );
}
