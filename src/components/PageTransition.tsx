"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * FAZA 14 (2026-05-31): przepisany z `motion/react` na CSS-only fade.
 *
 * PROBLEM ze starą wersją:
 *   `motion.div` z `initial={{ opacity: 0 }}` w layout.tsx owijał CAŁĄ stronę.
 *   Paczka `motion/react` (~170KiB) była synchronicznie w critical path layoutu
 *   → na first load cała strona (hero, h1, logo) miała opacity:0 dopóki motion
 *   się nie załadował i nie uruchomił animacji. To był główny powód Render Delay
 *   ~1950ms na elemencie LCP.
 *
 * NOWE ROZWIĄZANIE:
 *   - SSR i first paint: wrapper renderuje children normalnie (opacity:1, widoczne).
 *     Zero blokowania LCP.
 *   - Po mount: na nawigacji client-side (pathname change) JS dodaje klasę
 *     `page-fade-in` która triggeruje CSS animation (opacity 0→1, 200ms).
 *   - `key` trick (remount na pathname) zastąpiony przez `useEffect` na pathname
 *     który ręcznie triggeruje animację — bez unmount/remount całego drzewa.
 *
 * prefers-reduced-motion: globalny blok w globals.css anuluje animation-duration
 * do 0.01ms → brak animacji dla użytkowników wrażliwych na ruch.
 *
 * Style w globals.css:
 *   @keyframes page-fade { from { opacity: 0 } to { opacity: 1 } }
 *   .page-fade-in { animation: page-fade 0.2s ease-out both; }
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const ref = useRef<HTMLDivElement>(null);
  const isFirst = useRef(true);

  useEffect(() => {
    // Pierwszy mount — pomijamy (SSR już wyrenderował stronę widoczną).
    if (isFirst.current) {
      isFirst.current = false;
      return;
    }
    // Nawigacja client-side: resetuj i triggeruj fade-in.
    const el = ref.current;
    if (!el) return;
    el.classList.remove("page-fade-in");
    // Force reflow żeby CSS animation zrestartowała.
    void el.offsetWidth;
    el.classList.add("page-fade-in");
  }, [pathname]);

  return (
    <div ref={ref} style={{ minHeight: "100%" }}>
      {children}
    </div>
  );
}
