"use client";

// Adapted from Animate UI's Button primitive (see ANIMATE-UI-LICENSE.txt), with restrained motion and
// explicit disabled/reduced-motion handling for KaZhen's practice controls.
// https://animate-ui.com/docs/components/buttons/button
import { motion, useReducedMotion, type HTMLMotionProps } from "motion/react";

export function AnimatedButton({ disabled, className = "primary", ...props }: HTMLMotionProps<"button">) {
  const reduced = useReducedMotion();
  return <motion.button type="button" className={className} disabled={disabled}
    whileTap={reduced || disabled ? undefined : { scale: 0.98 }}
    transition={{ duration: 0.12 }} {...props} />;
}
