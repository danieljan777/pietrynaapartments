/**
 * Next.js middleware — next-intl routing (Faza 2 #46).
 *
 * **WAŻNE**: lokalizacja pliku to `src/middleware.ts` — Next.js wymaga aby
 * middleware znajdował się na tym samym poziomie co katalog `app/` lub `pages/`.
 * Ponieważ używamy konwencji `src/app/`, middleware MUSI być w `src/`.
 * Plik w roocie projektu (`/middleware.ts`) Next.js IGNORUJE → 404 dla `/`.
 *
 * Middleware uruchamia się przed KAŻDYM matchującym requestem i:
 *   - Wykrywa locale z URL (`/en/...` → `en`, `/...` → `pl` jako default)
 *   - Przepisuje wewnętrznie `/` na `/pl` (bez zmiany URL w pasku adresu)
 *   - Redirectuje `/pl/...` → `/...` (default locale bez prefiksu w `as-needed`)
 *   - Ustawia request headers z locale dla layout/page do odczytania
 *
 * Konfiguracja w `src/i18n/routing.ts` (locales, defaultLocale, localePrefix).
 *
 * Matcher poniżej WYKLUCZA z middleware:
 *   - /api/*           — API routes (Stripe webhook, Hostify proxy itd.)
 *   - /_next/*         — Next.js statics (chunks, images, fonts)
 *   - /_vercel/*       — Vercel internals (na vh.pl niepotrzebne ale dla portability)
 *   - sitemap.xml, robots.txt — SEO files (globalne, nie per-locale)
 *   - opengraph-image, twitter-image, favicon, manifest — meta files
 *   - .*\\..*          — jakiekolwiek pliki z rozszerzeniem (np. /images/logo.png)
 *
 * Wszystko inne (strony) idzie przez middleware → locale detection.
 */

import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

export default createMiddleware(routing);

export const config = {
  matcher: [
    "/((?!api|_next|_vercel|sitemap.xml|robots.txt|opengraph-image|twitter-image|favicon|manifest|.*\\..*).*)",
  ],
};
