import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { useConsulta } from "@/admin/hooks/useConsulta";
import { diferida } from "@/test/fakeApi";

/** Un componente mínimo: muestra lo que devuelve el gancho para la clave elegida. */
function Probar({ cargar, conservar = false }) {
  const [clave, setClave] = useState("A");
  const { datos, error, cargando, recargar } = useConsulta(
    (signal) => cargar(clave, signal),
    [clave],
    { conservar }
  );
  return (
    <div>
      <button onClick={() => setClave("B")}>ir a B</button>
      <button onClick={recargar}>recargar</button>
      <p data-testid="clave">{clave}</p>
      <p data-testid="datos">{datos === null ? "(nada)" : String(datos)}</p>
      <p data-testid="error">{error ? error.message : "(sin error)"}</p>
      <p data-testid="cargando">{cargando ? "sí" : "no"}</p>
    </div>
  );
}
const texto = (id) => screen.getByTestId(id).textContent;

describe("useConsulta", () => {
  it("una respuesta lenta NO pisa a una más reciente (se cancela la consulta anterior)", async () => {
    const lenta = diferida();
    const llamadas = [];
    const usuario = userEvent.setup({ delay: null });
    render(
      <Probar
        cargar={(clave, signal) => {
          llamadas.push({ clave, signal });
          return clave === "A" ? lenta.promesa : Promise.resolve("datos de B");
        }}
      />
    );

    await usuario.click(screen.getByRole("button", { name: "ir a B" }));
    expect(await screen.findByText("datos de B")).toBeTruthy();

    // La consulta de A estaba en vuelo: se canceló al cambiar de clave…
    expect(llamadas[0].signal.aborted).toBe(true);
    // …y aunque ahora llegue su respuesta, no se pinta.
    await act(async () => {
      lenta.resolver("datos de A (tarde)");
    });
    expect(texto("datos")).toBe("datos de B");
    expect(texto("clave")).toBe("B");
  });

  it("mientras llegan los datos de otra clave: sin `conservar` no se enseñan los de la anterior", async () => {
    const espera = diferida();
    const usuario = userEvent.setup({ delay: null });
    render(
      <Probar
        cargar={(clave) =>
          clave === "A" ? Promise.resolve("datos de A") : espera.promesa
        }
      />
    );
    await screen.findByText("datos de A");

    await usuario.click(screen.getByRole("button", { name: "ir a B" }));
    expect(texto("datos")).toBe("(nada)");
    expect(texto("cargando")).toBe("sí");

    await act(async () => {
      espera.resolver("datos de B");
    });
    expect(texto("datos")).toBe("datos de B");
    expect(texto("cargando")).toBe("no");
  });

  it("con `conservar` se siguen viendo los datos anteriores mientras llegan los nuevos", async () => {
    const espera = diferida();
    const usuario = userEvent.setup({ delay: null });
    render(
      <Probar
        conservar
        cargar={(clave) =>
          clave === "A" ? Promise.resolve("datos de A") : espera.promesa
        }
      />
    );
    await screen.findByText("datos de A");

    await usuario.click(screen.getByRole("button", { name: "ir a B" }));
    expect(texto("datos")).toBe("datos de A");
    expect(texto("cargando")).toBe("sí");

    await act(async () => {
      espera.resolver("datos de B");
    });
    expect(texto("datos")).toBe("datos de B");
  });

  it("un error solo se informa para la clave actual, y recargar vuelve a intentarlo", async () => {
    let intento = 0;
    const usuario = userEvent.setup({ delay: null });
    render(
      <Probar
        cargar={() =>
          ++intento === 1
            ? Promise.reject(new Error("se cayó"))
            : Promise.resolve("ya sí")
        }
      />
    );
    expect(await screen.findByText("se cayó")).toBeTruthy();
    expect(texto("datos")).toBe("(nada)");

    await usuario.click(screen.getByRole("button", { name: "recargar" }));
    expect(await screen.findByText("ya sí")).toBeTruthy();
    expect(texto("error")).toBe("(sin error)");
    expect(intento).toBe(2);
  });

  it("un cargador que lanza (de forma síncrona) también acaba como error, sin romper la pantalla", async () => {
    render(
      <Probar
        cargar={() => {
          throw new Error("falló al empezar");
        }}
      />
    );
    expect(await screen.findByText("falló al empezar")).toBeTruthy();
  });

  it("al desmontar cancela la consulta en vuelo (no hay nada que actualizar después)", async () => {
    const llamadas = [];
    const espera = diferida();
    const { unmount } = render(
      <Probar
        cargar={(clave, signal) => {
          llamadas.push(signal);
          return espera.promesa;
        }}
      />
    );
    await act(async () => {});
    expect(llamadas[0].aborted).toBe(false);
    unmount();
    expect(llamadas[0].aborted).toBe(true);
  });
});
