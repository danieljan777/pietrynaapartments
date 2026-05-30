"use client";

import { Phone, AlertCircle, CalendarCheck, ArrowRight } from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { ApartmentCard } from "../components/ApartmentCard";
import { CONTACT } from "../data/contact";
import { getPathname } from "../i18n/navigation";
import type { Listing } from "../lib/hostify";
import type { Locale } from "../i18n/routing";

export interface SearchSuggestion {
  listing: Listing;
  checkin: string;
  checkout: string;
}

export interface SearchResultsData {
  available: Listing[];
  /**
   * Sugerowany najbliższy wolny termin tej samej długości — wypełniany przez
   * API gdy `available.length === 0`. Może zawierać 1 lub 2 sugestie:
   * jeśli oba apartamenty są wolne w tym samym najwcześniejszym terminie,
   * obie pojawią się tutaj; w przeciwnym razie tylko ta najwcześniejsza.
   */
  suggestions?: SearchSuggestion[];
  requested: {
    checkin: string;
    checkout: string;
    guests: number;
    nights: number;
  };
}

interface SearchResultsProps {
  results: SearchResultsData;
}

/**
 * Formatuje datę YYYY-MM-DD do lokalnej formy ("1 maja 2026" / "1 May 2026").
 * Po Fazie 5C.5 #46 — dynamic locale BCP-47.
 */
