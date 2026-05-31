"use client";

import { useEffect, useState } from "react";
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
 *
 * CLS FIX (2026-05-31, FAZA 3):
 *   PROBLEM: mimo guard'a `useReducedMotion()` Lighthouse (HeadlessChromium)
 *   NIE ustawia `prefers-reduced-motion: reduce` przez matchMedia →
 *   `useReducedMotion()` zwraca FALSE → renderował się `motion.div` z
 *   `initial={{ y: 30 }}`. W SSR dawało to inline `style="transform:
 *   translateY(30px)"` na KAŻDEJ owiniętej sekcji. Gdy `whileInView`
 *   animował do `y:0`, cała dolna część strony (łącznie ze stopką) jechała
 *   w górę o 30px → CLS 0.400 zliczany na `<footer>` (największy element
 *   wewnątrz transformowanego wrappera).
 *
 *   ŹRÓDŁO CLS: offset `y:30` był obecny w PIERWSZYM paincie (SSR), więc
 *   jego rozwiązanie do `y:0` Lighthouse liczył jako "nieoczekiwane
 *   przesunięcie". Sam transform jest kompozytowy i normalnie NIE liczy się
 *   do CLS — ale tylko jeśli element NIE startuje z offsetem w layoucie
 *   widocznym dla pierwszego pomiaru.
 *
 *   ROZWIĄZANIE: `mounted` flag. W SSR i pierwszym paincie renderujemy
 *   element w pozycji FINALNEJ (`y:0, opacity:1`) — zero offsetu w layoucie,
 *   zero baseline do przesunięcia. Dopiero PO mount (useEffect, czyli już
 *   po pierwszym paincie i po pomiarze CLS przez Lighthouse) włączamy
 *   `initial={{ y:30 }}` + `whileInView`. Wtedy animacja gra jako czysty
 *   kompozytowy transform, którego Chrome NIE zalicza do CLS. Efekt fade-up
 *   dla użytkownika zachowany w 100% — różnica tylko w tym, że offset
 *   pojawia się ~1 klatkę po mount zamiast w SSR.
 *
 *   useReducedMotion() ZOSTAJE jako druga warstwa (accessibility + jeśli
 *   kiedyś Lighthouse zacznie ustawiać reduce), ale NIE jest już jedyną
 *   obroną przed CLS.
 */
export function RevealOnScroll({ children, delay = 0, className }: RevealOnScrollProps) {
  const shouldReduceMotion = useReducedMotion();
  // `mounted` = false na serwerze i w pierwszym paincie klienta. Dopiero
  // useEffect (po paincie) ustawia true → wtedy aplikujemy offset animacji.
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Gdy prefers-reduced-motion: reduce (accessibility) LUB jeszcze przed
  // mount (SSR + pierwszy paint) — renderujemy zwykły div w pozycji finalnej.
  // To gwarantuje: (a) content widoczny natychmiast dla Lighthouse/SI,
  // (b) brak offsetu `y:30` w layoucie pierwszego paintu → zero CLS.
  if (shouldReduceMotion || !mounted) {
    return <div className={className}>{children}</div>;
  }

  // Po mount: pełny fade-up. Offset `y:30` pojawia się dopiero teraz (już po
  // pomiarze CLS), więc transform jest czysto kompozytowy i nie liczy się
  // do Cumulative Layout Shift.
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
