# Forja Gym — landing para gimnasio

Landing page de una sola vista para un gimnasio, con once pantallas funcionales
navegables (reservas, pagos, portal de cliente, calculadoras). Construida como
pieza de portafolio.

**[Ver la demo en vivo](#)** · _(pendiente de desplegar)_

> **Proyecto de demostración.** Forja Gym Fitness Center es un negocio
> **ficticio**. Los nombres, testimonios, dirección y datos de contacto son
> inventados; los pagos y reservas son maquetas que no procesan nada. Ver
> [SECURITY.md](SECURITY.md).

---

## El problema

Un gimnasio de barrio compite con cadenas que tienen presupuesto de marketing.
Su web suele ser un folleto: horarios, teléfono y poco más. El visitante que
duda —¿estará lleno a esa hora?, ¿me sabrán guiar si nunca he entrenado?— no
encuentra respuesta y no vuelve.

Este proyecto ataca ese hueco: además de presentar el gimnasio, resuelve en la
propia página las dudas que frenan una inscripción, y convierte al curioso en un
contacto.

## Capturas

![Vista principal de la landing](docs/screenshots/hero.png)

| Diagnóstico corporal                                      | Portal del cliente                                             |
| --------------------------------------------------------- | ------------------------------------------------------------- |
| ![Diagnóstico corporal](docs/screenshots/diagnostico.png) | ![Portal del cliente](docs/screenshots/portal-cliente.png)    |

## Stack

React 18 · Vite 6 · Tailwind CSS 4 · Framer Motion 11 · Swiper 11 · Lucide

Sin router ni backend: una sola vista, todo el contenido centralizado en
`src/data/site.js`.

```bash
npm install
npm run dev          # servidor de desarrollo
npm run build        # build de producción
npm run preview      # servir el build
npm run lint         # ESLint (0 warnings)
npm run format       # Prettier
```

Node 20 (ver `.nvmrc`).

---

## Decisiones técnicas

### Color en `oklch`, no en hex

Toda la paleta se define en `oklch`. El primer valor es luminosidad perceptual
real, así que dos tonos con la misma L se _ven_ igual de claros aunque cambie el
matiz. Eso permite construir una escala coherente en vez de acumular colores
elegidos a ojo.

Detalle que se nota: la escala de naranja **rota el matiz** de 62 a 40 al
oscurecer, porque la luz real tira a rojo al apagarse. Oscurecer multiplicando
un mismo valor da un resultado plástico.

El fondo usa matiz 60 (cálido) en vez de un negro azulado, para imitar la
iluminación de tungsteno de un gimnasio. Un negro frío lee como interfaz de
software, no como un espacio físico.

Todo está documentado en [`docs/design-system.md`](docs/design-system.md).

### Tokens en `@theme` (Tailwind v4)

Sin `tailwind.config.js`: la configuración vive en CSS dentro de `@theme`, en
`src/index.css`. Cambiar un token repinta el sitio entero.

### Carga inicial ≈ 128 KB gzip

- Las once pantallas funcionales (11 KB) se cargan en un chunk aparte y solo
  tras la primera interacción, con precarga en `requestIdleCallback` para que el
  primer clic abra al instante.
- Swiper (30 KB) no entra en el arranque: la sección de testimonios se monta al
  primer scroll.
- `manualChunks` separa React, Framer Motion y Swiper para que se cacheen entre
  despliegues.

### Horario en vivo con la zona horaria correcta

`useSchedule` calcula si el gimnasio está abierto **en hora de Colombia**
(`America/Bogota`) mediante `Intl.DateTimeFormat`, no con la del visitante. Un
usuario en España ve el estado real del local, no uno desplazado seis horas.

De ahí salen la píldora "abierto ahora · cierra a las 9:00 PM" y el indicador de
aforo, que responde a la pregunta que más frena a quien no se ha inscrito.

### `prefers-reduced-motion` de verdad

El atajo habitual —`*` con `animation-duration: 0.01ms !important`— **rompía el
sitio**: congelaba las animaciones CSS mientras las de Framer Motion, que son
JavaScript, seguían corriendo. Resultado: la cinta parada en medio de una página
en movimiento.

La solución correcta trabaja en dos capas: el CSS detiene solo los bucles
decorativos, y `<MotionConfig reducedMotion="user">` anula desplazamientos y
escalados pero conserva los fundidos de opacidad, que son seguros.

### Rendimiento del scroll

El parallax del hero anima solo `translateY`. La versión inicial también animaba
`scale` sobre un raster a pantalla completa, lo que obliga a re-rasterizar la
imagen en cada frame. El desplazamiento se compone en GPU y da la misma
sensación de profundidad.

Las imágenes entran con un fundido de opacidad. Antes animaban `filter: blur`,
de lo más caro que se le puede pedir a un navegador con 23 imágenes en la página.

### Accesibilidad

- Contraste verificado: todos los tokens de texto alcanzan AA sobre el fondo
  (`steel-500` se subió de L 0.49 a 0.57 para pasar de 3.25:1 a 4.56:1).
- Modales con `aria-modal`, foco atrapado, cierre con `Escape`, restauración del
  foco al elemento que los abrió y bloqueo del scroll de fondo.
- Skip-link al contenido principal.
- Objetivos táctiles de 44px y texto de 14–16px con interlineado 1.55–1.7.

---

## Estructura

```
src/
  data/site.js              Todo el contenido editable
  lib/       utils, contexto de modales, variantes de motion
  hooks/     useSchedule (abierto ahora), useAvailableDays
  components/
    ui/        Primitivas del sistema de diseño
    layout/    Navbar, Footer, banner de demo, dock flotante
    sections/  Las 15 secciones de la página
    features/  Las 11 pantallas funcionales (chunk diferido)
docs/design-system.md       Tokens, tipografía, motion, anti-patrones
```

---

## Pantallas funcionales

Reserva de visita · Clase de prueba · Inscripción · Pagos (Nequi, Daviplata, PSE,
tarjeta) · Portal del cliente · Reserva de entrenador · Tienda · Congelar
membresía · Referidos · Diagnóstico corporal · Rutina en 60 segundos

Dos merecen mención porque no son formularios:

**Diagnóstico corporal.** Fórmulas puras, sin IA ni llamadas de red: IMC,
metabolismo basal por Mifflin-St Jeor, gasto diario según factor de actividad,
objetivo calórico y proteína. Termina recomendando un plan concreto, que es lo
que convierte una calculadora en un captador de clientes.

**Rutina en 60 segundos.** Cuatro preguntas y sale una rutina semanal. Es un
selector de plantillas —tabla de repartos por días, banco de ejercicios por
patrón y estilo, prescripción de series y reps por objetivo—, no un generador
inteligente, y el código lo dice explícitamente.

---

## Contenido y créditos

- **Marca, equipo y testimonios: ficticios.** Los nombres de entrenadores y las
  reseñas están inventados para la demostración.
- **Fotografías: [Unsplash](https://unsplash.com/license)**, servidas por enlace
  directo con `auto=format` (el CDN entrega AVIF o WebP según el navegador). No
  se redistribuyen en el repositorio.
- **Tipografías:** [Archivo](https://fonts.google.com/specimen/Archivo) y
  [Big Shoulders Display](https://fonts.google.com/specimen/Big+Shoulders+Display),
  bajo SIL Open Font License.
- **Iconos:** [Lucide](https://lucide.dev) (ISC).
- **Dos componentes** provienen de [21st.dev](https://21st.dev), adaptados a
  JavaScript y a la paleta del proyecto (indicado en el encabezado de cada
  archivo): `ui/ImageComparison.jsx` (de @ibelick / motion-primitives) y
  `ui/SpotlightCard.jsx` (de @berkcangumusisik).

## Licencia

Código bajo [MIT](LICENSE). El contenido visual tiene sus propias licencias, ver
arriba y el aviso al final de `LICENSE`.