function fmtDate(iso: string, locale: string): string {
  const d = new Date(iso + "T00:00:00");
  const tag = locale === "en" ? "en-GB" : "pl-PL";
  return d.toLocaleDateString(tag, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * Sekcja wyników wyszukiwania, renderowana inline pod search barem
 * w hero strony głównej.
 *
 * Po Fazie 5C.5 #46 — namespace `search_results` z ICU plural format
 * dla `nights`/`guests` (PL: noc/noce/nocy, EN: night/nights).
 *
 * Cztery stany:
 *   - 0 dostępnych + brak sugestii → "brak dostępności" + telefon
 *   - 0 dostępnych + sugestie → "brak w tym terminie" + osobna sekcja sugestii
 *   - 1 dostępny → komponent nie renderowany (parent robi auto-redirect)
 *   - 2+ dostępnych → siatka kart apartamentów z linkParams
 */
export function SearchResults({ results }: SearchResultsProps) {
  const t = useTranslations("search_results");
  const locale = useLocale();
  const { available, suggestions = [], requested } = results;
  const { checkin, checkout, guests, nights } = requested;

  // ICU summary format — daty + plural nights + plural guests w jednym kluczu.
  const summaryText = t("summary", {
    checkinDate: fmtDate(checkin, locale),
    checkoutDate: fmtDate(checkout, locale),
    nights,
    guests,
  });

  // ── 0 dostępnych ─────────────────────────────────────────────
  if (available.length === 0) {
    return (
      <section
        id="search-results"
        aria-labelledby="search-no-results-heading"
        className="bg-brand-light border-y border-brand-border"
      >
        <div className="mx-auto max-w-3xl px-6 py-12 lg:px-8 text-center">
          <AlertCircle
            size={36}
            className="mx-auto text-brand-accent mb-4"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <h2
            id="search-no-results-heading"
            className="text-2xl md:text-3xl text-brand-primary"
          >
            {t("no_results_title")}
          </h2>
          <p className="mt-3 text-neutral-500">
            {t.rich("no_results_message", {
              summary: summaryText,
              strong: (chunks) => <strong>{chunks}</strong>,
            })}
          </p>

          {/* ── Sugestie najbliższego wolnego terminu ──────────── */}
          {suggestions.length > 0 ? (
            <SuggestionsBlock suggestions={suggestions} guests={guests} />
          ) : (
            <>
              <p className="mt-4 text-sm text-neutral-500">
                {t("no_window_message")}
              </p>
              <a
                href={`tel:${CONTACT.phone}`}
                className="mt-6 inline-flex items-center gap-2 rounded-sm bg-brand-accent px-8 py-3 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
              >
                <Phone size={16} aria-hidden="true" />
                {t("call_button", { phone: CONTACT.phoneFormatted })}
              </a>
            </>
          )}
        </div>
      </section>
    );
  }

  // ── 2+ dostępnych — siatka kart ──────────────────────────────
  // (Przypadek 1 dostępny obsłużony przez auto-redirect w parent komponencie.)
  const linkParams = new URLSearchParams({
    checkin,
    checkout,
    guests: String(guests),
  }).toString();

  return (
    <section
      id="search-results"
      aria-labelledby="search-results-heading"
      className="bg-brand-light border-y border-brand-border"
    >
      <div className="mx-auto max-w-7xl px-6 py-14 lg:px-8">
        <div className="text-center mb-10">
          <h2
            id="search-results-heading"
            className="text-2xl md:text-3xl text-brand-primary"
          >
            {t("available_title")}
          </h2>
          <p className="mt-3 text-sm text-neutral-500">{summaryText}</p>
        </div>
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 max-w-4xl mx-auto">
          {available.map((apt) => (
            <ApartmentCard
              key={apt.id}
              apartment={apt}
              linkParams={linkParams}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

/**
 * Blok sugestii pokazywany pod komunikatem "brak dostępności".
 *
 * Każda sugestia ma własną kartę z nazwą apartamentu, sugerowanymi datami
 * w lokalnym formacie, oraz linkiem do strony apartamentu z pre-fillowanymi
 * datami przez query params (BookingWidget je zaznacza w kalendarzu).
 *
 * Wizualnie blok jest WYRAŹNIE wyróżniony — biała kartonowa ramka z
 * akcentowanym obramowaniem, cieniem i eyebrow-labelem "SUGERUJEMY".
 */
function SuggestionsBlock({
  suggestions,
  guests,
}: {
  suggestions: SearchSuggestion[];
  guests: number;
}) {
  const t = useTranslations("search_results");
  const locale = useLocale() as Locale;

  // Wszystkie sugestie mają TĘ SAMĄ datę check-in (filtrowane po stronie API).
  const first = suggestions[0];
  const sameRangeNights = Math.round(
    (new Date(first.checkout + "T00:00:00").getTime() -
      new Date(first.checkin + "T00:00:00").getTime()) /
      (1000 * 60 * 60 * 24)
  );

  // Adaptacyjna siatka — 1 sugestia pełna szerokość, 2+ w 2 kolumnach.
  const gridClasses =
    suggestions.length === 1
      ? "mt-7 grid grid-cols-1 gap-3 max-w-md mx-auto list-none m-0 p-0"
      : "mt-7 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl mx-auto list-none m-0 p-0";

  return (
    <div className="mt-10 rounded-xl bg-white border-2 border-brand-accent shadow-lg p-6 md:p-8 max-w-3xl mx-auto text-center">
      <div className="flex items-center justify-center gap-2 mb-3">
        <CalendarCheck
          size={18}
          className="text-brand-accent"
          strokeWidth={2}
          aria-hidden="true"
        />
        <span className="text-xs font-semibold uppercase tracking-[0.15em] text-brand-accent">
          {t("suggest_eyebrow")}
        </span>
      </div>

      <h3 className="text-xl md:text-2xl text-brand-primary font-medium">
        {t("suggest_title")}
      </h3>

      <p className="mt-3 text-base md:text-lg text-neutral-700">
        <strong className="text-brand-primary">
          {fmtDate(first.checkin, locale)}
        </strong>
        {" – "}
        <strong className="text-brand-primary">
          {fmtDate(first.checkout, locale)}
        </strong>
      </p>
      <p className="mt-1 text-sm text-neutral-500">
        {sameRangeNights}{" "}
        {t("nights_plural", { count: sameRangeNights })}
      </p>

      <ul className={gridClasses}>
        {suggestions.map((s) => {
          const params = new URLSearchParams({
            checkin: s.checkin,
            checkout: s.checkout,
            guests: String(guests),
          }).toString();
          // Lokalizowany URL — `/apartament-1` PL vs `/en/apartament-1` EN.
          const apartmentPath = getPathname({
            href: {
              pathname: "/[apartment]",
              params: { apartment: s.listing.slug },
            },
            locale,
          });
          return (
            <li key={s.listing.id}>
              <a
                href={`${apartmentPath}?${params}`}
                className="group flex items-center justify-between gap-3 rounded-lg border-2 border-brand-border bg-brand-light px-5 py-4 transition-all hover:border-brand-accent hover:bg-brand-accent hover:shadow-md"
              >
                <span className="text-left">
                  <span className="block text-sm font-medium text-brand-primary group-hover:text-white transition-colors">
                    {s.listing.name}
                  </span>
                  <span className="block text-xs text-neutral-500 mt-0.5 group-hover:text-white/85 transition-colors">
                    {t("suggest_price_per_night", {
                      price: s.listing.basePrice,
                      currency: s.listing.currency,
                    })}
                  </span>
                </span>
                <ArrowRight
                  size={18}
                  className="text-brand-accent flex-shrink-0 transition-all group-hover:text-white group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </a>
            </li>
          );
        })}
      </ul>

      <p className="mt-6 text-xs text-neutral-400">{t("suggest_footer")}</p>
    </div>
  );
}
