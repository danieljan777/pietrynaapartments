"use client";

import { motion } from "motion/react";

interface RevealOnScrollProps {
  children: React.ReactNode;
  /** Opóźnienie startu animacji w sekundach (do układania kaskad). */
  delay?: number;
  /** Klasy CSS przekazywane do wewnętrznego diva. */
  className?: string;
}

/**
 * Wrapper sekcji — fade-up gdy element wchodzi w viewport.
 * Użyj w sekcjach 2–6 strony głównej i w sekcjach `/oferta`, `/o-nas`.
 * `viewport={{ once: true }}` zapewnia, że animacja zachodzi tylko raz.
 */
export function RevealOnScroll({ children, delay = 0, className }: RevealOnScrollProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 40 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.6, delay, ease: "easeOut" }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
