import { getTranslations } from "next-intl/server";
import Image from "next/image";
import { Link } from "../i18n/navigation";
import { HeaderNav } from "./HeaderNav";
import type { PublicUser } from "../lib/db";

interface HeaderProps {
  /**
   * Aktualnie zalogowany user — wstrzyknięty z layout.tsx
   * (Server Component, getCurrentUser()). Przekazywany dalej do `HeaderNav`
   * (klient-wyspa) żeby menu od pierwszego renderu znało stan logowania
   * (brak flash-of-logged-out).
   *
   * `null` = gość → Voucher -5% CTA + Zaloguj
   * Wartość = zalogowany → UserMenu dropdown + mobile user section
   */
  user?: PublicUser | null;
}

/**
 * Powłoka nagłówka — SERVER COMPONENT (brak "use client", FAZA 10).
 *
 * ─── ROOT CAUSE LCP, KTÓRY TO NAPRAWIA (FAZA 10) ──────────────────────────
 *
 * Wcześniej CAŁY Header był `"use client"`. Logo (element LCP) nie mogło się
 * namalować, dopóki React nie zhydratyzował całego Headera (logo + menu +
 * UserMenu + LanguageSwitcher + mobile drawer) → render delay 2130ms na logo
 * (PSI). Bajty logo były pobrane od razu (loading="eager"), ale PAINT czekał
 * na JS. To ten sam problem co hero w FAZA 9: element LCP NIGDY nie może być
 * w poddrzewie `"use client"`.
 *
 * Teraz powłoka `<header>` + `<nav>` + LOGO renderują się jako CZYSTY SSR HTML
 * i malują przy FCP (~1.1s), bez czekania na hydratację. Całość interaktywna
 * (menu desktop z "Rezerwuj", mobile drawer, UserMenu, LanguageSwitcher) siedzi
 * w `HeaderNav` (klient-wyspa) renderowanym jako drugie dziecko flex `<nav>` —
 * hydratyzuje się niezależnie, a logo jest poza tym poddrzewem i nigdy na nie
 * nie czeka.
 *
 * Mobile drawer w `HeaderNav` pozycjonuje się `absolute left-0 right-0
 * top-full` względem `<header>` (który jest `fixed` → stanowi blok zawierający
 * dla absolutnych potomków). Dzięki temu drawer rozciąga się na PEŁNĄ szerokość
 * nagłówka (edge-to-edge), tak jak wcześniej gdy był bezpośrednim dzieckiem
 * `<header>`. DLATEGO `<nav>` NIE może być `relative` — inaczej drawer
 * anchor'owałby się do paddowanego `max-w-7xl` nav zamiast do header.
 */
