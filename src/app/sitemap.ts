import type { MetadataRoute } from "next";
import { routing } from "../i18n/routing";
import { getPathname } from "../i18n/navigation";

/**
 * Sitemap XML — wyklucza strony transakcyjne (`/rezerwacja/*`),
 * stronę 404, error i loading. Każdy URL ma dwie wersje językowe
 * (PL i EN) z lokalizowanymi pathnames.
 *
 * Po Fazie 5F #46 — pełna lokalizacja sitemap:
 *   - PL: `/oferta`, `/o-nas`, `/regulamin`, ...
 *   - EN: `/en/offer`, `/en/about`, `/en/terms`, ...
 * Plus `alternates.languages` per URL — Google używa tego do
 * cross-language sitemap (zamiast `<xhtml:link>` w XML namespace).
 */

type Pathname = Parameters<typeof getPathname>[0]["href"];

interface RouteSpec {
  /** Internal pathname używany przez `getPathname`. */
  href: Pathname;
  /** Częstotliwość odświeżania dla Googlebot. */
  changeFrequency: "weekly" | "monthly" | "yearly";
  /** Priorytet 0.0-1.0 — względna ważność wśród naszych URL-i. */
  priority: number;
  /** Data ostatniej znaczącej edycji content (Krok 16 audytu SEO).
   *  Stała data zamiast `new Date()` — Google traktuje "wszystko zmienione
   *  teraz" jako spam i ignoruje sygnał lastModified. */
  lastModified: Date;
}

const BASE_URL = "https://pietrynaapartments.pl";

// Data ostatniej znaczącej edycji content statycznego (regulamin, polityki,
// strony marketingowe). Aktualizuj gdy edytujesz tę treść. Google użyje
// jako wiarygodny sygnał świeżości.
const STATIC_CONTENT_LAST_MODIFIED = new Date("2026-05-24");

// Strona główna i apartamenty — ceny/dostępność zmieniają się często,
// więc bieżąca data jest sensowna (raz dziennie).
const DYNAMIC_LAST_MODIFIED = new Date();

const ROUTES: RouteSpec[] = [
  // Strony "wartościowe" — wysoki priorytet, weekly (Hostify aktualizacje)
  {
    href: "/",
    changeFrequency: "weekly",
    priority: 1.0,
    lastModified: DYNAMIC_LAST_MODIFIED,
  },
  {
    href: { pathname: "/[apartment]", params: { apartment: "apartament-1" } },
    changeFrequency: "weekly",
    priority: 0.9,
    lastModified: DYNAMIC_LAST_MODIFIED,
  },
  {
    href: { pathname: "/[apartment]", params: { apartment: "apartament-2" } },
    changeFrequency: "weekly",
    priority: 0.9,
    lastModified: DYNAMIC_LAST_MODIFIED,
  },
  {
    href: "/oferta",
    changeFrequency: "monthly",
    priority: 0.8,
    lastModified: STATIC_CONTENT_LAST_MODIFIED,
  },
  {
    href: "/o-nas",
    changeFrequency: "monthly",
    priority: 0.7,
    lastModified: STATIC_CONTENT_LAST_MODIFIED,
  },
  {
    href: "/kontakt",
    changeFrequency: "monthly",
    priority: 0.8,
    lastModified: STATIC_CONTENT_LAST_MODIFIED,
  },
  // Strony prawne — niski priorytet, rzadko się zmieniają
  {
    href: "/polityka-prywatnosci",
    changeFrequency: "yearly",
    priority: 0.3,
    lastModified: STATIC_CONTENT_LAST_MODIFIED,
  },
  {
    href: "/polityka-cookies",
    changeFrequency: "yearly",
    priority: 0.3,
    lastModified: STATIC_CONTENT_LAST_MODIFIED,
  },
  {
    href: "/regulamin",
    changeFrequency: "yearly",
    priority: 0.3,
    lastModified: STATIC_CONTENT_LAST_MODIFIED,
  },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return ROUTES.flatMap((route) => {
    // Per-locale entry: każdy locale ma osobny URL + alternates dla obu.
    // Google rekomenduje umieszczanie WSZYSTKICH wersji językowych z URL-i
    // alternatywnych — bot wie wtedy które wersje istnieją.
    const languages: Record<string, string> = {};
    for (const loc of routing.locales) {
      languages[loc] = `${BASE_URL}${getPathname({ href: route.href, locale: loc })}`;
    }
    languages["x-default"] = languages[routing.defaultLocale];

    return routing.locales.map((loc) => ({
      url: `${BASE_URL}${getPathname({ href: route.href, locale: loc })}`,
      lastModified: route.lastModified,
      changeFrequency: route.changeFrequency,
      priority: route.priority,
      alternates: { languages },
    }));
  });
}
