/**
 * SEO helpers dla lokalizowanych stron (Faza 5F #46).
 *
 * Buduje obiekty `alternates` per route — `canonical` (URL bieżącego locale)
 * + `languages` (hreflang dla wszystkich locale + `x-default` = PL).
 *
 * Użycie w `generateMetadata`:
 *   ```ts
 *   import { getAlternates } from "../i18n/seo";
 *
 *   return {
 *     title: t("meta_title"),
 *     description: t("meta_description"),
 *     alternates: getAlternates({ href: "/oferta", locale }),
 *   };
 *   ```
 *
 * Dla route'ów z dynamic params (np. `/[apartment]`) przekaż obiekt
 * `{ pathname, params }`:
 *   ```ts
 *   alternates: getAlternates({
 *     href: { pathname: "/[apartment]", params: { apartment: slug } },
 *     locale,
 *   }),
 *   ```
 *
 * **Hreflang semantyka:**
 *   - `pl` → wersja polska (canonical bez prefiksu)
 *   - `en` → wersja angielska (z `/en/` prefiksem + lokalizowanym segmentem)
 *   - `x-default` → PL (dla nieobsługiwanych locale Google używa default)
 *
 * Google Search Console rekomenduje `x-default` dla witryn z PL jako głównym
 * rynkiem — nasz przypadek (operator z siedzibą w PL, większość gości polska).
 */

import { routing, type Locale } from "./routing";
import { getPathname } from "./navigation";

const BASE_URL = "https://pietrynaapartments.pl";

type Pathname = Parameters<typeof getPathname>[0]["href"];

interface AlternatesInput {
  /** Internal pathname (taki sam jak w `<Link href={...}>`). */
  href: Pathname;
  /** Aktualny locale strony — używany dla `canonical`. */
  locale: Locale;
}

interface AlternatesOutput {
  canonical: string;
  languages: Record<string, string>;
}

/**
 * Buduje `alternates` obiekt z `canonical` + `languages` (hreflang).
 *
 * - `canonical` to URL bieżącego locale (np. EN → `/en/offer`, PL → `/oferta`).
 * - `languages.pl` i `languages.en` to URL-e wersji językowych.
 * - `languages.x-default` zawsze wskazuje na PL (default locale + polski rynek).
 */
export function getAlternates({
  href,
  locale,
}: AlternatesInput): AlternatesOutput {
  // Buduje per-locale path przez `getPathname` z routing.ts — używa
  // `pathnames` mapping (np. `/oferta` PL → `/en/offer` EN).
  const languages: Record<string, string> = {};
  for (const loc of routing.locales) {
    const path = getPathname({ href, locale: loc });
    languages[loc] = `${BASE_URL}${path}`;
  }

  // x-default → PL (polski rynek główny, default locale w routing)
  languages["x-default"] = languages[routing.defaultLocale];

  return {
    canonical: `${BASE_URL}${getPathname({ href, locale })}`,
    languages,
  };
}

/**
 * Inteligentne truncate dla meta description.
 *
 * Problem: `apartment.description.slice(0, 160)` może ciąć w środku słowa
 * lub zdania ("Luksusowy apartament z saun"), co wygląda tanio w SERP.
 *
 * Rozwiązanie:
 *   1. Sklejamy whitespace (\n\n z Hostify → spacje)
 *   2. Tniemy do `max` znaków
 *   3. Cofamy do ostatniej spacji jeśli jest blisko końca (>max-30 chars)
 *   4. Dodajemy "…" (single char ellipsis, Google preferowane)
 *
 * Krok 13 audytu SEO. Używany w `generateMetadata` dla `[apartment]/page.tsx`.
 */
export function trimDesc(s: string, max = 158): string {
  const flat = s.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const sliced = flat.slice(0, max);
  const lastSpace = sliced.lastIndexOf(" ");
  return (lastSpace > max - 30 ? sliced.slice(0, lastSpace) : sliced) + "…";
}

/**
 * Truncate dla meta title (nazwy apartamentów z Hostify potrafią mieć
 * 70+ znaków, np. "Pietryna Apartments - Private Sauna & Jacuzzi - Centrum,
 * Piotrkowska 103A" — Google obcina ~58 znaków).
 *
 * Krok 13 audytu SEO.
 */
export function trimTitle(name: string, max = 35): string {
  if (name.length <= max) return name;
  const sliced = name.slice(0, max);
  const lastSpace = sliced.lastIndexOf(" ");
  return (lastSpace > max - 12 ? sliced.slice(0, lastSpace) : sliced) + "…";
}
