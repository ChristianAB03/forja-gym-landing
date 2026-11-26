/**
 * Fuente única de contenido del sitio.
 * El dueño (o el desarrollador) edita aquí — no hay que tocar los componentes.
 */

export const brand = {
  name: "Forja Gym",
  full: "Forja Gym Fitness Center",
  descriptor: "Fitness Center",
  monogram: "FG",
  tagline: "Forja tu cuerpo, forja tu carácter.",
  city: "Barranquilla",
  region: "Atlántico",
  country: "Colombia",
  address: "Calle 84 #45-120, 2° piso",
  instagram: "forjagym.co",
  email: "hola@example.com",
  // Número real del gimnasio (internacional, sin +). Solo se usa si demo=false.
  whatsapp: "",
  coords: { lat: 11.0041, lng: -74.807 },

  /* MODO DEMOSTRACIÓN.
     Este es un proyecto de portafolio: la marca, la dirección, el teléfono y
     las redes son FICTICIOS. Con `demo: true` los enlaces de contacto no
     apuntan a ninguna cuenta ni número reales, para no enviar tráfico a
     terceros por error. Al usar el proyecto con un cliente real: pon
     `demo: false` y rellena los datos verdaderos. */
  demo: true,
};

/* Enlaces de contacto seguros en modo demostración.
   El correo usa example.com, reservado por la IANA justo para esto. */
export const instagramUrl = brand.demo
  ? "https://instagram.com/"
  : `https://instagram.com/${brand.instagram}`;

export const whatsappLink = (mensaje) =>
  brand.demo
    ? "https://wa.me/"
    : `https://wa.me/${brand.whatsapp}?text=${encodeURIComponent(mensaje)}`;

/* ------------------------------------------------------------------ */
/* Horarios — minutos desde medianoche. Fuente de la lógica "abierto ahora". */
/* ------------------------------------------------------------------ */
export const schedule = [
  {
    day: 1,
    label: "Lunes",
    blocks: [
      [300, 690],
      [870, 1260],
    ],
  },
  {
    day: 2,
    label: "Martes",
    blocks: [
      [300, 690],
      [870, 1260],
    ],
  },
  {
    day: 3,
    label: "Miércoles",
    blocks: [
      [300, 690],
      [870, 1260],
    ],
  },
  {
    day: 4,
    label: "Jueves",
    blocks: [
      [300, 690],
      [870, 1260],
    ],
  },
  {
    day: 5,
    label: "Viernes",
    blocks: [
      [300, 690],
      [870, 1260],
    ],
  },
  { day: 6, label: "Sábado", blocks: [[360, 720]] },
  { day: 0, label: "Domingo", blocks: [] },
];

/** Aforo típico por franja — alimenta el indicador de "qué tan lleno está". */
export const occupancyCurve = [
  { from: 300, to: 420, level: 0.35, tag: "Tranquilo" },
  { from: 420, to: 540, level: 0.72, tag: "Concurrido" },
  { from: 540, to: 690, level: 0.44, tag: "Moderado" },
  { from: 870, to: 1020, level: 0.4, tag: "Tranquilo" },
  { from: 1020, to: 1170, level: 0.92, tag: "Hora pico" },
  { from: 1170, to: 1260, level: 0.55, tag: "Moderado" },
];

/* ------------------------------------------------------------------ */
/* Imágenes — placeholders de demostración.                            */
/* SUSTITUIR por fotografía real del gimnasio antes de publicar.       */
/* ------------------------------------------------------------------ */
const U = (id, w = 1600) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=80`;

/** srcset por anchos: el móvil no debe descargar el raster de 2000px.
    Los anchos coinciden con el <link rel="preload"> de index.html; si
    cambias uno, cambia el otro o el navegador descargará la imagen dos veces. */
const SRCSET = (id, widths = [800, 1400, 2000]) =>
  widths.map((w) => `${U(id, w)} ${w}w`).join(", ");

export const media = {
  hero: U("1534438327276-14e5300c3a48", 1400),
  heroSrcSet: SRCSET("1534438327276-14e5300c3a48"),
  ctaBand: U("1517836357463-d25dfeac3438", 2000),
};
