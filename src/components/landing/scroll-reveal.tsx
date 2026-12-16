"use client";

import type { ReactNode } from "react";
import { motion } from "motion/react";
import { usePrefersReducedMotion } from "@/components/landing/use-landing-visual-prefs";

interface ScrollRevealProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  x?: number;
  y?: number;
  scale?: number;
  amount?: number;
}

/**
 * Bidirectional scroll-reveal wrapper (animates cleanly when scrolling both down
 * and up via `viewport.once = false`), bypassed under prefers-reduced-motion.
 */
export function ScrollReveal({
  children,
  className,
  delay = 0,
  x = 0,
  y = 20,
  scale = 1,
  amount = 0.18,
}: ScrollRevealProps) {
  const reducedMotion = usePrefersReducedMotion();

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, x, y, scale }}
      whileInView={
        reducedMotion ? undefined : { opacity: 1, x: 0, y: 0, scale: 1 }
      }
      viewport={{ once: false, amount }}
      transition={{ duration: 0.48, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
