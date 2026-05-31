/**
 * next-intl routing configuration (Faza 2 + 5 #46).
 *
 * Strategia URL:
 *   - PL (default): bez prefiksu — `/`, `/rezerwacja/apartament-1`, `/o-nas`
 *   - EN: z prefiksem `/en/` + lokalizowane segmenty — `/en/`, `/en/booking/apartament-1`, `/en/about`
 *
 * `localePrefix: 'as-needed'` — najlepsze dla SEO polskiego rynku:
 *   - Polski Google indeksuje strony bez `/pl/` prefiksu (mniej clutteru w URL)
 *   - Międzynarodowy Google indeksuje wersję EN pod `/en/` z lokalnymi
 *     segmentami URL (`/en/booking/` zamiast `/en/rezerwacja/`) — clean SEO signal
 *
 * **Localized pathnames** (Faza 5 #46):
 *   Mapa polskich → angielskich segmentów URL. Każdy klucz to nazwa route
 *   w formacie next.js (`/segment` lub `/segment/[param]`).
 *
 *   Slug apartamentu (`[apartment]`) NIE jest tłumaczony — pozostaje
 *   `apartament-1` / `apartament-2` w obu locale, bo to identifier z
 *   Hostify (PMS) + URL z istniejących linków/reklam.
 *
 * Powiązane:
 *   - `src/i18n/request.ts` — getter messages per locale per request
 *   - `src/i18n/navigation.ts` — wrappery Link/redirect/usePathname/useRouter z localized pathnames
 *   - `src/middleware.ts` — Next.js middleware używające tego routing
 *   - `next.config.ts` — wrap przez createNextIntlPlugin('./src/i18n/request.ts')
 */

import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  /** Wszystkie obsługiwane języki. Kolejność = priorytet fallbacku. */
  locales: ["pl", "en"],

  /** Język domyślny — wyświetlany bez prefiksu URL. */
  defaultLocale: "pl",

  /**
   * 'as-needed': default locale BEZ prefiksu (`/`), inne Z prefiksem (`/en/`).
   * Alternatywy:
   *   - 'always': wszystkie z prefiksem (`/pl/`, `/en/`) — gdyby chciało się explicit
   *   - 'never':  zero prefiksów (locale w cookie) — słabszy SEO
   */
  localePrefix: "as-needed",

  /**
   * Auto-detekcja języka WYŁĄCZONA (2026-05-31).
   *
   * Domyślnie next-intl ma `localeDetection: true` → middleware czyta nagłówek
   * `Accept-Language` i przy wejściu na `/` przekierowuje gościa z angielską
   * przeglądarką na `/en`. SKUTEK UBOCZNY: crawler PageSpeed Insights / Lighthouse
   * wysyła `Accept-Language: en`, więc PSI ZAWSZE testował wersję `/en` zamiast
   * polskiej (głównej dla rynku PL).
   *
   * `false` = wejście na `/` ZAWSZE serwuje polską wersję (defaultLocale). Język
   * zmienia się WYŁĄCZNIE przez świadomy klik w przełącznik EN (next-intl zapisuje
   * wybór w cookie `NEXT_LOCALE`, więc po ręcznym wyborze EN jest pamiętany).
   *
   * Dlaczego to właściwe dla tej strony:
   *   - SEO: polski Google indeksuje `/` jako PL bez dwuznaczności (zero zależności
   *     od Accept-Language requestu bota).
   *   - Przewidywalność: każdy link do `/` (reklamy, wizytówki) ląduje na PL.
   *   - PSI testuje teraz wersję polską — tę, którą optymalizujemy.
   *   Kompromis: anglojęzyczny gość trafia najpierw na PL i sam przełącza na EN
   *   (akceptowalne — przełącznik jest w nagłówku, widoczny od pierwszej klatki SSR).
   */
  localeDetection: false,

  /**
   * Localized pathnames — Faza 5 #46.
   *
   * Lewa strona (klucz) to **internal route ID** używany przez `Link` z
   * `@/i18n/navigation`. Prawa strona to mapa locale → URL.
   *
   * Przykład użycia w komponencie:
   *   ```tsx
   *   import { Link } from "../i18n/navigation";
   *   <Link href="/oferta">Oferta</Link>
   *   ```
   *   Renderuje:
   *   - W locale PL: `<a href="/oferta">` (bez prefiksu)
   *   - W locale EN: `<a href="/en/offer">` (z prefiksem + lokalizowany segment)
   *
   * Aby przejść na inny locale tej samej strony, używamy
   * `usePathname()` z `@/i18n/navigation` + `<Link href={pathname} locale="en">`.
   */
  pathnames: {
    "/": "/",
    "/oferta": {
      pl: "/oferta",
      en: "/offer",
    },
    "/o-nas": {
      pl: "/o-nas",
      en: "/about",
    },
    "/kontakt": {
      pl: "/kontakt",
      en: "/contact",
    },
    "/regulamin": {
      pl: "/regulamin",
      en: "/terms",
    },
    "/polityka-prywatnosci": {
      pl: "/polityka-prywatnosci",
      en: "/privacy-policy",
    },
    "/polityka-cookies": {
      pl: "/polityka-cookies",
      en: "/cookie-policy",
    },
    /**
     * Slug apartamentu (`[apartment]`) zostaje identyczny w obu locale.
     * Powód: `apartament-1` i `apartament-2` to identyfikatory PMS (Hostify),
     * pojawiają się w istniejących linkach reklamowych, są stabilne.
     */
    "/[apartment]": "/[apartment]",
    "/rezerwacja/[apartment]": {
      pl: "/rezerwacja/[apartment]",
      en: "/booking/[apartment]",
    },
    "/rezerwacja/sukces": {
      pl: "/rezerwacja/sukces",
      en: "/booking/success",
    },

    /**
     * Auth pages — Voucher system #53 (Faza 3).
     *
     * **PL only** w tej fazie. EN dostanie tłumaczenia w kolejnej iteracji
     * (#54 + ports). Tymczasem wszystkie locales używają polskich URL —
     * dzięki temu `<Link href="/logowanie">` działa wszędzie.
     */
    "/logowanie": {
      pl: "/logowanie",
      en: "/logowanie",
    },
    "/rejestracja": {
      pl: "/rejestracja",
      en: "/rejestracja",
    },
    "/reset-hasla": {
      pl: "/reset-hasla",
      en: "/reset-hasla",
    },
    "/reset-hasla/[token]": {
      pl: "/reset-hasla/[token]",
      en: "/reset-hasla/[token]",
    },

    /**
     * Panel klienta — Voucher system #53 (Faza 4).
     */
    "/konto": {
      pl: "/konto",
      en: "/konto",
    },
    "/konto/rezerwacje": {
      pl: "/konto/rezerwacje",
      en: "/konto/rezerwacje",
    },
    "/konto/vouchery": {
      pl: "/konto/vouchery",
      en: "/konto/vouchery",
    },
    "/konto/ustawienia": {
      pl: "/konto/ustawienia",
      en: "/konto/ustawienia",
    },
  },
});

/** Eksportowany typ Locale używany w komponentach po stronie servera/klienta. */
export type Locale = (typeof routing.locales)[number];
