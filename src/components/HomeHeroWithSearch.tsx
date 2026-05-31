"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations, useLocale } from "next-intl";
import { SearchBar, type SearchBarSubmitData } from "../components/SearchBar";
import {
  SearchResults,
  type SearchResultsData,
} from "../components/SearchResults";
import { RevealOnScroll } from "../components/RevealOnScroll";
import { getPathname } from "../i18n/navigation";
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
 * Sekcja "Sprawdź dostępność" strony głównej — interaktywna wyszukiwarka.
 *
 * ─── PO FAZA 9 ────────────────────────────────────────────────────────────
 *
 * Hero (HeroParallax + h1 + duch + animacja eyebrow/buttons) został wydzielony
 * do `HomeHero.tsx` (Server Component) + `HeroIntroAnimation.tsx` (cienki klient),
 * żeby powłoka hero — zwłaszcza zdjęcie tła = element LCP — malowała się jako
 * czysty SSR HTML przy FCP, BEZ czekania na hydratację bundla JS. Wcześniej cały
 * hero siedział w tym komponencie ("use client"), przez co LCP miał render delay
 * 2070ms (paint czekał na React, mimo że bajty obrazu były pobrane w ~250ms).
 *
 * Ten komponent zostaje klientem, bo wyszukiwarka wymaga state/router/fetch —
 * ale jest PONIŻEJ folda, więc jego opóźniona hydratacja nie wpływa na LCP.
 * Renderowany w page.tsx zaraz po <HomeHero />.
 *
 * `home_hero` i `search` w messages/{pl,en}.json.
 */
export function HomeHeroWithSearch() {
  const router = useRouter();
  const locale = useLocale() as Locale;
  const tSearch = useTranslations("search");
  const [results, setResults] = useState<SearchResultsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      {/* SEKCJA "SPRAWDŹ DOSTĘPNOŚĆ" — pod hero, z SearchBarem.
          id="hero-search" — Header.handleReserveClick scrolluje w to miejsce. */}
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
