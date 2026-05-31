import Image from "next/image";

interface HeroParallaxProps {
  /** Ścieżka do obrazu tła (np. "/images/hero.webp"). */
  imageSrc: string;
  /** Klasy dla wrappera hero (sterowanie wysokością z zewnątrz). */
  className?: string;
  children?: React.ReactNode;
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
 * Hero section z obrazem tła.
 *
 * Server Component (brak "use client") — obraz renderuje się w SSR i generuje
 * <link rel="preload" as="image"> w <head>. Chrome widzi <img> natychmiast
 * i rejestruje go jako LCP candidate bez żadnego hydration overhead.
 *
 * Tło przez `next/image` z `priority` — automatyczny preload obrazu.
 * unoptimized — serwuje plik bezpośrednio, omija /_next/image API która na
 * vh.pl (shared hosting) przetwarza obraz 2-4s przy zimnym cache → blokuje LCP.
 * Hero jest już ręcznie zoptymalizowany (WebP 1920px) więc dodatkowa optymalizacja
 * nie jest potrzebna.
 *
 * LCP FIX (2026-05-31, FAZA 6): `priority` SAMO w Next.js 15 z `unoptimized`
 * NIE emituje `fetchpriority="high"` na <img> ani na <link rel=preload>
 * (znany bug — Next 16 deprecjonuje `priority` na rzecz `preload` właśnie z
 * tego powodu). PSI zgłaszał: "fetchpriority=high should be applied to the
 * image preload request", a LCP skakał między hero a logo (4.5s worst case).
 * Dodajemy JAWNIE `fetchPriority="high"` — Next.js przekazuje go na <img>,
 * a przeglądarka podbija priorytet pobrania obrazu hero (prawdziwy LCP) ponad
 * inne zasoby. Logo (drugi kandydat LCP) przestaje wygrywać przez przypadek.
 */
export function HeroParallax({
  imageSrc,
  className = "relative flex h-[85vh] items-center justify-center overflow-hidden bg-neutral-100 pt-16",
  children,
  priority = true,
  imageAlt = "",
  overlayClassName = "absolute inset-0 bg-gradient-to-b from-black/40 via-black/20 to-black/50",
}: HeroParallaxProps) {
  return (
    <section className={className}>
      <div className="absolute inset-0">
        <Image
          src={imageSrc}
          alt={imageAlt}
          fill
          priority={priority}
          fetchPriority={priority ? "high" : "auto"}
          unoptimized
          sizes="100vw"
          className="object-cover"
        />
      </div>

      {/* Gradient overlay */}
      {overlayClassName && <div className={overlayClassName} />}

      {/* Treść */}
      <div className="relative z-10 mx-auto max-w-5xl px-6 text-center">
        {children}
      </div>
    </section>
  );
}
