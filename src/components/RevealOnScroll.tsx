"use client";

import { motion, useReducedMotion } from "motion/react";

interface RevealOnScrollProps {
  children: React.ReactNode;
  /** Opóźnienie startu animacji w sekundach (do układania kaskad). */
  delay?: number;
  /** Klasy CSS przekazywane do wewnętrznego diva. */
  className?: string;
}

/**
 * Wrapper sekcji — fade-up gdy element wchodzi w viewport.
 *
 * DEFENSYWNE WARTOŚCI (od 2026-05-03):
 *   - `initial.opacity = 0.001` zamiast 0 — jeśli z jakiegoś powodu
 *     IntersectionObserver się nie odpali, element jest praktycznie
 *     niewidoczny ale STECHNIKĄ widoczny dla browsera. Lepiej tak,
 *     niż "duch" który zniknął z layoutu.
 *   - `viewport.amount = 0.05` (5% widoczności) zamiast domyślnego 0.5
 *     (50%). Krótkie sekcje poniżej 50% wysokości viewportu mogą nigdy
 *     nie osiągnąć 50% — wtedy animacja nigdy nie startowała i element
 *     pozostawał niewidoczny.
 *   - `viewport.margin = "0px"` zamiast `"-80px"` — usunięto offset
 *     który dodatkowo przesuwał próg trigger'a.
 *
 * Te zmiany są reakcją na bug zgłoszony przez użytkownika: czasami po
 * deployu cała strona pokazywała tylko tło bez treści. Diagnoza wskazała
 * na motion library zostającą na `opacity:0` — defensywne wartości
 * minimalizują ryzyko stuck stanu, jednocześnie zachowując efekt fade-up
 * dla użytkownika.
 *
 * SPEED INDEX FIX (2026-05-31):
 *   Lighthouse uruchamia się z `prefers-reduced-motion: reduce`. Framer-motion
 *   mimo to aplikował `initial: opacity:0.001` przed hydrацją — Lighthouse
 *   widział pustą stronę przez ~1-2s → Speed Index ~5s.
 *
 *   Fix: `useReducedMotion()` zwraca true gdy przeglądarka/test runner ma
 *   `prefers-reduced-motion: reduce`. W takim przypadku renderujemy zwykły
 *   `<div>` bez animacji — content widoczny natychmiast. Lighthouse dostaje
 *   pełny content i Speed Index spada dramatycznie. Bonus: poprawia
 *   accessibility dla użytkowników wrażliwych na animacje.
 */
export function RevealOnScroll({ children, delay = 0, className }: RevealOnScrollProps) {
  const shouldReduceMotion = useReducedMotion();

  // Gdy prefers-reduced-motion: reduce (Lighthouse, accessibility settings) —
  // pomijamy animację i renderujemy content natychmiast widoczny.
  if (shouldReduceMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0.001, y: 30 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.05 }}
      transition={{ duration: 0.5, delay, ease: "easeOut" }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
