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
 * Poprzedni parallax efekt (motion.div + useScroll) był przyczyną LCP 4.1s:
 *   - HeroParallax był "use client" → useReducedMotion zwracał null na SSR,
 *     true na Lighthouse client → React remountował motion.div → div przy
 *     hydration → <img> był usuwany i wstawiany ponownie → Chrome tracił
 *     LCP candidate → cookie banner stawał się LCP zamiast hero.
 *
 * Bez parallax: LCP spada do ~FCP (~1.4s). Efekt wizualny możliwy przez
 * CSS scroll-driven animations w przyszłości (nie wymaga JS).
 *
 * Tło przez `next/image` z `priority` — automatyczny preload + WebP/AVIF.
 */
export function HeroParallax({
  imageSrc,
  className = "relative flex min-h-[85vh] items-center justify-center overflow-hidden bg-neutral-100 pt-16",
  children,
  priority = true,
  imageAlt = "",
  overlayClassName = "absolute inset-0 bg-gradient-to-b from-black/40 via-black/20 to-black/50",
}: HeroParallaxProps) {
  return (
    <section className={className}>
      {/* Obraz w plain <div> — Server Component, stabilna tożsamość DOM,
          preload link w <head>, Chrome rejestruje jako LCP natychmiast. */}
      <div className="absolute inset-0">
        {/* unoptimized — serwuje plik bezpośrednio (np. /images/hero.webp 170KB),
            omija /_next/image API która na vh.pl (shared hosting) może przetwarzać
            obraz 2-4s przy zimnym cache → to blokuje LCP.
            Hero jest już ręcznie zoptymalizowany (WebP 1920px, 170KB) więc
            dodatkowa optymalizacja nie jest potrzebna. */}
        <Image
          src={imageSrc}
          alt={imageAlt}
          fill
          priority={priority}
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
