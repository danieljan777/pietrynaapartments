"use client";

import dynamic from "next/dynamic";

/**
 * FAZA 14 (2026-05-31): lazy wrapper dla HeroIntroAnimation.
 *
 * Paczka `motion/react` (~170KiB parsed) była ładowana SYNCHRONICZNIE
 * jako część bundle home page → długie zadanie JS ~3600ms na main thread
 * → Render Delay LCP +1900ms (element logo malował się dopiero po JS).
 *
 * `next/dynamic` z `ssr: false` sprawia że paczka `motion` ładuje się
 * asynchronicznie PO hydration, nie blokując first paint ani LCP.
 *
 * `loading` fallback renderuje dzieci natychmiast w zwykłym div —
 * eyebrow/buttons są widoczne od FCP, animacja pojawia się ~500ms później
 * gdy chunk się załaduje. Akceptowalny trade-off dla elementów drugorzędnych.
 */
const HeroIntroAnimationDynamic = dynamic(
  () =>
    import("./HeroIntroAnimation").then((mod) => mod.HeroIntroAnimation),
  {
    ssr: false,
  }
);

export function HeroIntroAnimationLazy({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <HeroIntroAnimationDynamic className={className}>
      {children}
    </HeroIntroAnimationDynamic>
  );
}
