import { motion } from "framer-motion";

const variants = {
  up: { y: 34, opacity: 0 },
  down: { y: -28, opacity: 0 },
  left: { x: 42, opacity: 0 },
  right: { x: -42, opacity: 0 },
  fade: { opacity: 0 },
  scale: { scale: 0.94, opacity: 0 },
};

/** Revelado al entrar en viewport. Una sola vez, sin rebotes molestos. */
export function Reveal({
  children,
  from = "up",
  delay = 0,
  duration = 0.75,
  className,
  amount = 0.25,
  as = "div",
}) {
  const MotionTag = motion[as] ?? motion.div;

  return (
    <MotionTag
      className={className}
      initial={variants[from]}
      whileInView={{ x: 0, y: 0, scale: 1, opacity: 1 }}
      viewport={{ once: true, amount }}
      transition={{ duration, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </MotionTag>
  );
}

/** Revela hijos en cascada. El hijo directo debe aceptar `variants`. */
export function Stagger({
  children,
  className,
  step = 0.09,
  delay = 0,
  amount = 0.2,
}) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, amount }}
      variants={{
        hidden: {},
        show: { transition: { staggerChildren: step, delayChildren: delay } },
      }}
    >
      {children}
    </motion.div>
  );
}
