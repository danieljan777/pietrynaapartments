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
   * optimizeCss (FAZA 13, 2026-05-31) — inline krytycznego CSS przez `critters`.
   *
   * ROOT CAUSE który to adresuje: po FAZIE 11 element LCP (logo) maluje się w SSR,
   * ale jego render delay SKACZE 1050↔1960ms. To NIE pobieranie (fetchpriority
   * działa) — paint jest GATOWANY przez render-blocking CSS (~190-410ms, 2 pliki
   * <link rel=stylesheet> w <head> blokują pierwszy paint). Dopóki CSS się nie
   * pobierze i sparsuje, przeglądarka nic nie maluje → FCP i render delay logo
   * czekają. `optimizeCss` każe Next.js wstrzyknąć krytyczny CSS INLINE w <head>
   * (przez critters), a resztę załadować nieblokująco → paint nie czeka na CSS.
   *
   * WYMAGA paczki `critters` — Next 15.5.15 robi `require('critters')` BEZ
   * try/catch (node_modules/next/dist/server/post-process.js:24). Bez niej build
   * HARD-CRASHUJE. Dlatego deploy MUSI najpierw: `npm i -D critters`.
   *
   * RYZYKO (dlatego wdrażane OSOBNO od FAZY 12, NIEzweryfikowane lokalnie —
   * critters nieobecny w sandboxie + next build killowany): critters bywa
   * kapryśny z Tailwind v4 (może błędnie uznać część CSS za nieużywaną i ją
   * pominąć w inline → FOUC / zniknięcie stylów na produkcji). PO DEPLOYU
   * KONIECZNIE obejrzeć stronę wizualnie (czy style są kompletne, brak migotania).
   *
   * ROLLBACK gdyby style się sypały: usunąć tę linię `experimental` → deploy.
   */
  experimental: {
    optimizeCss: true,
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
