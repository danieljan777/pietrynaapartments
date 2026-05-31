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
 * Server Component (brak "use client") — obraz renderuje się w SSR.
 *
 * WAŻNE: używamy zwykłego <img> zamiast next/image <Image fill> ponieważ:
 *   1. <Image fill> generuje wrapper z `color:transparent` + `data-nimg` +
 *      własny CSS — te dodatkowe style mogą mylić Chrome's LCP algorithm,
 *      który mierzy "paint area" elementu.
 *   2. Na vh.pl shared hosting używamy `unoptimized` i tak (ominięcie
 *      /_next/image API), więc next/image nie daje żadnych korzyści.
 *   3. Zwykły <img> z `fetchpriority="high"` + `decoding="sync"` to
 *      najczystsza możliwa ścieżka do LCP dla hero image.
 *
 * decoding="sync" — blokuje renderowanie dopóki obraz nie jest zdekodowany.
 * Dla hero LCP to pożądane: Chrome rejestruje paint natychmiast po download,
 * bez asynchronicznego "queue" dekodera (który przy decoding="async" może
 * przesunąć paint o 1-2 klatki).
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
      {/* Zwykły <img> bez Next.js wrapper — czysty signal dla Chrome LCP.
          fetchpriority="high": najwyższy priorytet pobierania.
          decoding="sync": natychmiastowy paint po załadowaniu.
          loading="eager": bez lazy-loading (domyślnie eager, ale explicite). */}
      <div className="absolute inset-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageSrc}
          alt={imageAlt}
          fetchPriority={priority ? "high" : "low"}
          loading={priority ? "eager" : "lazy"}
          decoding={priority ? "sync" : "async"}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
          }}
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
