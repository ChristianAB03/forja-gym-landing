import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Imagen con estado de carga y respaldo de marca.
 *
 * La entrada anima SOLO la opacidad. Antes se animaba también
 * `filter: blur(16px) → 0`, que obliga al navegador a re-rasterizar la
 * imagen completa en cada frame: con 23 imágenes en la página era la causa
 * principal de los tirones al hacer scroll.
 */
export function Media({
  src,
  srcSet,
  sizes,
  alt,
  className,
  imgClassName,
  priority = false,
  width,
  height,
  children,
}) {
  const [status, setStatus] = useState("loading");

  return (
    <div className={cn("relative overflow-hidden bg-ink-850", className)}>
      {status !== "error" && (
        <img
          /* srcSet y sizes ANTES que src: React aplica los atributos en el
             orden del JSX y, si src va primero, el navegador arranca esa
             descarga y luego reelige del srcset — bajando la imagen dos veces. */
          srcSet={srcSet}
          sizes={sizes}
          src={src}
          alt={alt}
          width={width}
          height={height}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          decoding="async"
          onLoad={() => setStatus("ready")}
          onError={() => setStatus("error")}
          className={cn(
            "h-full w-full object-cover transition-opacity duration-500 ease-out",
            status === "ready" ? "opacity-100" : "opacity-0",
            imgClassName
          )}
        />
      )}

      {status === "loading" && (
        <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-ink-850 to-ink-800" />
      )}

      {status === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-ink-850 p-6 text-center">
          <div className="grid h-11 w-11 place-items-center border border-ink-600">
            <span className="font-display text-lg text-steel-400">CG</span>
          </div>
          <p className="eyebrow max-w-[22ch] text-steel-500">{alt}</p>
        </div>
      )}

      {children}
    </div>
  );
}
