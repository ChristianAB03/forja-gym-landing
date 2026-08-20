import { useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Tarjeta con foco que sigue al cursor.
 * Base: "Spotlight Card" de @berkcangumusisik (21st.dev), adaptada a JS y a
 * la paleta del proyecto (halo naranja en lugar de blanco/violeta).
 */
export function SpotlightCard({
  children,
  className,
  spotlightColor = "color-mix(in oklch, var(--color-flame-500) 22%, transparent)",
  radius = 520,
  ...props
}) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [opacity, setOpacity] = useState(0);

  const onMouseMove = (e) => {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    setPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  return (
    <div
      ref={ref}
      onMouseMove={onMouseMove}
      onMouseEnter={() => setOpacity(1)}
      onMouseLeave={() => setOpacity(0)}
      className={cn(
        "relative isolate overflow-hidden border border-ink-700 bg-ink-900",
        "transition-colors duration-500 hover:border-ink-600",
        className
      )}
      {...props}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-px z-0 transition-opacity duration-500"
        style={{
          opacity,
          background: `radial-gradient(${radius}px circle at ${pos.x}px ${pos.y}px, ${spotlightColor}, transparent 42%)`,
        }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}
