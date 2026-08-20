/** Variantes de movimiento compartidas entre componentes. */

/** Hijo de <Stagger>: entra desplazándose hacia arriba. */
export const staggerItem = {
  hidden: { y: 30, opacity: 0 },
  show: {
    y: 0,
    opacity: 1,
    transition: { duration: 0.7, ease: [0.16, 1, 0.3, 1] },
  },
};
