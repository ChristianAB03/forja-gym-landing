# Sistema de diseño — Forja Gym

Documentación de las decisiones visuales del proyecto: qué se eligió, y por qué.
Los tokens viven en `src/index.css` dentro de `@theme` (Tailwind v4); cambiar un
valor ahí repinta todo el sitio.

---

## Dirección

**Industrial premium.** Un gimnasio puede resolverse de muchas formas —lujo
minimalista, editorial de alta energía, crudo y utilitario—. Aquí se eligió una
sola y se ejecutó sin desviarse: negro cálido, cromo y naranja como acento
quirúrgico.

El principio que ordena todo lo demás: **el naranja nunca es fondo**. Aparece en
lo accionable (botones, indicadores en vivo, cifras que importan) y en nada más.
Un degradado naranja de lado a lado habría sido más llamativo y mucho menos
creíble.

---

## Color

Todos los colores se definen en `oklch`, no en hex ni HSL. La razón es práctica:
en `oklch` el primer valor es luminosidad perceptual real, así que dos tonos con
la misma L se _ven_ igualmente claros aunque cambien de matiz. Eso permite
construir una escala coherente en vez de acumular colores sueltos elegidos a ojo.

### Superficies

| Token             | Valor                   | Uso                          |
| ----------------- | ----------------------- | ---------------------------- |
| `--color-ink-950` | `oklch(0.115 0.004 60)` | Fondo de página              |
| `--color-ink-900` | `oklch(0.145 0.004 60)` | Secciones alternas, tarjetas |
| `--color-ink-850` | `oklch(0.178 0.005 60)` | Superficie elevada           |
| `--color-ink-800` | `oklch(0.212 0.006 60)` | Separadores, rejillas de 1px |
| `--color-ink-700` | `oklch(0.268 0.007 60)` | Bordes                       |
| `--color-ink-600` | `oklch(0.34 0.008 60)`  | Bordes con énfasis           |

El matiz **60** (cálido) en vez de un negro azulado es deliberado: imita la
iluminación de tungsteno de un gimnasio real. Un negro frío habría leído como
interfaz de software, no como un espacio físico.

### Texto

| Token               | Valor                   | Uso                         |
| ------------------- | ----------------------- | --------------------------- |
| `--color-chalk`     | `oklch(0.972 0.003 85)` | Texto principal             |
| `--color-steel-300` | `oklch(0.74 0.006 65)`  | Texto secundario            |
| `--color-steel-400` | `oklch(0.605 0.008 65)` | Texto de apoyo              |
| `--color-steel-500` | `oklch(0.49 0.008 65)`  | Notas al pie, deshabilitado |

`chalk` es un blanco cálido, no `#fff`. El blanco puro sobre negro casi puro
vibra y cansa en textos largos.

### Acento

| Token               | Valor                   |
| ------------------- | ----------------------- |
| `--color-flame-300` | `oklch(0.83 0.13 62)`   |
| `--color-flame-400` | `oklch(0.775 0.165 55)` |
| `--color-flame-500` | `oklch(0.705 0.191 47)` |
| `--color-flame-600` | `oklch(0.632 0.198 42)` |
| `--color-flame-700` | `oklch(0.548 0.176 40)` |

La escala no solo baja luminosidad: también **rota el matiz** de 62 a 40 al
oscurecer. Es como se comporta la luz real —lo caliente tira a rojo al apagarse—
y evita el aspecto plástico de oscurecer multiplicando un mismo valor.

### Enlaces

`a` y `a:hover` están definidos en la base aunque el diseño apenas use enlaces
sueltos. Sin eso, cualquier enlace que se añada después sale azul de navegador.

---

## Tipografía

| Rol     | Fuente                    | Por qué                                                                            |
| ------- | ------------------------- | ---------------------------------------------------------------------------------- |
| Display | **Big Shoulders Display** | Condensada, industrial, de cartel. Aguanta tamaños enormes sin romper la retícula. |
| Texto   | **Archivo**               | Grotesca con carácter, legible a 16px, de la misma familia estilística americana.  |

