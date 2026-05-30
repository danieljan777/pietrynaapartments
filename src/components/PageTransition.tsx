"use client";

import { motion } from "motion/react";
import { usePathname } from "next/navigation";

/**
 * Wrapper layoutu — delikatne fade-in nowej strony przy nawigacji.
 *
 * HISTORIA:
 *   Wcześniej używaliśmy `<AnimatePresence mode="wait">` z exit animation
 *   (slide horizontal). Powodowało to znany race w motion library + Next.js
 *   App Router: gdy stara strona kończyła exit (opacity:0), nowa czasem
 *   NIGDY nie startowała initial → animate. Efekt: pusty viewport ze
 *   samym tłem `<body>`, bez zawartości.
 *
 *   Problem ujawniał się szczególnie na większych stronach (regulamin
 *   ~458 linii) gdzie czas montowania nowej strony przekraczał okno
 *   AnimatePresence i `mode="wait"` wisiał w stanie pośrednim.
 *
 * OBECNE ROZWIĄZANIE:
 *   Bez AnimatePresence i mode="wait". Tylko `motion.div` z `key={pathname}`,
 *   który React unmountuje/remontuje przy zmianie route. Nowa strona zawsze
 *   startuje od opacity 0 → 1 (delikatne 200ms fade), niezależnie od tego
 *   co działo się ze starą stroną. Brak race condition, brak stuck states.
 *
 * Animacje są automatycznie wyłączane przez motion gdy `prefers-reduced-motion: reduce`.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <motion.div
      key={pathname}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      style={{ minHeight: "100%" }}
    >
      {children}
    </motion.div>
  );
}
