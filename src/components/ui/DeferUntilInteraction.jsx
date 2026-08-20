import { Suspense, useEffect, useState } from "react";

/**
 * Monta a sus hijos tras la primera interacción real del usuario.
 *
 * Se usa para secciones del final cuyas dependencias son pesadas (Swiper):
 * así no entran en la carga inicial. No mide geometría a propósito —
 * medir posiciones mientras el layout aún se asienta da falsos positivos—,
 * y quien llega a estas secciones necesariamente ha hecho scroll antes.
 */
export function DeferUntilInteraction({ children, minHeight = "40rem" }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (show) return;

    const trigger = () => setShow(true);
    const events = ["scroll", "pointerdown", "touchstart", "keydown", "wheel"];
    events.forEach((e) =>
      window.addEventListener(e, trigger, { passive: true, once: true })
    );

    // Red de seguridad por si no hay interacción alguna.
    const fallback = setTimeout(trigger, 5000);

    return () => {
      events.forEach((e) => window.removeEventListener(e, trigger));
      clearTimeout(fallback);
    };
  }, [show]);

  return (
    <div style={show ? undefined : { minHeight }}>
      {show && <Suspense fallback={null}>{children}</Suspense>}
    </div>
  );
}
