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

/** Franjas ofrecidas al reservar visita o sesión. Contenido editable. */
export const bookingSlots = [
  "5:30 AM",
  "6:30 AM",
  "8:00 AM",
  "9:30 AM",
  "3:00 PM",
  "5:00 PM",
  "6:30 PM",
  "8:00 PM",
];

/* ------------------------------------------------------------------ */
/* Métricas                                                            */
/* ------------------------------------------------------------------ */
export const stats = [
  {
    value: 100,
    prefix: "+",
    label: "Clientes activos",
    note: "Comunidad que entrena cada semana",
  },
  {
    value: 5,
    prefix: "+",
    label: "Años de trayectoria",
    note: "Formando disciplina en la ciudad",
  },
  {
    value: 500,
    prefix: "+",
    label: "Transformaciones",
    note: "Procesos acompañados de principio a fin",
  },
  {
    value: 20,
    prefix: "+",
    label: "Equipos",
    note: "Musculación, cardio y funcional",
  },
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
  heroAlt: U("1571902943202-507ec2618e8f", 2000),
  ctaBand: U("1517836357463-d25dfeac3438", 2000),
  plansBg: U("1605296867304-46d5465a13f1", 1800),
  before: U("1517838277536-f5f99be501cd", 1200),
  after: U("1583454110551-21f2fa2afe61", 1200),
};

export const facilities = [
  {
    id: 1,
    zone: "Musculación",
    title: "Zona de máquinas",
    src: U("1571902943202-507ec2618e8f"),
    span: "lg:col-span-2 lg:row-span-2",
  },
  {
    id: 2,
    zone: "Peso libre",
    title: "Rack y barras olímpicas",
    src: U("1534438327276-14e5300c3a48"),
    span: "",
  },
  {
    id: 3,
    zone: "Cardio",
    title: "Trotadoras y elípticas",
    src: U("1540497077202-7c8a3999166f"),
    span: "",
  },
  {
    id: 4,
    zone: "Funcional",
    title: "Turf de entrenamiento",
    src: U("1599058917212-d750089bc07e"),
    span: "lg:col-span-2",
  },
  {
    id: 5,
    zone: "Peso libre",
    title: "Mancuernas hasta 50 kg",
    src: U("1594381898411-846e7d193883"),
    span: "",
  },
  {
    id: 6,
    zone: "Funcional",
    title: "Kettlebells y cajones",
    src: U("1550345332-09e3ac987658"),
    span: "",
  },
  {
    id: 7,
    zone: "Musculación",
    title: "Prensa y sentadilla",
    src: U("1526506118085-60ce8714f8c5"),
    span: "",
  },
  {
    id: 8,
    zone: "Cardio",
    title: "Zona de acondicionamiento",
    src: U("1558611848-73f7eb4001a1"),
    span: "",
  },
];

export const facilityZones = [
  "Todas",
  "Musculación",
  "Peso libre",
  "Cardio",
  "Funcional",
];

/* ------------------------------------------------------------------ */
/* Planes — sin precios, por indicación del cliente.                   */
/* ------------------------------------------------------------------ */
export const plans = [
  {
    id: "basico",
    name: "Básico",
    kicker: "Entrena a tu ritmo",
    description:
      "Acceso completo a las tres zonas del gimnasio en el horario que prefieras.",
    features: [
      "Acceso a musculación, cardio y funcional",
      "Rutina inicial de arranque",
      "Valoración de composición corporal",
      "Acceso al portal de clientes",
    ],
    featured: false,
  },
  {
    id: "premium",
    name: "Premium",
    kicker: "El más elegido",
    description:
      "Todo lo del plan Básico más acompañamiento y ajuste periódico de tu rutina.",
    features: [
      "Todo lo incluido en Básico",
      "Rutina personalizada y actualizada cada mes",
      "Seguimiento de progreso con el entrenador",
      "Clases grupales dirigidas",
      "Plan de alimentación orientativo",
      "Congelamiento de membresía hasta 15 días",
    ],
    featured: true,
  },
  {
    id: "personalizado",
    name: "Personalizado",
    kicker: "Uno a uno",
    description:
      "Entrenamiento individual con objetivos, cargas y progresión diseñados solo para ti.",
    features: [
      "Todo lo incluido en Premium",
      "Sesiones uno a uno con entrenador asignado",
      "Planificación por bloques y periodización",
      "Control de cargas sesión por sesión",
      "Soporte directo por WhatsApp",
    ],
    featured: false,
  },
];

/* ------------------------------------------------------------------ */
/* Entrenadores — CONTENIDO DE MUESTRA. Reemplazar por el equipo real. */
/* ------------------------------------------------------------------ */
export const coaches = [
  {
    id: 1,
    name: "Andrés Mejía",
    role: "Hipertrofia y fuerza",
    focus: ["Fuerza", "Hipertrofia"],
    src: U("1567013127542-490d757e51fc", 900),
  },
  {
    id: 2,
    name: "Valentina Ortiz",
    role: "Funcional y acondicionamiento",
    focus: ["Funcional", "HIIT"],
    src: U("1581009146145-b5ef050c2e1e", 900),
  },
  {
    id: 3,
    name: "Camilo Restrepo",
    role: "Pérdida de grasa",
    focus: ["Cardio", "Nutrición"],
    src: U("1584735935682-2f2b69dff9d2", 900),
  },
  {
    id: 4,
    name: "Daniela Cabrera",
    role: "Movilidad y rehabilitación",
    focus: ["Movilidad", "Postura"],
    src: U("1571019613454-1cb2f99b2d8b", 900),
  },
];

