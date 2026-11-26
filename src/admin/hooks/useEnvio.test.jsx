import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useEnvio } from "@/admin/hooks/useEnvio";
import { diferida } from "@/test/fakeApi";

/**
 * Los tests de página comprueban que un doble clic envía una sola solicitud,
 * pero ahí también frena el botón ya deshabilitado. Aquí se prueba el cerrojo
 * en sí: dos llamadas en el MISMO instante (antes de que React repinte nada),
 * que es justo el caso que el botón no puede cubrir.
 */
describe("useEnvio", () => {
  it("dos llamadas simultáneas ejecutan la acción UNA sola vez", async () => {
    const espera = diferida();
    const accion = vi.fn(() => espera.promesa);
    const { result } = renderHook(() => useEnvio());

    let primera;
    let segunda;
    await act(async () => {
      // Sin esperar entre una y otra: ningún repintado ha podido ocurrir.
      primera = result.current.ejecutar(accion);
      segunda = result.current.ejecutar(accion);
    });

    expect(accion).toHaveBeenCalledTimes(1);
    expect(result.current.enviando).toBe(true);

    await act(async () => {
      espera.resolver("hecho");
    });
    expect(await primera).toBe("hecho");
    // La llamada repetida se ignora (no devuelve nada ni lanza la acción).
    expect(await segunda).toBeUndefined();
    expect(result.current.enviando).toBe(false);
  });

  it("al terminar se libera el cerrojo: un envío posterior sí se ejecuta", async () => {
    const accion = vi.fn(() => Promise.resolve("ok"));
    const { result } = renderHook(() => useEnvio());

    await act(async () => {
      await result.current.ejecutar(accion);
    });
    await act(async () => {
      await result.current.ejecutar(accion);
    });

    expect(accion).toHaveBeenCalledTimes(2);
    expect(result.current.enviando).toBe(false);
  });

  it("si la acción falla: el error llega a quien llamó y el cerrojo se libera", async () => {
    const { result } = renderHook(() => useEnvio());
    const fallida = vi.fn(() => Promise.reject(new Error("la API dijo que no")));

    let error;
    await act(async () => {
      try {
        await result.current.ejecutar(fallida);
      } catch (e) {
        error = e;
      }
    });
    expect(error?.message).toBe("la API dijo que no");
    expect(result.current.enviando).toBe(false);

    // Tras el fallo se puede volver a intentar (el cerrojo no quedó atascado).
    const buena = vi.fn(() => Promise.resolve("ok"));
    await act(async () => {
      await result.current.ejecutar(buena);
    });
    expect(buena).toHaveBeenCalledTimes(1);
  });

  it("una acción que lanza de forma síncrona tampoco deja el cerrojo puesto", async () => {
    const { result } = renderHook(() => useEnvio());
    const rota = vi.fn(() => {
      throw new Error("fallo síncrono");
    });

    await act(async () => {
      await result.current.ejecutar(rota).catch(() => {});
    });
    expect(result.current.enviando).toBe(false);

    const buena = vi.fn(() => Promise.resolve("ok"));
    await act(async () => {
      await result.current.ejecutar(buena);
    });
    expect(buena).toHaveBeenCalledTimes(1);
  });
});
