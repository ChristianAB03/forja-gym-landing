import { Component } from "react";

/**
 * Frontera de errores de la raíz.
 *
 * Sin ella, cualquier excepción en el render deja la página en blanco sin
 * explicación. Con ella, el visitante ve un mensaje con la identidad del sitio
 * y una salida.
 *
 * Debe ser una clase: los componentes de función no pueden capturar errores
 * de render (no existe equivalente en hooks a componentDidCatch).
 */
export class ErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    // En producción, aquí iría el envío al servicio de monitorización.
    console.error("Error no controlado en el render:", error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <main className="flex min-h-[100svh] flex-col items-center justify-center gap-6 bg-ink-950 px-6 text-center">
        <span className="grid h-14 w-14 place-items-center border border-ink-600">
          <span className="font-display text-[1.5rem] text-chrome">FG</span>
        </span>

        <h1 className="font-display text-[clamp(2.2rem,6vw,3.5rem)] text-chalk">
          Algo se rompió
        </h1>

        <p className="max-w-[46ch] leading-relaxed text-steel-300">
          La página encontró un error inesperado. Recargar suele bastar; si vuelve a
          ocurrir, el problema está de nuestro lado.
        </p>

        <button
          onClick={() => window.location.reload()}
          className="h-[3.25rem] bg-flame-500 px-7 text-[0.8rem] font-700 uppercase tracking-[0.16em] leading-none text-ink-950 transition-colors hover:bg-flame-400"
        >
          Recargar la página
        </button>
      </main>
    );
  }
}
