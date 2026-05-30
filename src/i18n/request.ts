/**
 * next-intl request configuration (Faza 2 #46).
 *
 * Per-request loader dla messages JSON. Wywoływane przez Next.js przy każdym
 * server render — wczytuje plik `messages/{locale}.json` na podstawie locale
 * z URL (np. `/en/rezerwacja/...` → `messages/en.json`).
 *
 * Konfigurowane przez `next.config.ts`:
 *   const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');
 *
 * Plik jest **rozwiązywany przez plugin podczas budowy** — nie jest importowany
 * bezpośrednio w aplikacji. Stąd dziwna sygnatura `export default getRequestConfig(...)`.
 *
 * Powiązane:
 *   - `src/i18n/routing.ts` — definicja `routing.locales` + `defaultLocale`
 *   - `messages/pl.json` + `messages/en.json` — faktyczne tłumaczenia
 */

import { getRequestConfig } from "next-intl/server";
import { routing, type Locale } from "./routing";

export default getRequestConfig(async ({ requestLocale }) => {
  // requestLocale jest Promise<string|undefined> — async w Next.js 15.
  const requested = await requestLocale;

  // Bezpiecznie: gdy URL ma niepoznany locale (np. `/de/...` którego nie wspieramy),
  // fallback do defaultLocale. To zapobiega 500 dla losowych URL-i.
  //
  // Ręczna walidacja zamiast `hasLocale` z next-intl — funkcja `hasLocale`
  // została dodana dopiero w next-intl 3.22+, a `Array.includes` działa
  // w każdej wersji 3.x i jest semantycznie identyczne.
  const locale: Locale =
    requested && (routing.locales as readonly string[]).includes(requested)
      ? (requested as Locale)
      : routing.defaultLocale;

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
