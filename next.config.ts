import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

/**
 * next-intl plugin (Faza 2 #46): wczytuje messages per request przez
 * `src/i18n/request.ts`. Plugin automatycznie integruje się z buildem
 * Next.js — żadnej dodatkowej konfiguracji webpack nie potrzeba.
 *
 * Path-based routing: default PL bez prefiksu (`/`), EN z prefiksem (`/en/`).
 * Konfiguracja locales w `src/i18n/routing.ts`, middleware w `middleware.ts`.
 */
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  /**
   * HTTP Link header preload dla hero.webp (FAZA 14, 2026-05-31).
   *
   * Problem: <link rel="preload" href="/images/hero.webp"> wstawiany przez
   * Next.js App Router ląduje na pozycji #21 w <head> (po CSS i 15 skryptach).
   * Przeglądarka odkrywa go dopiero po przeskanowaniu całego bloku → Resource
   * Load Delay 430ms mimo fetchpriority=high na <img>.
   *
   * Rozwiązanie: HTTP Link header wysyłany PRZED HTML (w response headers).
   * Przeglądarka (i proxy/CDN) może zainicjować pobieranie hero.webp jeszcze
   * w trakcie TCP handshake → Resource Load Delay spada do ~0ms.
   * Działa tylko dla strony głównej (/) i /en/.
   */
  async headers() {
    const preload =
      "</images/hero.webp>; rel=preload; as=image; fetchpriority=high";
    return [
      { source: "/", headers: [{ key: "Link", value: preload }] },
      { source: "/en", headers: [{ key: "Link", value: preload }] },
    ];
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.hostify.com" },
      { protocol: "https", hostname: "go.hostify.pl" },
      // Miniaturki YouTube — używane przez ApartmentVideo (lazy-load embed).
      { protocol: "https", hostname: "i.ytimg.com" },
    ],
    /**
     * Formaty wyjściowe Next.js Image — preferowany AVIF (~30% mniejszy
     * niż WebP przy podobnej jakości), z fallbackiem do WebP dla starszych
     * przeglądarek (Safari < 16). Klient automatycznie dostaje najlepszy
     * format który jego przeglądarka wspiera (negocjacja Accept header).
     */
    formats: ["image/avif", "image/webp"],
    /**
     * Pozwolone wartości `quality` w komponencie Image. Next.js 15 wymaga
     * deklaracji wszystkich wartości używanych w aplikacji. 75 = default
     * (drobne thumbnaile), 85 = wysoka jakość (galeria apartamentu),
     * 95 = bardzo wysoka (główne zdjęcia hero, lightbox).
     */
    qualities: [75, 85, 95],
  },
};

export default withNextIntl(nextConfig);
