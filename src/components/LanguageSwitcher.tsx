"use client";

import { useTranslations, useLocale } from "next-intl";
import { useParams } from "next/navigation";
import { usePathname, useRouter } from "../i18n/navigation";
import type { Locale } from "../i18n/routing";

/**
 * LanguageSwitcher — toggle PL/EN z flagami inline SVG (Faza 5 #46).
 *
 * UX:
 *   - Pokazuje 2 flagi (PL, UK) obok siebie
 *   - Aktywny język ma pełną opacity + ring brand-accent, drugi semi-transparent
 *   - Klik na drugą flagę → nawigacja na ten sam path w drugim locale
 *
 * Routing logic — oficjalny pattern next-intl dla switchera:
 *   - `usePathname()` zwraca **canonical internal pathname** (zawsze polskie
 *     klucze jak `/oferta`, nawet jeśli URL to `/en/offer`).
 *   - `useParams()` z `next/navigation` zwraca params dynamicznej route'y.
 *   - `router.replace({pathname, params}, {locale})` mapuje internal pathname
 *     + params na lokalizowany URL przez `pathnames` w routing.ts.
 *
 * Dlaczego `@ts-expect-error` przy router.replace:
 *   TypeScript NIE potrafi udowodnić w czasie kompilacji że `pathname` i `params`
 *   zawsze są spójne (np. że gdy pathname === "/[apartment]", to params zawiera
 *   `apartment` jako klucz). W runtime są zawsze spójne (bo to dane z bieżącej
 *   route'y), ale type system tego nie wie. Oficjalna rekomendacja z next-intl
 *   docs: https://next-intl.dev/docs/routing/navigation#userouter
 *
 * Accessibility:
 *   - Buttony zamiast linków (bo router.replace to akcja, nie nawigacja URL)
 *   - aria-label per język + aria-current dla aktywnego
 *   - Klawiaturowa nawigacja (Tab + Enter/Space)
 *
 * Wzorce flag (SVG inline, self-contained):
 *   - PL: prostokąt biało-czerwony (poziomy podział), oficjalne proporcje 5:8
 *   - UK: Union Jack uproszczony — niebieskie tło, biały+czerwony krzyż diagonal,
 *     biały+czerwony krzyż horizontal/vertical (St. George). Pełen Union Jack
 *     to 30+ linii path-ów; ta wersja jest rozpoznawalna w rozmiarze 20-28px.
 */
export function LanguageSwitcher() {
  const t = useTranslations("language_switcher");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();

  function switchTo(targetLocale: Locale) {
    if (targetLocale === locale) return;
    // @ts-expect-error — pathname (np. "/[apartment]") może wymagać params.
    // TypeScript nie udowadnia korelacji pathname↔params w czasie kompilacji,
    // ale w runtime są zawsze spójne (oba z bieżącej route'y).
    router.replace({ pathname, params }, { locale: targetLocale });
  }

  return (
    <div
      role="group"
      aria-label={t("aria_label")}
      className="flex items-center gap-1.5"
    >
      {/* PL flag */}
      <button
        type="button"
        onClick={() => switchTo("pl")}
        aria-label={t("pl_label")}
        aria-current={locale === "pl" ? "page" : undefined}
        className={`relative inline-flex h-5 w-7 overflow-hidden rounded-sm shadow-sm transition-all hover:scale-110 ${
          locale === "pl"
            ? "ring-2 ring-brand-accent ring-offset-1 opacity-100"
            : "opacity-50 hover:opacity-100 cursor-pointer"
        }`}
      >
        <PolandFlag />
        <span className="sr-only">{t("pl_label")}</span>
      </button>

      {/* UK flag */}
      <button
        type="button"
        onClick={() => switchTo("en")}
        aria-label={t("en_label")}
        aria-current={locale === "en" ? "page" : undefined}
        className={`relative inline-flex h-5 w-7 overflow-hidden rounded-sm shadow-sm transition-all hover:scale-110 ${
          locale === "en"
            ? "ring-2 ring-brand-accent ring-offset-1 opacity-100"
            : "opacity-50 hover:opacity-100 cursor-pointer"
        }`}
      >
        <UnitedKingdomFlag />
        <span className="sr-only">{t("en_label")}</span>
      </button>
    </div>
  );
}

/**
 * Flaga Polski — oficjalne proporcje 5:8, biały (#ffffff) nad czerwonym
 * (#dc143c — przybliżenie oficjalnej barwy Pantone 186 C).
 */
function PolandFlag() {
  return (
    <svg
      viewBox="0 0 8 5"
      preserveAspectRatio="none"
      className="h-full w-full"
      aria-hidden="true"
    >
      <rect width="8" height="2.5" fill="#ffffff" />
      <rect y="2.5" width="8" height="2.5" fill="#dc143c" />
    </svg>
  );
}

/**
 * Flaga Wielkiej Brytanii (Union Jack) — uproszczona wersja zachowująca
 * rozpoznawalność w rozmiarze 20-28px. Oficjalne proporcje 1:2.
 *
 * Składowe:
 *   1. Tło niebieskie (#012169 — Pantone 280)
 *   2. Krzyż diagonal biały (linie z rogu w róg, szeroki)
 *   3. Krzyż diagonal czerwony (cienki, na białym tle — St. Patrick)
 *   4. Krzyż horizontal/vertical biały (szeroka ramka — St. George)
 *   5. Krzyż horizontal/vertical czerwony (St. George — center)
 */
function UnitedKingdomFlag() {
  return (
    <svg
      viewBox="0 0 60 30"
      preserveAspectRatio="none"
      className="h-full w-full"
      aria-hidden="true"
    >
      <rect width="60" height="30" fill="#012169" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#ffffff" strokeWidth="6" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#c8102e" strokeWidth="2" />
      <path d="M30,0 V30 M0,15 H60" stroke="#ffffff" strokeWidth="10" />
      <path d="M30,0 V30 M0,15 H60" stroke="#c8102e" strokeWidth="6" />
    </svg>
  );
}
