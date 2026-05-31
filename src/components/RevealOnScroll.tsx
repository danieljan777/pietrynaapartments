"use client";

import { useEffect, useRef } from "react";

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
 * FAZA 14 (2026-05-31): przepisany z `motion/react` na pure CSS +
 * IntersectionObserver. Powód: paczka `motion` (~170KiB) trafiała do
 * critical-path bundle home page i generowała długie zadanie JS ~3600ms
 * na main thread → Render Delay LCP +1900ms.
 *
 * Nowe podejście:
 *   - SSR renderuje element widoczny (opacity:1, transform:none) — zero CLS,
 *     content dostępny natychmiast dla Lighthouse/crawlerów.
 *   - Po mount (useEffect) JS dodaje klasę `reveal-hidden` (opacity:0,
 *     translateY:30px) i obserwuje przez IntersectionObserver.
 *   - Gdy 5% elementu wchodzi w viewport → klasa `reveal-visible` triggeruje
 *     CSS transition (opacity + transform) → płynny fade-up.
 *   - prefers-reduced-motion: media query w CSS wyłącza transition i od razu
 *     pokazuje element (accessibility + Lighthouse bez animacji).
 *   - Brak zewnętrznych zależności → zero dodatkowych KiB w bundle.
 *
 * Style globalne (globals.css lub layout) MUSZĄ zawierać:
 *   .reveal-hidden { opacity: 0; transform: translateY(30px); }
 *   .reveal-visible { opacity: 1; transform: translateY(0);
 *     transition: opacity 0.5s ease-out, transform 0.5s ease-out; }
 *   @media (prefers-reduced-motion: reduce) {
 *     .reveal-hidden { opacity: 1; transform: none; }
 *     .reveal-visible { transition: none; }
 *   }
 */
export function RevealOnScroll({ children, delay = 0, className }: RevealOnScrollProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    // Sprawdź prefers-reduced-motion — jeśli true, pomijamy animację całkowicie.
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (prefersReduced) return;

    // Ustawiamy hidden dopiero po mount → SSR/pierwszy paint bez offsetu (zero CLS).
    el.classList.add("reveal-hidden");

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          // Delay przez CSS custom property lub setTimeout.
          const show = () => {
            el.classList.remove("reveal-hidden");
            el.classList.add("reveal-visible");
          };
          if (delay > 0) {
            setTimeout(show, delay * 1000);
          } else {
            show();
          }
          observer.unobserve(el);
        });
      },
      { threshold: 0.05 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [delay]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