Se descartaron Inter, Roboto, Arial y Fraunces por sobreexpuestas: son las que
todo el mundo usa y no aportan identidad.

La utilidad `font-display` fija `text-transform: uppercase` y
`line-height: 0.88`. Ese interlineado por debajo de 1 es lo que hace que los
titulares de tres líneas se lean como un bloque compacto en vez de tres frases
sueltas.

Titulares con `text-wrap: balance`, texto corrido con `text-wrap: pretty`.

---

## Espaciado y layout

Toda agrupación de hermanos —botones, chips, tarjetas, navegación— usa
`flex`/`grid` con `gap`. Nunca márgenes por elemento ni flujo en línea. El
espaciado con `gap` sobrevive a que se reordenen, dupliquen o borren elementos;
los márgenes acumulados no.

`shell` es el contenedor estándar: `max-width: 84rem` con relleno lateral que
crece por breakpoint (1.25rem → 2.5rem → 3.5rem).

Mínimos que no se negocian: texto de 14–16px con interlineado 1.55–1.7, y
objetivos táctiles de 44px en móvil.

---

## Movimiento

CSS primero. Las animaciones se concentran en momentos de alto impacto —una
entrada escalonada bien orquestada— en vez de repartirse en microinteracciones
por todas partes.

Duraciones y curvas:

- `--ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1)` para casi todo. Arranca rápido
  y frena largo: se siente ágil sin parecer brusco.
- Entradas de 0.7–0.75s, transiciones de interfaz de 0.2–0.4s.

### Movimiento reducido

`prefers-reduced-motion` **no** apaga todo con un `*` y `!important`. Esa
solución aparentemente segura rompía el sitio: congelaba las animaciones CSS
mientras las de JavaScript seguían corriendo, dejando la cinta parada en medio
de un sitio en movimiento.

El comportamiento real es intencional en dos capas:

1. **CSS** — solo se detienen los bucles decorativos (`animate-marquee`,
   `animate-drift`, `animate-pulse-ring`), que quedan quietos en su posición
   inicial y legibles.
2. **JavaScript** — `<MotionConfig reducedMotion="user">` anula desplazamientos
   y escalados (los que provocan mareo) y **conserva los fundidos de opacidad**,
   que son seguros. El CSS por sí solo no alcanza a Framer Motion.

---

## Fondos y profundidad

Nada de rellenos planos ni degradados agresivos. La atmósfera se construye con:

- **Grano de película** — `feTurbulence` en SVG embebido como data URI, con
  `mix-blend-overlay` al 12–14%. Cero peticiones de red.
- **Gradientes de protección** verticales sobre las imágenes, solo en negro con
  alfa: aseguran contraste del texto sin teñir la foto.
- **Cromo** — `text-chrome` aplica un degradado de seis paradas recortado al
  texto para el efecto metálico del titular.

---

## Anti-patrones

Lo que este proyecto evita deliberadamente:

- Fondos con degradados agresivos o multicolor.
- Emoji en la interfaz (los iconos son de Lucide, con grosor uniforme).
- Tarjetas redondeadas con borde izquierdo de color.
- Fuentes sobreexpuestas.
- Titulares que "sueltan el veredicto" o fabrican tensión ("No es X. Es Y.").
  Un titular presenta el contenido; no es el remate de un chiste.
- Ilustraciones SVG dibujadas a mano. Mejor un placeholder honesto que una
  imitación pobre.
- Datos de relleno: cifras, estadísticas e iconos que no aportan nada.

---

## Contenido

Sin relleno. Cada elemento se gana su sitio. Una sección que se siente vacía es
un problema de layout, no una falta de contenido.

Todo el contenido editable vive en `src/data/site.js`: horarios, planes, clases,
entrenadores, testimonios, productos y preguntas frecuentes. Los componentes no
llevan texto hardcodeado.
