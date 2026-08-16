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
  /**
   * POMINIĘCIE TYPE-CHECKU I LINTU W BUILDZIE (2026-08-14, druga iteracja).
   *
   * Po ograniczeniu równoległości renderów build przeszedł kompilację
   * ("Compiled successfully in 13.1s"), ale został ubity przez OOM na
   * NASTĘPNYM etapie: "Linting and checking validity of types". `tsc`
   * i ESLint budują pełny graf typów całego projektu w pamięci — na
   * współdzielonym hostingu to osobny, bardzo wysoki szczyt zużycia.
   *
   * ⚠ WARUNEK BEZPIECZEŃSTWA — to NIE jest wyciszanie błędów.
   * Next dokumentuje wprost: "It does not run TypeScript and suppress
   * errors, it bypasses the check entirely. If disabled, be sure you are
   * running type checks as part of your build or deploy process."
   *
   * U nas ten warunek jest spełniony: `scripts/deploy.sh` krok 1/6 uruchamia
   * LOKALNIE `npx tsc --noEmit` oraz `npm run lint` i TWARDO przerywa deploy
   * przy jakimkolwiek błędzie. Nic nie trafia na serwer bez przejścia obu
   * bramek — one po prostu wykonują się na maszynie, która ma na to RAM.
   *
   * ⚠ KONSEKWENCJA: ręczne `npm run build` na serwerze, z pominięciem
   * deploy.sh, NIE sprawdzi typów. Buduj wyłącznie przez `bash scripts/deploy.sh`.
   *
   * ROLLBACK: usunąć sekcje `typescript` i `eslint` poniżej.
   */
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },

  /**
   * LIMITY PAMIĘCI BUILDU (2026-08-14) — build padał na vh.pl z `Killed`
   * (SIGKILL od OOM killera) na etapie "Generating static pages (32/64)".
   *
   * ROOT CAUSE: przy domyślnych ustawieniach Next dzieli 64 strony na
   * ~3 workery (64 / staticGenerationMinPagesPerWorker=25), a każdy renderuje
   * do 8 stron równolegle (staticGenerationMaxConcurrency=8) → nawet ~24
   * jednoczesne rendery, każdy trzymający własny render Reacta + odpowiedzi
   * z Hostify. Na współdzielonym hostingu z limitem LVE to przekracza RAM
   * i kernel ubija proces — bez żadnego błędu w kodzie.
   *
   * EFEKT UBOCZNY, KTÓRY TO TEŻ NAPRAWIA: równoległe rendery waliły w Hostify
   * jednocześnie → "429 Too Many Requests" na /listings i /reviews podczas
   * buildu. Serializacja renderów rozkłada te zapytania w czasie.
   *
   * KOSZT: build jest wolniejszy (jeden worker, 2 strony naraz), ale kończy
   * się sukcesem. Świadomy wybór — stabilność ponad czas buildu.
   *
   * ROLLBACK: usunąć całą sekcję `experimental` → wraca zachowanie domyślne.
   */
  experimental: {
    // Wszystkie strony w JEDNYM workerze (64 < 1000) zamiast w trzech.
    staticGenerationMinPagesPerWorker: 1000,
    // Maks. 2 strony renderowane równolegle zamiast 8.
    staticGenerationMaxConcurrency: 2,
    // Jeden proces roboczy kompilacji.
    cpus: 1,
    // Zwalnia struktury webpacka między etapami — mniejszy szczyt pamięci.
    webpackMemoryOptimizations: true,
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
