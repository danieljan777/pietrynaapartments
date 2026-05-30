"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Top progress bar nawigacji (karmel→primary gradient).
 *
 * **Problem który rozwiązuje:** Next.js App Router robi SSR + RSC fetch
 * przy każdej nawigacji client-side (`<Link>`). Może to trwać 200-800ms
 * w zależności od rozmiaru strony. **Bez wskaźnika** user klika link i
 * nie widzi NIC do momentu gdy nowa strona się wyrenderuje — myśli że
 * apka się zacięła.
 *
 * **Rozwiązanie:** thin bar (h-0.5 = 2px) na samej górze viewport, fixed,
 * pojawia się przy każdej zmianie pathname/searchParams i animuje od 0%
 * do 100% szerokości w 600ms (typowy czas nav). Gdy zmiana się kończy
 * (pathname change useEffect fires) → momentalne wycofanie (opacity 0 +
 * width reset).
 *
 * **Implementacja:**
 * - Stan `loading` true gdy nawigacja w toku, false po complete
 * - `pathname` + `searchParams` jako trigger useEffect — gdy się zmieniają,
 *   znaczy że nowa strona się załadowała → loading=false
 * - Animacja width przez CSS transition (smooth, nie staccato)
 *
 * **Ograniczenia:**
 * - Detekcja "zaczęło się ładowanie" jest pośrednia — używamy global
 *   document click listener na <a href> i <Link>. To ~90% accurate (bo
 *   form submit / programowy push też triggeruje nav).
 * - Dla 100% accuracy potrzebny by był next/navigation event API, którego
 *   App Router nie ma. Workaround: bar może czasem mignąć dla anchor
 *   linków (#) — akceptowalne UX.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [width, setWidth] = useState(0);

  // Reset gdy nawigacja zakończona (pathname/searchParams się zmieniły).
  // useEffect strzela PO renderowaniu nowej strony — czyli loading skończony.
  useEffect(() => {
    if (loading) {
      // Skok do 100% + fade out
      setWidth(100);
      const timeout = setTimeout(() => {
        setLoading(false);
        setWidth(0);
      }, 200);
      return () => clearTimeout(timeout);
    }
  }, [pathname, searchParams, loading]);

  // Globalny click listener na <a>/<Link> — wykrywa start nawigacji.
  // Filtrujemy: tylko internal links (same origin), nie external, nie
  // download, nie target=_blank, nie hash-only (#section).
  useEffect(() => {
    function onClick(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      // Znajdź najbliższy <a> przodek (Link renderuje <a>).
      const link = target.closest("a");
      if (!link) return;

      // Pomijamy linki które NIE robią Next.js nawigacji:
      // - external (host !== window.location.host)
      // - target=_blank (nowa karta, bieżąca strona nie zmieni się)
      // - download (file download)
      // - hash-only (anchor scroll w obrębie strony)
      // - mailto:/tel:/
      const href = link.getAttribute("href");
      if (!href) return;
      if (link.target === "_blank") return;
      if (link.hasAttribute("download")) return;
      if (href.startsWith("mailto:") || href.startsWith("tel:")) return;
      if (href.startsWith("#")) return;
      // External — różny host:
      try {
        const url = new URL(href, window.location.href);
        if (url.host !== window.location.host) return;
        // Hash-only na bieżącej stronie (`href="/oferta#sekcja"` gdy jesteśmy
        // na `/oferta`) — to scroll, nie navigation:
        if (
          url.pathname === window.location.pathname &&
          url.search === window.location.search &&
          url.hash
        ) {
          return;
        }
      } catch {
        return; // malformed URL, skip
      }

      // Pomijamy modyfikatory keyboard — Ctrl+klik = nowa karta, Shift+klik =
      // nowe okno, Alt+klik = download. Te wszystkie nie zmieniają bieżącej
      // strony, więc progress bar by tu zostawał na zawsze.
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      if (e.button !== 0) return; // tylko lewy przycisk

      // Wszystko OK — to jest "real" nawigacja, pokazujemy bar.
      setLoading(true);
      // Symulujemy progress — szybki skok do 20%, potem wolniej do 80%.
      // Reszta (80→100) skończy useEffect na pathname change.
      setWidth(20);
      requestAnimationFrame(() => {
        setTimeout(() => setWidth(80), 300);
      });
    }

    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return (
    <div
      aria-hidden="true"
      // Fixed top, ponad Header (Header ma z-50, my z-[60]).
      // pointer-events-none żeby nie blokował klików w Header.
      className="fixed top-0 left-0 right-0 h-0.5 z-[60] pointer-events-none"
      style={{
        opacity: loading ? 1 : 0,
        transition: loading ? "opacity 0ms" : "opacity 200ms ease-out 200ms",
      }}
    >
      <div
        className="h-full bg-gradient-to-r from-brand-accent via-brand-accent to-brand-primary"
        style={{
          width: `${width}%`,
          transition: "width 400ms ease-out",
        }}
      />
    </div>
  );
}
