"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { useAnimate, useReducedMotion } from "motion/react";

interface HeroIntroAnimationProps {
  children: React.ReactNode;
  /** Klasy wrappera (layout flex z HomeHeroWithSearch). */
  className?: string;
}

/**
 * Cienki klient animujący WYŁĄCZNIE elementy drugorzędne hero
 * (`[data-hero="eyebrow"]` i `[data-hero="buttons"]`) — fade-up stagger.
 *
 * ─── DLACZEGO ODDZIELNY KOMPONENT (FAZA 9) ────────────────────────────────
 *
 * Wcześniej CAŁY hero (HeroParallax + zdjęcie + h1 + duch) był wewnątrz
 * `HomeHeroWithSearch` oznaczonego `"use client"`. Skutek: powłoka hero
 * (w tym zdjęcie tła = prawdziwy LCP) nie malowała się, dopóki przeglądarka
 * nie zhydratyzowała całego bundla JS. PSI pokazywał render delay 2070ms na
 * elemencie LCP — bajty obrazu były pobrane w ~250ms (fetchpriority z FAZA 6
 * działał), ale PAINT czekał na React.
 *
 * ROZWIĄZANIE: powłoka hero (HeroParallax + h1 + duch) renderuje się teraz
 * jako CZYSTY SSR HTML bezpośrednio w `page.tsx` (Server Component) — maluje
 * się przy FCP, zero czekania na JS. Tylko ten mały komponent jest klientem
 * i odpowiada za fade-up eyebrow/buttons. Owija dzieci w zwykły <div>
 * (ref={scope}); SSR i klient renderują identyczny HTML → brak hydration
 * mismatch. Element LCP (zdjęcie/h1) jest poza tym poddrzewem i nigdy nie
 * czeka na hydratację.
 *
 * ─── ANIMACJA (identyczna jak przed FAZA 9) ───────────────────────────────
 *
 * useLayoutEffect: przed pierwszym paintem ukrywa eyebrow/buttons
 *   (opacity:0 + translateY:24px). Na SSR nie odpala → w SSR HTML elementy
 *   są widoczne (opacity:1), więc gdyby JS nigdy nie wystartował, treść i tak
 *   jest dostępna (progressive enhancement).
 * useEffect: stagger fade-up eyebrow → buttons (co 0.18s), ease [0.22,1,0.36,1].
 *
 * h1 i duch NIE są tu dotykane — są statyczne w SSR (page.tsx), element LCP
 * nigdy się nie rusza (Chrome nie resetuje zegara LCP).
 *
 * useReducedMotion() zwraca null na SSR, true przy prefers-reduced-motion,
 * false w zwykłym Chrome (i pod Lighthouse). Animujemy tylko gdy === false.
 */
export function HeroIntroAnimation({
  children,
  className = "flex flex-col items-center",
}: HeroIntroAnimationProps) {
  const shouldReduceMotion = useReducedMotion();
  const [scope, animate] = useAnimate();
  // Strażnik: useLayoutEffect i useEffect współdzielą decyzję o ukryciu.
  const didHideRef = useRef(false);

  useLayoutEffect(() => {
    if (shouldReduceMotion !== false) return;

    const el = scope.current as HTMLElement | null;
    if (!el) return;

    const eyebrow = el.querySelector<HTMLElement>('[data-hero="eyebrow"]');
    const buttons = el.querySelector<HTMLElement>('[data-hero="buttons"]');

    if (eyebrow)
      Object.assign(eyebrow.style, {
        opacity: "0",
        transform: "translateY(24px)",
      });
    if (buttons)
      Object.assign(buttons.style, {
        opacity: "0",
        transform: "translateY(24px)",
      });

    didHideRef.current = true;
  }, [shouldReduceMotion, scope]);

  useEffect(() => {
    if (shouldReduceMotion !== false) return;
    if (!didHideRef.current) return;

    const ease: [number, number, number, number] = [0.22, 1, 0.36, 1];
    const delay0 = 0.15;
    const s = 0.18;

    animate(
      '[data-hero="eyebrow"]',
      { opacity: 1, y: 0 },
      { duration: 0.7, delay: delay0, ease }
    );
    animate(
      '[data-hero="buttons"]',
      { opacity: 1, y: 0 },
      { duration: 0.7, delay: delay0 + s, ease }
    );
  }, [shouldReduceMotion, animate]);

  return (
    <div ref={scope} className={className}>
      {children}
    </div>
  );
}
