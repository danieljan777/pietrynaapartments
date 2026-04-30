"use client";

import { motion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";

interface HeroParallaxProps {
  /** Ścieżka do obrazu tła (np. "/images/hero.jpg"). */
  imageSrc: string;
  /** Klasy dla wrappera hero (sterowanie wysokością z zewnątrz). */
  className?: string;
  children?: React.ReactNode;
  /** Intensywność efektu (px) — 0 wyłącza parallax. Domyślnie 150. */
  parallaxAmount?: number;
}

/**
 * Hero z efektem parallax — tło porusza się wolniej niż treść przy scrollu.
 * Tło to zwykły div z `background-image`, nie <img>, żeby parallax był płynny.
 *
 * Wyłączane przez `prefers-reduced-motion: reduce` (motion robi to automatycznie).
 */
export function HeroParallax({
  imageSrc,
  className = "relative flex min-h-[85vh] items-center justify-center overflow-hidden bg-neutral-100 pt-16",
  children,
  parallaxAmount = 150,
}: HeroParallaxProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 500], [0, parallaxAmount]);

  return (
    <section ref={ref} className={className}>
      <motion.div
        className="absolute inset-0 bg-cover bg-center"
        style={{
          backgroundImage: `url('${imageSrc}')`,
          y,
        }}
      />
      {/* Gradient overlay */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/20 to-black/50" />
      {/* Treść */}
      <div className="relative z-10 mx-auto max-w-5xl px-6 text-center">
        {children}
      </div>
    </section>
  );
}