/* ------------------------------------------------------------------ */
/* Clases                                                              */
/* ------------------------------------------------------------------ */
export const classes = [
  {
    id: "funcional-am",
    name: "Funcional",
    time: "6:00 AM",
    duration: 50,
    days: [1, 3, 5],
    coach: "Andrés Mejía",
    intensity: 3,
    spots: 18,
  },
  {
    id: "gap",
    name: "GAP",
    time: "7:00 AM",
    duration: 45,
    days: [2, 4],
    coach: "Valentina Ortiz",
    intensity: 2,
    spots: 20,
  },
  {
    id: "hiit",
    name: "HIIT",
    time: "5:30 PM",
    duration: 40,
    days: [1, 2, 3, 4],
    coach: "Valentina Ortiz",
    intensity: 3,
    spots: 16,
  },
  {
    id: "fuerza",
    name: "Fuerza guiada",
    time: "6:30 PM",
    duration: 60,
    days: [1, 3, 5],
    coach: "Andrés Mejía",
    intensity: 3,
    spots: 12,
  },
  {
    id: "movilidad",
    name: "Movilidad",
    time: "7:30 PM",
    duration: 40,
    days: [2, 4],
    coach: "Daniela Cabrera",
    intensity: 1,
    spots: 20,
  },
  {
    id: "sabado",
    name: "Full body",
    time: "8:00 AM",
    duration: 60,
    days: [6],
    coach: "Camilo Restrepo",
    intensity: 2,
    spots: 22,
  },
];

/* ------------------------------------------------------------------ */
/* Testimonios — CONTENIDO DE MUESTRA.                                 */
/* ------------------------------------------------------------------ */
export const testimonials = [
  {
    id: 1,
    quote:
      "Llevaba años empezando y dejando el gimnasio. Aquí me armaron una rutina realista y por primera vez llevo ocho meses seguidos entrenando.",
    name: "Juliana Márquez",
    detail: "Plan Premium · 8 meses",
    result: "−12 kg",
  },
  {
    id: 2,
    quote:
      "El acompañamiento es lo que marca la diferencia. Me corrigieron la técnica desde el primer día y eso me evitó lesionarme la espalda.",
    name: "Ricardo Peñaranda",
    detail: "Plan Personalizado · 1 año",
    result: "+7 kg músculo",
  },
  {
    id: 3,
    quote:
      "Abren desde las cinco de la mañana, así que alcanzo a entrenar antes del trabajo. Ese horario fue la razón por la que me quedé.",
    name: "Marcela Villalba",
    detail: "Plan Básico · 6 meses",
    result: "Constancia 5×/semana",
  },
  {
    id: 4,
    quote:
      "Me gusta que no sea un gimnasio intimidante. Hay gente de todas las edades y siempre hay alguien pendiente si necesitas ayuda.",
    name: "Andrés Fajardo",
    detail: "Plan Premium · 4 meses",
    result: "−8 % grasa",
  },
];

/* ------------------------------------------------------------------ */
/* Tienda — muestra                                                    */
/* ------------------------------------------------------------------ */
export const products = [
  {
    id: 1,
    name: "Proteína whey 2 lb",
    category: "Proteína",
    price: 189000,
    src: U("1596357395217-80de13130e92", 700),
  },
  {
    id: 2,
    name: "Creatina monohidrato 300 g",
    category: "Rendimiento",
    price: 95000,
    src: U("1532384748853-8f54a8f476e2", 700),
  },
  {
    id: 3,
    name: "Pre-entreno 30 servicios",
    category: "Rendimiento",
    price: 130000,
    src: U("1534367507873-d2d7e24c797f", 700),
  },
  {
    id: 4,
    name: "Shaker Forja Gym",
    category: "Accesorios",
    price: 35000,
    src: U("1517838277536-f5f99be501cd", 700),
  },
];

/* ------------------------------------------------------------------ */
/* Preguntas frecuentes                                                */
/* ------------------------------------------------------------------ */
export const faqs = [
  {
    q: "¿Necesito experiencia previa para empezar?",
    a: "No. La primera sesión incluye una valoración y un recorrido por el gimnasio, y sales con una rutina adaptada a tu punto de partida.",
  },
  {
    q: "¿Puedo probar antes de inscribirme?",
    a: "Sí. Puedes agendar una visita guiada gratuita o una clase de prueba sin costo desde esta misma página.",
  },
  {
    q: "¿Qué debo llevar el primer día?",
    a: "Ropa deportiva, calzado adecuado, toalla e hidratación. Documento de identidad para el registro.",
  },
  {
    q: "¿Puedo congelar mi membresía si viajo?",
    a: "El plan Premium permite congelar hasta 15 días al año. En los demás planes se evalúa caso por caso.",
  },
  {
    q: "¿Manejan pagos en línea?",
    a: "Sí. Nequi, Daviplata, PSE y tarjeta. El pago queda registrado automáticamente en tu portal de cliente.",
  },
];
