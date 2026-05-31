"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { useTranslations, useLocale } from "next-intl";
import { HeroParallax } from "../components/HeroParallax";
import { SearchBar, type SearchBarSubmitData } from "../components/SearchBar";
import {
  SearchResults,
  type SearchResultsData,
} from "../components/SearchResults";
import { RevealOnScroll } from "../components/RevealOnScroll";
import { Link, getPathname } from "../i18n/navigation";
import type { Locale } from "../i18n/routing";

interface SearchResponse {
  success: boolean;
  available?: SearchResultsData["available"];
  /** Sugestie najbliższego wolnego terminu (Faza 3) — wypełnione tylko gdy 0 dostępnych. */
  suggestions?: SearchResultsData["suggestions"];
  requested?: SearchResultsData["requested"];
  error?: string;
}

/**
 * Wariant animacji dla treści hero (fade-in z lekkim uniesieniem).
 * Używamy `whileInView`/`initial` + `staggerChildren` w wrapperze,
 * dzięki czemu eyebrow → tytuł → podtytuł → guziki pojawiają się
 * sekwencyjnie z eleganckim opóźnieniem.
 *
 * Animacje są automatycznie wyłączane przez motion gdy
 * `prefers-reduced-motion: reduce` (CSS w globals.css).
 */
const fadeUpItem = {
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] as const },
  },
};

const fadeUpContainer = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.18,
      delayChildren: 0.15,
    },
  },
};

/**
 * Wariant dla "wypłowiałego" podtytułu "Przyjemność." — pojawia się
 * z większym opóźnieniem i niższą docelową opacity (efekt "ghost").
 */
const fadeGhostItem = {
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 0.3,
    y: 0,
    transition: { duration: 0.9, ease: [0.22, 1, 0.36, 1] as const },
  },
};

/**
 * Wrapper hero sekcji strony głównej + interaktywne wyszukiwanie.
 *
 * Po Fazie 5C.5 #46 — namespace `home_hero` i `search` w messages/{pl,en}.json.
 * Linki do apartamentów używają localized `<Link>` z `@/i18n/navigation`.
 * router.push z query params używa natywnego `useRouter` z `next/navigation`
 * (next-intl `useRouter` nie wspiera bezpośrednio query params w object syntax),
 * URL budujemy ręcznie przez `getPathname` z `@/i18n/navigation`.
 */