export async function Header({ user = null }: HeaderProps) {
  const t = await getTranslations("navigation");

  return (
    <header className="fixed top-0 z-50 w-full bg-white/95 backdrop-blur-sm border-b border-brand-border">
      <nav
        aria-label={t("aria_main_nav")}
        className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 lg:px-8"
      >
        {/*
          LOGO — element LCP. Renderowany w SSR (Server Component) → maluje się
          przy FCP, BEZ czekania na hydratację JS (FAZA 10). `<Link>` z
          next-intl działa w Server Component (to wrapper next/link; tylko hooki
          useRouter/usePathname są client-only — tu ich nie używamy).
        */}
        <Link
          href="/"
          className="flex items-center gap-3"
          aria-label="Pietryna Apartments"
        >
          {/*
            CLS FIX (Core Web Vitals): logo w Headerze dawało CLS 0.4.
            Przyczyna: `w-auto` NIE rezerwuje szerokości — dopóki obraz się
            nie załaduje (~1330ms), przeglądarka liczy 0px szerokości. Po
            doładowaniu header rozpychał się w bok i reflow'ował CAŁĄ stronę
            w dół → CLS 0.4. PSI raportowało to jako przesunięcie `<footer>`,
            bo to jego pozycję reflow Headera przesuwał najmocniej, a opóźniony
            paint stopki (po reflow) Lighthouse zliczał jako LCP (render delay
            1330ms na akapicie opisu w stopce). Jeden root cause = CLS + LCP.

            Rozwiązanie: stały kontener (proporcje logo 2.388:1):
              - mobile  h-12 (48px) → 48 × 2.388 ≈ 115px → w-[115px]
              - desktop h-14 (56px) → 56 × 2.388 ≈ 134px → md:w-[134px]
            Box rezerwuje miejsce ZANIM obraz się załaduje → layout stabilny,
            zero reflow, CLS 0.

            LCP FIX (2026-05-31, FAZA 7): USUNIĘTO `priority` z logo.

            LCP FIX (2026-05-31, FAZA 8): `fill` → STAŁE `width`/`height`.
            ROOT CAUSE prawdziwej regresji LCP: z `fill` Next.js generował
            wariant logo do 3840px (!) — `src` fallback = `w=3840`. Preload
            `imageSrcSet` bez `imagesizes` pobierał wielki wariant. Dekodowanie
            obrazu 3840px + hydratacja tego client-component Headera = render
            delay 2110ms → logo WYGRYWAŁO LCP zamiast hero. Dodatkowo
            `loading="eager"` w Next.js 15 NADAL tworzy preload (bug vercel/next.js
            #74234) — samo zdjęcie `priority` nie wystarczyło.

            ROZWIĄZANIE: stałe wymiary `width={134} height={56}` (intrinsic =
            rozmiar desktopowy, proporcje 2.388:1). Next.js generuje wtedy TYLKO
            małe warianty (max ~268px dla DPR=2), `src` fallback jest mały zamiast
            3840px. Lekki obraz → błyskawiczny paint, render delay znika.
            Stałe wymiary natywnie rezerwują miejsce → CLS-safe bez wrappera
            `fill`. Responsywne zmniejszenie na mobile przez Tailwind
            (`h-12 md:h-14 w-auto`), które tylko SKALUJE W DÓŁ wyrenderowany
            obraz — nie zmienia pobranego rozmiaru. object-contain zachowuje
            proporcje, object-left = wyrównanie w linku.

            LCP FIX (2026-05-31, FAZA 10): logo przeniesione z `"use client"`
            Headera do tego Server Component. Render delay spadł 2130ms→1070ms
            (paint nie czeka już na hydratację klienckiego Headera).

            LCP FIX (2026-05-31, FAZA 11): `priority` + `fetchPriority="high"`.
            Po FAZIE 10 logo nadal wygrywało LCP z render delay 1070ms, a PSI
            jawnie zalecał "fetchpriority=high should be applied to the image
            preload request". Logo i tak emitowało preload (`loading="eager"` =
            bug Next.js #74234), ale BEZ fetchpriority → przeglądarka nie
            traktowała go jako krytycznego, paint logo czekał za render-blocking
            CSS i innymi zasobami.
            ROZWIĄZANIE: `priority` na next/image → preload logo dostaje
            `fetchpriority=high` na `<link>` ORAZ na `<img>` → przeglądarka
            podbija priorytet logo, maluje je tuż po CSS. Usunięto `loading="eager"`
            (redundantne — `priority` implikuje eager).
            DLACZEGO to teraz bezpieczne (a w FAZIE 7 NIE było): w FAZIE 7 logo
            `priority` rywalizowało o pasmo z hero, który też był above-the-fold
            i WYGRYWAŁ LCP losowo. Teraz hero ma własny `priority` preload i jest
            w SSR; logo to mały ~10 KB obraz (w=256), więc jego high-priority
            preload nie zagłodzi hero — oba ładują się szybko. Logo jest jedynym
            stabilnym kandydatem LCP above-the-fold w headerze.
          */}
          <Image
            src="/images/logo.webp"
            alt="Pietryna Apartments"
            width={134}
            height={56}
            // priority → preload z fetchpriority=high (na <link> i <img>).
            // Mały obraz, nie zagłaża hero (też priority, w SSR). Patrz komentarz.
            priority
            fetchPriority="high"
            // sizes = realny rozmiar wyświetlania (desktop 134px). Next.js dobiera
            // wariant z marginesem na retinę: 134 × 2 = 268px → pobierze ~w=384.
            sizes="134px"
            // Quality 85 — logo zawiera tekst i cienkie linie, agresywna kompresja
            // je pikselizuje. 85 jest na liście `images.qualities` w next.config.ts.
            quality={85}
            // h-12/md:h-14 + w-auto skaluje obraz w dół na mobile zachowując
            // proporcje; stałe width/height atrybuty rezerwują miejsce (CLS 0).
            className="h-12 md:h-14 w-auto object-contain object-left"
          />
        </Link>

        {/* Interaktywna część nawigacji — KLIENT-WYSPA (hydratyzuje się
            niezależnie od logo). Drugie dziecko flex `<nav>`. */}
        <HeaderNav user={user} />
      </nav>
    </header>
  );
}
