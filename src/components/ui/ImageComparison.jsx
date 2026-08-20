import { createContext, useContext, useState } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { cn } from "@/lib/utils";

/**
 * Comparador antes/después.
 * Base: "Image Comparison" de @ibelick / motion-primitives (21st.dev),
 * adaptada a JS y con el tirador rediseñado según la marca.
 */
const Ctx = createContext(undefined);

const DEFAULT_SPRING = { bounce: 0, duration: 0 };

export function ImageComparison({
  children,
  className,
  enableHover,
  springOptions,
}) {
  const [isDragging, setIsDragging] = useState(false);
  const motionValue = useMotionValue(50);
  const motionSliderPosition = useSpring(
    motionValue,
    springOptions ?? DEFAULT_SPRING
  );

  const handleDrag = (event) => {
    if (!isDragging && !enableHover) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const clientX = "touches" in event ? event.touches[0].clientX : event.clientX;
    const percentage = Math.min(
      Math.max(((clientX - rect.left) / rect.width) * 100, 0),
      100
    );
    motionValue.set(percentage);
  };

  return (
    <Ctx.Provider value={{ motionSliderPosition }}>
      <div
        className={cn(
          "relative select-none overflow-hidden",
          enableHover ? "cursor-ew-resize" : "cursor-grab active:cursor-grabbing",
          className
        )}
        onMouseMove={handleDrag}
        onMouseDown={() => !enableHover && setIsDragging(true)}
        onMouseUp={() => !enableHover && setIsDragging(false)}
        onMouseLeave={() => !enableHover && setIsDragging(false)}
        onTouchMove={handleDrag}
        onTouchStart={() => !enableHover && setIsDragging(true)}
        onTouchEnd={() => !enableHover && setIsDragging(false)}
      >
        {children}
      </div>
    </Ctx.Provider>
  );
}

export function ImageComparisonImage({ className, alt, src, position }) {
  const { motionSliderPosition } = useContext(Ctx);
  const leftClip = useTransform(motionSliderPosition, (v) => `inset(0 0 0 ${v}%)`);
  const rightClip = useTransform(
    motionSliderPosition,
    (v) => `inset(0 ${100 - v}% 0 0)`
  );

  return (
    <motion.img
      src={src}
      alt={alt}
      draggable={false}
      className={cn("absolute inset-0 h-full w-full object-cover", className)}
      style={{ clipPath: position === "left" ? leftClip : rightClip }}
    />
  );
}

export function ImageComparisonSlider({ className, children }) {
  const { motionSliderPosition } = useContext(Ctx);
  const left = useTransform(motionSliderPosition, (v) => `${v}%`);

  return (
    <motion.div
      className={cn("absolute bottom-0 top-0 w-0.5 cursor-ew-resize", className)}
      style={{ left }}
    >
      {children}
    </motion.div>
  );
}
