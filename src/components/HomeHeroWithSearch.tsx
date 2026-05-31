"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAnimate, useReducedMotion } from "motion/react";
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
 * Wrapper hero sekcji strony głównej + interaktywne wyszukiwanie.
 *
 * ─── ANIMACJA HERO (LCP-safe) ────────────────────────────────────────────
 *
 * PROBLEM z poprzednim podejściem (motion.div initial="hidden"):
 *   1. SSR renderuje static branch (shouldReduceMotion=null → null!==false=true)
 *   2. Klient renderuje animated branch (shouldReduceMotion=false w Chrome)
 *   3. React podmienia cały subtree → h1 dostaje opacity:0 przez Framer
 *   4. Chrome resetuje LCP candidate → LCP = czas końca animacji (~3420ms)
 *
 * ROZWIĄZANIE — imperatywna animacja przez useAnimate (FAZA 4):
 *   - Jeden zwykły <div> w JSX — brak hydration mismatch ✓
 *   - useLayoutEffect: PRZED pierwszym paintem ukrywa eyebrow/ghost/buttons
 *     (opacity:0 + translateY:24px). h1 CAŁKOWICIE pominięte — ZERO transform,
 *     ZERO opacity. Element LCP nigdy się nie rusza. ✓
 *   - useEffect: uruchamia stagger animacje TYLKO dla eyebrow/ghost/buttons ✓
 *   - Efekt: h1 statyczne w SSR HTML (opacity:1, bez transform) → Chrome
 *     rejestruje LCP przy FCP (~1.1s), bo element LCP nigdy nie zmienia pozycji
 *
 * ─── NAMESPACE ────────────────────────────────────────────────────────────
 * `home_hero` i `search` w messages/{pl,en}.json.
 * Linki do apartamentów: localized `<Link>` z `@/i18n/navigation`.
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

  // scope = ref na wrapper div; animate = imperatywna funkcja animacji scoped do scope
  const [scope, animate] = useAnimate();

  /**
   * Reakcja na hash `#hero-search` w URL — używana gdy klient klika
   * "Rezerwuj" w Headerze będąc na innej stronie (np. /oferta).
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

  /**
   * LCP FIX — KROK 1: Ustaw stan początkowy animacji PRZED pierwszym paintem.
   *
   * useLayoutEffect: synchronicznie po mountcie, PRZED renderem przeglądarki.
   * Na SSR nie odpala → elementy widoczne w SSR HTML → Chrome rejestruje LCP ✓
   *
   * ─── LCP FIX v2 (2026-05-31, FAZA 4) ──────────────────────────────────────
   * h1 jest CAŁKOWICIE wyłączone z animacji — ŻADNEGO transform, ŻADNEGO
   * opacity. Powód: Chrome RESTARTUJE zegar LCP za każdym razem, gdy element
   * LCP się rusza (transform translateY). Wcześniej h1 dostawało
   * `translateY(24px)` w useLayoutEffect i animowało do 0 w useEffect — to
   * powodowało, że Chrome liczył LCP na KONIEC ruchu h1 (~2340ms), mimo że
   * h1 było widoczne w SSR z opacity:1. Render delay 2340ms = czas ruchu.
   *
   * Rozwiązanie: h1 NIGDY się nie rusza. Zostaje dokładnie tam, gdzie
   * wyrenderował je SSR, od pierwszej klatki. Chrome rejestruje LCP przy FCP
   * (~1.1s). Tylko elementy drugorzędne (eyebrow/ghost/buttons) animują się
   * fade-up — one nie są elementem LCP, więc ich ruch nie wpływa na wynik.
   */
  useLayoutEffect(() => {
    // null = SSR, true = prefers-reduced-motion → pomijamy animację
    if (shouldReduceMotion !== false) return;

    const el = scope.current as HTMLElement | null;
    if (!el) return;

    const eyebrow = el.querySelector<HTMLElement>('[data-hero="eyebrow"]');
    const buttons = el.querySelector<HTMLElement>('[data-hero="buttons"]');

    // Elementy drugorzędne: ukryj przed pierwszym paintem (fade-up).
    // h1 ORAZ ghost ("Przyjemność.") CELOWO pominięte — oba to wielki napis
    // 5xl-8xl i Lighthouse wybiera któryś z nich jako element LCP. Żaden nie
    // może się ruszać (patrz komentarz wyżej). Animujemy tylko eyebrow/buttons.
    if (eyebrow)
      Object.assign(eyebrow.style, { opacity: "0", transform: "translateY(24px)" });
    if (buttons)
      Object.assign(buttons.style, { opacity: "0", transform: "translateY(24px)" });
  }, [shouldReduceMotion, scope]);

  /**
   * LCP FIX — KROK 2: Uruchom stagger animacje po mountcie.
   *
   * h1 ORAZ ghost ("Przyjemność.") CELOWO POMINIĘTE — oba są wielkim napisem
   * 5xl-8xl i Lighthouse wybiera jeden z nich jako element LCP. Żaden nie może
   * się ruszać (patrz komentarz przy KROKU 1). Oba zostają statyczne w pozycji
   * SSR od pierwszej klatki (h1: opacity:1, ghost: opacity:0.3). Animują się
   * TYLKO eyebrow → buttons (stagger co 0.18s).
   */
  useEffect(() => {
    if (shouldReduceMotion !== false) return;

    const ease: [number, number, number, number] = [0.22, 1, 0.36, 1];
    const delay0 = 0.15;
    const s = 0.18;

    animate(
      '[data-hero="eyebrow"]',
      { opacity: 1, y: 0 },
      { duration: 0.7, delay: delay0, ease }
    );
    animate(
      '[data-hero="buttons"]',
      { opacity: 1, y: 0 },
      { duration: 0.7, delay: delay0 + s, ease }
    );
  }, [shouldReduceMotion, animate]);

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
      {/* HERO — brak motion.* w JSX → brak hydration mismatch → LCP-safe */}
      <HeroParallax
        imageSrc="/images/hero.webp"
        overlayClassName="absolute inset-0 bg-white/15"
      >
        {/*
          ref={scope} z useAnimate — zwykły div, nie motion.div.
          SSR i klient renderują identyczny HTML → brak hydration mismatch.
          Animacje uruchamiane imperatywnie przez useLayoutEffect + useEffect.
        */}
        <div ref={scope} className="flex flex-col items-center">
          <p
            data-hero="eyebrow"
            className="text-xs md:text-sm font-semibold uppercase tracking-[0.3em] text-brand-primary"
          >
            {tHero("eyebrow")}
          </p>

          {/*
            h1 — kandydat na element LCP. CAŁKOWICIE statyczny: zero transform,
            zero opacity animation. Zawsze opacity:1 od SSR. useLayoutEffect i
            useEffect NIE dotykają h1. Chrome rejestruje LCP przy FCP (~1.1s).
          */}
          <h1 className="mt-8 md:mt-10 text-5xl md:text-7xl lg:text-8xl font-light text-brand-primary tracking-tight leading-[1.05] font-[family-name:var(--font-heading)]">
            {tHero("title_main")}
          </h1>

          {/*
            Duch "Przyjemność." — DRUGI kandydat na element LCP (ten sam rozmiar
            5xl-8xl co h1). Też CAŁKOWICIE statyczny: opacity:0.3 od SSR, zero
            transform, zero animacji. Gdyby się ruszał, resetowałby zegar LCP.
            aria-hidden — czysto dekoracyjny.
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
        </div>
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
