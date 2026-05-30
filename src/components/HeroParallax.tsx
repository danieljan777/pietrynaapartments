"use client";

import Image from "next/image";
import { motion, useScroll, useTransform, useReducedMotion } from "motion/react";
import { useRef } from "react";

interface HeroParallaxProps {
  /** Ścieżka do obrazu tła (np. "/images/hero.webp"). */
  imageSrc: string;
  /** Klasy dla wrappera hero (sterowanie wysokością z zewnątrz). */
  className?: string;
  children?: React.ReactNode;
  /** Intensywność efektu (px) — 0 wyłącza parallax. Domyślnie 150. */
  parallaxAmount?: number;
  /**
   * Czy obraz ma być potraktowany jako LCP (kandydat na największy element
   * widoczny w okienku startowym). Default: true — większość hero spełnia
   * tę rolę. Dla pomocniczych hero (np. /oferta) można ustawić false,
   * jeśli LCP jest gdzie indziej.
   */
  priority?: boolean;
  /** Alt text obrazu — domyślnie pusty (dekoracyjne). */
  imageAlt?: string;
  /**
   * Klasa CSS gradient overlay nad zdjęciem.
   * - Domyślnie ciemny gradient (czytelność dla białego tekstu).
   * - Dla strony głównej (ciemny tekst na jasnym zdjęciu) podaj
   *   np. `"bg-white/10"` lub pusty string `""` (bez overlay).
   */
  overlayClassName?: string;
}

/**
 * Hero z efektem parallax — tło porusza się wolniej niż treść przy scrollu.
 * Tło jest renderowane przez `next/image` z `priority` — daje optymalny LCP,
 * automatyczne preloading i wybór formatu (WebP/AVIF) zamiast CSS background-image.
 *
 * Wyłączane przez `prefers-reduced-motion: reduce` (motion robi to automatycznie).
 */
export function HeroParallax({
  imageSrc,
  className = "relative flex min-h-[85vh] items-center justify-center overflow-hidden bg-neutral-100 pt-16",
  children,
  parallaxAmount = 150,
  priority = true,
  imageAlt = "",
  overlayClassName = "absolute inset-0 bg-gradient-to-b from-black/40 via-black/20 to-black/50",
}: HeroParallaxProps) {
  const ref = useRef<HTMLDivElement>(null);
  const shouldReduceMotion = useReducedMotion();
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 500], [0, shouldReduceMotion ? 0 : parallaxAmount]);

  return (
    <section ref={ref} className={className}>
      {shouldReduceMotion ? (
        // Bez motion wrapper — obraz renderuje się jako plain <img> bez compositing layer.
        // Lighthouse widzi go jako bezpośredni LCP candidate i nie opóźnia paint.
        <div className="absolute inset-0">
          <Image
            src={imageSrc}
            alt={imageAlt}
            fill
            priority={priority}
            sizes="100vw"
            className="object-cover"
          />
        </div>
      ) : (
        <motion.div className="absolute inset-0" style={{ y }}>
          <Image
            src={imageSrc}
            alt={imageAlt}
            fill
            priority={priority}
            sizes="100vw"
            className="object-cover"
          />
        </motion.div>
      )}
      {/* Gradient overlay (konfigurowalny) */}
      {overlayClassName && <div className={overlayClassName} />}
      {/* Treść */}
      <div className="relative z-10 mx-auto max-w-5xl px-6 text-center">
        {children}
      </div>
    </section>
  );
}