export function HomeHeroWithSearch() {
  const shouldReduceMotion = useReducedMotion();
  const router = useRouter();
  const locale = useLocale() as Locale;
  const tHero = useTranslations("home_hero");
  const tNav = useTranslations("navigation");
  const tSearch = useTranslations("search");
  const [results, setResults] = useState<SearchResultsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Reakcja na hash `#hero-search` w URL — używana gdy klient klika
   * "Rezerwuj" w Headerze będąc na innej stronie (np. /oferta).
   * Browser nawiguje na /#hero-search, strona home się ładuje, a tutaj
   * przewijamy do search bara i otwieramy popover-DayPicker.
   */
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash !== "#hero-search") return;

    const t = window.setTimeout(() => {
      const search = document.getElementById("hero-search");
      search?.scrollIntoView({ behavior: "smooth", block: "start" });
      window.setTimeout(() => {
        const trigger = search?.querySelector<HTMLButtonElement>(
          'button[data-role="checkin-trigger"]'
        );
        trigger?.click();
      }, 600);
    }, 100);

    return () => window.clearTimeout(t);
  }, []);

  const handleSearch = async (data: SearchBarSubmitData) => {
    setError(null);

    if (!data.checkIn || !data.checkOut) {
      setError(tSearch("error_dates_missing"));
      return;
    }
    if (data.checkOut <= data.checkIn) {
      setError(tSearch("error_dates_invalid"));
      return;
    }

    const params = new URLSearchParams({
      checkin: data.checkIn,
      checkout: data.checkOut,
      guests: data.guests,
    }).toString();

    setLoading(true);
    setResults(null);

    try {
      const res = await fetch(`/api/booking/search?${params}`);
      const json: SearchResponse = await res.json();

      if (!json.success || !json.available || !json.requested) {
        setError(json.error || tSearch("error_generic"));
        setLoading(false);
        return;
      }

      if (json.available.length === 1) {
        const apt = json.available[0];
        // Localized URL przez `getPathname` (z `@/i18n/navigation`).
        // Mapuje route ID `/[apartment]` + slug + locale na finalny URL:
        //   PL: /apartament-1?checkin=...
        //   EN: /en/apartament-1?checkin=...
        const apartmentPath = getPathname({
          href: { pathname: "/[apartment]", params: { apartment: apt.slug } },
          locale,
        });
        router.push(`${apartmentPath}?${params}`);
        return;
      }

      setResults({
        available: json.available,
        suggestions: json.suggestions,
        requested: json.requested,
      });
      setLoading(false);

      window.setTimeout(() => {
        document
          .getElementById("search-results")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 100);
    } catch {
      setError(tSearch("error_generic"));
      setLoading(false);
    }
  };

  return (
    <>
      {/* HERO — replika z WordPress (eyebrow + duży tekst + 2 pell-shape guziki) */}
      <HeroParallax
        imageSrc="/images/hero.webp"
        // Lekki biały overlay dla minimalnego boostu czytelności ciemnego tekstu.
        // Bez overlay byłoby też OK, ale subtelna mgiełka pomaga oddzielić
        // tekst od bardziej kolorowych miejsc zdjęcia (np. żółtych krzeseł).
        overlayClassName="absolute inset-0 bg-white/15"
      >
        {/*
          LCP FIX — warunek `!== false` zamiast truthy check:
          - SSR: shouldReduceMotion = null (hook nie ma window) → null !== false = true
            → renderuje statyczny branch → h1 jest w SSR HTML z opacity:1
            → Chrome widzi h1 natychmiast przy FCP (~1.1s) i rejestruje jako LCP
            → LCP spada z 3510ms do ~FCP zamiast czekać na hydration + framer-motion
          - Lighthouse (prefers-reduced-motion: reduce): true !== false = true → static ✅
          - Regular browser (no reduced-motion): false !== false = false → animated ✅

          Poprzedni warunek `shouldReduceMotion ?`:
          - SSR: null → falsy → renderował motion.div z initial="hidden" (opacity:0)
            → h1 niewidoczne w SSR HTML → Chrome nie rejestrował jako LCP candidate
            → LCP dopiero po hydration + framer-motion animate → 3510ms Element Render Delay
        */}
        {shouldReduceMotion !== false ? (
          <div className="flex flex-col items-center">
            <p className="text-xs md:text-sm font-semibold uppercase tracking-[0.3em] text-brand-primary">
              {tHero("eyebrow")}
            </p>
            <h1 className="mt-8 md:mt-10 text-5xl md:text-7xl lg:text-8xl font-light text-brand-primary tracking-tight leading-[1.05] font-[family-name:var(--font-heading)]">
              {tHero("title_main")}
            </h1>
            <p
              aria-hidden="true"
              className="text-5xl md:text-7xl lg:text-8xl font-light text-brand-primary tracking-tight leading-[1.05] font-[family-name:var(--font-heading)]"
            >
              {tHero("title_ghost")}
            </p>
            <div className="mt-10 md:mt-14 flex flex-col sm:flex-row gap-4 justify-center">
              <Link
                href={{ pathname: "/[apartment]", params: { apartment: "apartament-1" } }}
                className="rounded-full bg-brand-primary px-10 md:px-14 py-3.5 md:py-4 text-base md:text-lg font-medium text-white transition-all hover:bg-neutral-800 hover:shadow-xl hover:-translate-y-0.5"
              >
                {tNav("apartment_1")}
              </Link>
              <Link
                href={{ pathname: "/[apartment]", params: { apartment: "apartament-2" } }}
                className="rounded-full bg-brand-primary px-10 md:px-14 py-3.5 md:py-4 text-base md:text-lg font-medium text-white transition-all hover:bg-neutral-800 hover:shadow-xl hover:-translate-y-0.5"
              >
                {tNav("apartment_2")}
              </Link>
            </div>
          </div>
        ) : (
        <motion.div
          initial="hidden"
          animate="visible"
          variants={fadeUpContainer}
          className="flex flex-col items-center"
        >
          <motion.p
            variants={fadeUpItem}
            className="text-xs md:text-sm font-semibold uppercase tracking-[0.3em] text-brand-primary"
          >
            {tHero("eyebrow")}
          </motion.p>

          <motion.h1
            variants={fadeUpItem}
            className="mt-8 md:mt-10 text-5xl md:text-7xl lg:text-8xl font-light text-brand-primary tracking-tight leading-[1.05] font-[family-name:var(--font-heading)]"
          >
            {tHero("title_main")}
          </motion.h1>

          <motion.p
            variants={fadeGhostItem}
            aria-hidden="true"
            className="text-5xl md:text-7xl lg:text-8xl font-light text-brand-primary tracking-tight leading-[1.05] font-[family-name:var(--font-heading)]"
          >
            {tHero("title_ghost")}
          </motion.p>

          <motion.div
            variants={fadeUpItem}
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
          </motion.div>
        </motion.div>
        )} {/* end shouldReduceMotion else */}
      </HeroParallax>

      {/* SEKCJA "SPRAWDŹ DOSTĘPNOŚĆ" — pod hero, z SearchBarem.
          id="hero-search" przeniesione tutaj z hero — Header.handleReserveClick
          scrolluje teraz w to miejsce. */}
      <section
        id="hero-search"
        aria-labelledby="hero-search-heading"
        className="bg-brand-light border-b border-brand-border py-12 md:py-16 scroll-mt-24"
      >
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="text-center mb-6">
            <h2
              id="hero-search-heading"
              className="text-2xl md:text-3xl text-brand-primary"
            >
              {tSearch("section_title")}
            </h2>
            <p className="mt-2 text-sm text-neutral-500">
              {tSearch("section_subtitle")}
            </p>
          </div>
          <div className="flex flex-col items-center gap-3">
            <SearchBar onSubmit={handleSearch} loading={loading} />
            {error && (
              <div
                role="alert"
                className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-700 shadow-sm"
              >
                {error}
              </div>
            )}
          </div>
        </div>
      </section>

      {results && (
        <RevealOnScroll>
          <SearchResults results={results} />
        </RevealOnScroll>
      )}
    </>
  );
}
