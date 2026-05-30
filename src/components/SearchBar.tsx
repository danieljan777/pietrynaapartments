"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import type { DateRange } from "react-day-picker";
import { Search, Users, Loader2 } from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { HeroDateRangePicker } from "../components/HeroDateRangePicker";
import { getPathname } from "../i18n/navigation";
import type { Locale } from "../i18n/routing";

export interface SearchBarSubmitData {
  /** Data zameldowania w formacie YYYY-MM-DD (lokalna). Pusty string gdy brak. */
  checkIn: string;
  /** Data wymeldowania w formacie YYYY-MM-DD (lokalna). Pusty string gdy brak. */
  checkOut: string;
  /** Liczba gości jako string (zachowane dla zgodności z istniejącym API). */
  guests: string;
}

interface SearchBarProps {
  /**
   * Opcjonalny callback wywoływany po submit formularza.
   *
   * - Gdy podany: SearchBar przekazuje wybrane wartości i NIE nawiguje sam.
   *   Używane np. na stronie głównej (`HomeHeroWithSearch`), żeby pokazać
   *   wyniki wyszukiwania inline bez przeładowania strony.
   * - Gdy NIE podany: SearchBar zachowuje się jak dotąd — przekierowuje
   *   na `/apartament-1` z parametrami `?checkin=...&checkout=...&guests=...`.
   *   Backward-compat dla każdego innego użycia komponentu.
   */
  onSubmit?: (data: SearchBarSubmitData) => void;
  /**
   * Czy aktualnie trwa wyszukiwanie — wyłącza przycisk submit i zamienia
   * ikonę lupki na spinner. Sterowane przez parent (np. po fetch do API).
   */
  loading?: boolean;
}

/**
 * Formatuj datę do YYYY-MM-DD w lokalnej strefie czasowej.
 *
 * NIE używamy `toISOString().slice(0,10)` — daje datę w UTC, co dla
 * Polski (CET/CEST = UTC+1/+2) przy wyborze "1 maja" zwracałoby
 * "2026-04-30". Patrz: BookingWidget.tsx fmtDate, ten sam pattern.
 */
function fmtDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * SearchBar w hero sekcji strony głównej.
 *
 * Używa `HeroDateRangePicker` — eleganckiego popover-DayPickera spójnego
 * wizualnie z BookingWidget na stronach apartamentów.
 *
 * Po Fazie 5C.5 #46 — namespace `search` w messages/{pl,en}.json. ICU plural
 * format dla "gości"/"guests" w `apartment_card.guests`. Linki budujemy
 * przez `getPathname` z `@/i18n/navigation` żeby działały w obu locale.
 */
export function SearchBar({ onSubmit, loading = false }: SearchBarProps = {}) {
  const router = useRouter();
  const locale = useLocale() as Locale;
  const t = useTranslations("search");
  const tCard = useTranslations("apartment_card");
  const [range, setRange] = useState<DateRange | undefined>(undefined);
  const [guests, setGuests] = useState("2");

  const guestsId = useId();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    const checkIn = range?.from ? fmtDateLocal(range.from) : "";
    const checkOut = range?.to ? fmtDateLocal(range.to) : "";

    if (onSubmit) {
      onSubmit({ checkIn, checkOut, guests });
      return;
    }

    // Fallback (zachowanie dotychczasowe): nawigacja na apartament-1 z params.
    // Lokalizowany URL przez `getPathname` — `/apartament-1` PL vs `/en/apartament-1` EN.
    const params = new URLSearchParams();
    if (checkIn) params.set("checkin", checkIn);
    if (checkOut) params.set("checkout", checkOut);
    if (guests) params.set("guests", guests);
    const qs = params.toString();

    const apartmentPath = getPathname({
      href: { pathname: "/[apartment]", params: { apartment: "apartament-1" } },
      locale,
    });
    router.push(qs ? `${apartmentPath}?${qs}` : apartmentPath);
  };

  return (
    <form
      onSubmit={handleSearch}
      role="search"
      aria-label={t("bar_aria_label")}
      className="flex flex-col md:flex-row items-stretch md:items-center gap-3 md:gap-0 rounded-xl bg-white shadow-lg border border-brand-border p-3 md:p-2 w-full max-w-3xl"
    >
      {/* Date range picker — popover z DayPickerem, spójny z BookingWidget */}
      <HeroDateRangePicker range={range} onRangeChange={setRange} />

      {/* Goście */}
      <div className="flex-1 px-4 py-2">
        <label
          htmlFor={guestsId}
          className="block text-[10px] font-semibold uppercase tracking-wider text-neutral-400 mb-1"
        >
          {t("guests_label")}
        </label>
        <div className="flex items-center gap-2">
          <Users size={16} className="text-brand-accent" aria-hidden="true" />
          <select
            id={guestsId}
            value={guests}
            onChange={(e) => setGuests(e.target.value)}
            className="w-full text-sm text-neutral-700 bg-transparent outline-none cursor-pointer"
          >
            {/*
              Maks 3 gości w wyszukiwarce na stronie głównej.
              BookingWidget na stronie apartamentu używa `apartment.maxGuests`
              z Hostify (per-apartament) — to dwie niezależne wartości.
              ICU plural format z `apartment_card.guests` — PL "{count} gości",
              EN "{count, plural, =1 {1 guest} other {# guests}}".
            */}
            {[1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {tCard("guests", { count: n })}
              </option>
            ))}
          </select>
        </div>
      </div>

      <button
        type="submit"
        disabled={loading}
        className={`flex items-center justify-center gap-2 rounded-lg px-8 py-3 text-sm font-medium text-white transition-all md:rounded-r-lg md:rounded-l-none ${
          loading
            ? "bg-neutral-400 cursor-wait"
            : "bg-brand-accent hover:bg-brand-accent-hover"
        }`}
      >
        {loading ? (
          <Loader2 size={18} className="animate-spin" aria-hidden="true" />
        ) : (
          <Search size={18} aria-hidden="true" />
        )}
        <span>{loading ? t("button_searching") : t("button_search")}</span>
      </button>
    </form>
  );
}
