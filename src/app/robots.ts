import type { MetadataRoute } from "next";

/**
 * robots.txt — Krok 6 audytu SEO.
 *
 * Disallow dla:
 *   - /api/             — endpoints API (Stripe, auth, formularze)
 *   - /konto/           — panel klienta (per-user data)
 *   - /rezerwacja/      — strony checkoutu (per-session data, noindex w meta)
 *   - /booking/         — EN wersja powyższego (z routing pathnames)
 *   - /reset-hasla/     — strony reset hasła (token-protected)
 *   - /logowanie        — strona logowania (noindex w meta, plus disallow)
 *   - /rejestracja      — strona rejestracji (noindex w meta, plus disallow)
 *   - /_next/           — Next.js internal assets (manifest, JS chunks)
 *
 * Strony mają już `robots: noindex` w metadata, ale twardy disallow chroni
 * dodatkowo przed niechcianymi SEO crawlerami (Ahrefs, SEMrush, Majestic)
 * które ignorują meta robots a respektują robots.txt.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/konto/",
          "/rezerwacja/",
          "/booking/",
          "/reset-hasla/",
          "/logowanie",
          "/rejestracja",
          "/_next/",
        ],
      },
    ],
    sitemap: "https://pietrynaapartments.pl/sitemap.xml",
    host: "https://pietrynaapartments.pl",
  };
}
