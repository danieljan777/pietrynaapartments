import { getTranslations } from "next-intl/server";
import { HeroParallax } from "./HeroParallax";
import { HeroIntroAnimation } from "./HeroIntroAnimation";
import { Link } from "../i18n/navigation";

/**
 * Statyczna POWŁOKA hero strony głównej — Server Component (brak "use client").
 *
 * ─── ROOT CAUSE LCP, KTÓRY TO NAPRAWIA (FAZA 9) ───────────────────────────
 *
 * Wcześniej hero był wewnątrz `HomeHeroWithSearch` ("use client"), więc zdjęcie
 * tła (prawdziwy LCP), h1 i duch nie malowały się, dopóki przeglądarka nie
 * zhydratyzowała bundla JS → render delay 2070ms na elemencie LCP (PSI). Bajty
 * obrazu były pobrane w ~250ms (fetchpriority FAZA 6), ale PAINT czekał na React.
 *
 * Teraz hero renderuje się jako CZYSTY SSR HTML i maluje przy FCP (~1.1s), bez
 * żadnego oczekiwania na JS. Tylko eyebrow/buttons animują się w cienkim
 * kliencie `HeroIntroAnimation` (fade-up) — element LCP jest poza poddrzewem
 * klienta i nigdy nie czeka na hydratację.
 *
 * ─── ELEMENTY LCP (statyczne od SSR) ──────────────────────────────────────
 * Zdjęcie tła (HeroParallax, fetchpriority=high), h1 "Komfort. Luksus." oraz
 * duch "Przyjemność." (opacity:0.3) są w pełni statyczne — zero transform, zero
 * animacji. Chrome rejestruje LCP przy FCP i nie resetuje zegara (element się
 * nie rusza). Animują się TYLKO eyebrow → buttons (stagger), które nie są
 * elementem LCP.
 *
 * Sekcja "Sprawdź dostępność" z SearchBarem została w `HomeHeroWithSearch`
 * (interaktywna, wymaga klienta) i renderuje się PONIŻEJ hero w page.tsx.
 */
export async function HomeHero({ locale }: { locale: string }) {
  const tHero = await getTranslations({ locale, namespace: "home_hero" });
  const tNav = await getTranslations({ locale, namespace: "navigation" });

  return (
    <>
    {/*
      FAZA 14: ręczny preload hero.webp — Next.js NIE generuje <link rel=preload>
      dla obrazów z `unoptimized` (tylko dla /_next/image). Bez tego przeglądarka
      odkrywa obraz dopiero gdy parser dojdzie do <img> w body (po CSS) → Resource
      Load Delay ~220ms + Render Delay ~2090ms. Z preloadem przeglądarka startuje
      pobieranie równolegle z CSS → obraz gotowy przed końcem render-blocking CSS.
      Next.js App Router hoistuje <link> z Server Component do <head> automatycznie.
    */}
    <link
      rel="preload"
      as="image"
      href="/images/hero.webp"
      fetchPriority="high"
    />
    <HeroParallax
      imageSrc="/images/hero.webp"
      overlayClassName="absolute inset-0 bg-white/15"
    >
      <HeroIntroAnimation className="flex flex-col items-center">
        <p
          data-hero="eyebrow"
          className="text-xs md:text-sm font-semibold uppercase tracking-[0.3em] text-brand-primary"
        >
          {tHero("eyebrow")}
        </p>

        {/*
          h1 — kandydat na element LCP. CAŁKOWICIE statyczny: zero transform,
          zero opacity animation. Renderowany w SSR (Server Component) → maluje
          się przy FCP bez czekania na JS. HeroIntroAnimation NIE dotyka h1.
        */}
        <h1 className="mt-8 md:mt-10 text-5xl md:text-7xl lg:text-8xl font-light text-brand-primary tracking-tight leading-[1.05] font-[family-name:var(--font-heading)]">
          {tHero("title_main")}
        </h1>

        {/*
          Duch "Przyjemność." — DRUGI kandydat na element LCP (ten sam rozmiar
          5xl-8xl co h1). Też CAŁKOWICIE statyczny: opacity:0.3 od SSR, zero
          transform, zero animacji. aria-hidden — czysto dekoracyjny.
        */}
        <p
          data-hero="ghost"
          aria-hidden="true"
          className="text-5xl md:text-7xl lg:text-8xl font-light text-brand-primary tracking-tight leading-[1.05] font-[family-name:var(--font-heading)]"
          style={{ opacity: 0.3 }}
        >
          {tHero("title_ghost")}
        </p>

        <div
          data-hero="buttons"
          className="mt-10 md:mt-14 flex flex-col sm:flex-row gap-4 justify-center"
        >
          <Link
            href={{
              pathname: "/[apartment]",
              params: { apartment: "apartament-1" },
            }}
            className="rounded-full bg-brand-primary px-10 md:px-14 py-3.5 md:py-4 text-base md:text-lg font-medium text-white transition-all hover:bg-neutral-800 hover:shadow-xl hover:-translate-y-0.5"
          >
            {tNav("apartment_1")}
          </Link>
          <Link
            href={{
              pathname: "/[apartment]",
              params: { apartment: "apartament-2" },
            }}
            className="rounded-full bg-brand-primary px-10 md:px-14 py-3.5 md:py-4 text-base md:text-lg font-medium text-white transition-all hover:bg-neutral-800 hover:shadow-xl hover:-translate-y-0.5"
          >
            {tNav("apartment_2")}
          </Link>
        </div>
      </HeroIntroAnimation>
    </HeroParallax>
    </>
  );
}
