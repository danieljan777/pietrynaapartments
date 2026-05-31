"use client";

import { useState } from "react";
import Image from "next/image";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Menu,
  X,
  Phone,
  Sparkles,
  User as UserIcon,
  LogOut,
  Calendar,
  Ticket,
} from "lucide-react";
import { CONTACT } from "../data/contact";
import { Link, usePathname } from "../i18n/navigation";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { UserMenu } from "./UserMenu";
import { WELCOME_VOUCHER_PERCENTAGE } from "../lib/voucher-constants";
import type { PublicUser } from "../lib/db";

/**
 * Definicja navigation jako tablica route ID's + opcjonalne params.
 * Każdy klucz `t_key` odpowiada wpisowi w `messages/{locale}.json#navigation`.
 *
 * Po Fazie 5 #46 — używamy `<Link>` z `@/i18n/navigation` które automatycznie
 * mapuje `pathname` na lokalizowany URL przez `pathnames` w `src/i18n/routing.ts`.
 *   - PL: `/oferta`, `/[apartment]` (z parametrem)
 *   - EN: `/en/offer`, `/en/[apartment]` (slug zostaje `apartament-1`)
 */
const NAVIGATION_ITEMS = [
  {
    tKey: "apartment_1",
    pathname: "/[apartment]" as const,
    params: { apartment: "apartament-1" },
    /** Aktywny gdy pathname === "/[apartment]" AND apartment slug match. */
    activeSlug: "apartament-1",
  },
  {
    tKey: "apartment_2",
    pathname: "/[apartment]" as const,
    params: { apartment: "apartament-2" },
    activeSlug: "apartament-2",
  },
  { tKey: "offer", pathname: "/oferta" as const },
  { tKey: "about", pathname: "/o-nas" as const },
  { tKey: "terms", pathname: "/regulamin" as const },
  { tKey: "contact", pathname: "/kontakt" as const },
];

/**
 * Otwiera popover-DayPicker w hero search barze — programowo klika
 * w trigger "Zameldowanie" (pierwszy w SearchBar). Komponent
 * `HeroDateRangePicker` reaguje na ten klik tak samo jakby klient
 * sam kliknął: rozwija popover z kalendarzem.
 */
function openHeroDatePicker(searchContainer: HTMLElement | null | undefined) {
  if (!searchContainer) return;
  const trigger = searchContainer.querySelector<HTMLButtonElement>(
    'button[data-role="checkin-trigger"]'
  );
  trigger?.click();
}

interface HeaderProps {
  /**
   * Aktualnie zalogowany user — wstrzyknięty z layout.tsx
   * (Server Component, getCurrentUser()).
   *
   * Dzięki SSR-driven prop'sowi nie ma "flash-of-logged-out": menu od
   * pierwszego renderu pokazuje poprawny stan (avatar zamiast Voucher CTA).
   * Alternatywa (client-side fetch /api/auth/me) dawałaby krótki migot.
   *
   * `null` = gość → pokazujemy Voucher -5% CTA + Zaloguj
   * Wartość = zalogowany → pokazujemy UserMenu dropdown + mobile user section
   */
  user?: PublicUser | null;
}

export function Header({ user = null }: HeaderProps) {
  const t = useTranslations("navigation");
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  /**
   * Logout dla mobile menu (desktop ma własny handler w UserMenu).
   * Wywołuje /api/auth/logout → router.refresh() force'uje server re-render
   * żeby SSR menu zobaczyło user = null.
   */
  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setMobileMenuOpen(false);
    router.push("/");
    router.refresh();
  };
  // `usePathname` z `@/i18n/navigation` zwraca **internal** pathname
  // (zawsze polski klucz `/oferta`, nawet jeśli URL to `/en/offer`).
  const pathname = usePathname();
  const routeParams = useParams() as { apartment?: string };

  /**
   * Heurystyka aktywnego linku. Dla statycznych route'ów (oferta, kontakt etc.)
   * porównanie pathname stringowo. Dla apartamentu (`/[apartment]`) dodatkowo
   * porównujemy `params.apartment` żeby tylko właściwy apartament był active.
   */
  const isActive = (
    itemPathname: string,
    activeSlug?: string
  ): boolean => {
    if (pathname !== itemPathname) return false;
    if (activeSlug && routeParams.apartment !== activeSlug) return false;
    return true;
  };

  /**
   * Kontekstowy handler guzika "Rezerwuj":
   *   - na home → smooth-scroll do hero-search + auto-otwarcie kalendarza
   *   - na stronie apartamentu → smooth-scroll do BookingWidget
   *     (kalendarz DayPicker jest już otwarty inline)
   *   - na innych stronach → nawigacja na /#hero-search
   *     (HomeHeroWithSearch reaguje na hash i sam przewinie + otworzy kalendarz)
   *
   * Cel UX: minimum klików klienta. Na home: 3 klik do rezerwacji
   * (Rezerwuj → wybierz daty → Sprawdź). Na apartament: 2 klik
   * (Rezerwuj → wybierz daty + zarezerwuj).
   */
  const handleReserveClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    setMobileMenuOpen(false);

    if (pathname === "/") {
      e.preventDefault();
      const search = document.getElementById("hero-search");
      search?.scrollIntoView({ behavior: "smooth", block: "start" });
      // Czekamy aż scroll się zakończy (~500ms), potem otwieramy popover-DayPicker.
      window.setTimeout(() => openHeroDatePicker(search), 600);
      return;
    }

    if (pathname === "/[apartment]") {
      e.preventDefault();
      document
        .getElementById("booking-widget")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
      // DayPicker w BookingWidget jest inline (zawsze otwarty) — wystarczy scroll.
      return;
    }

    // Inne strony → domyślne zachowanie Linka (nawigacja na /#hero-search).
    // Hash zostanie obsłużony przez useEffect w HomeHeroWithSearch po załadowaniu home.
  };

  return (
    <header className="fixed top-0 z-50 w-full bg-white/95 backdrop-blur-sm border-b border-brand-border">
      <nav
        aria-label={t("aria_main_nav")}
        className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 lg:px-8"
      >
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
            3840px. Lekki obraz → błyskawiczny paint, render delay znika, hero
            (z fetchpriority=high, FAZA 6) wygrywa LCP. Stałe wymiary natywnie
            rezerwują miejsce → CLS-safe bez wrappera `fill`. Responsywne
            zmniejszenie na mobile przez Tailwind (`h-12 md:h-14 w-auto`), które
            tylko SKALUJE W DÓŁ wyrenderowany obraz — nie zmienia pobranego rozmiaru.
            object-contain zachowuje proporcje, object-left = wyrównanie w linku.
          */}
          <Image
            src="/images/logo.webp"
            alt="Pietryna Apartments"
            width={134}
            height={56}
            loading="eager"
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

        <ul className="hidden md:flex md:items-center md:gap-6 lg:gap-8 list-none m-0 p-0">
          {NAVIGATION_ITEMS.map((item) => {
            const active = isActive(item.pathname, item.activeSlug);
            // `href` musi być stringiem albo obiektem z pathname + params.
            // Apartament wymaga params, reszta to plain pathname.
            const href = item.params
              ? { pathname: item.pathname, params: item.params }
              : item.pathname;
            return (
              <li key={item.tKey}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`text-sm font-medium tracking-wide transition-colors hover:text-brand-primary ${
                    active ? "text-brand-primary" : "text-neutral-600"
                  }`}
                >
                  {t(item.tKey)}
                </Link>
              </li>
            );
          })}
          <li>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages --
                Świadome użycie `<a>` zamiast `<Link>` — kliknięcie nie ma robić
                full page navigation, tylko smooth scroll do `#hero-search`
                (handleReserveClick robi preventDefault + scrollIntoView).
                `<Link>` z hash nie obsługuje custom scroll behavior dobrze. */}
            <a
              href="/#hero-search"
              onClick={handleReserveClick}
              className="rounded-sm bg-brand-primary px-6 py-2.5 text-sm font-medium text-white transition-all hover:opacity-90"
            >
              {t("reserve_cta")}
            </a>
          </li>
          <li>
            {/*
              UserMenu — Voucher pietryna #53.
              - Gość → "Voucher -5%" CTA (karmel/sparkles) + "Zaloguj"
              - Zalogowany → avatar + dropdown (Moje konto/Vouchery/Rezerwacje/Wyloguj)
              SSR-driven prop `user` z layout.tsx → brak flash-of-logged-out.

              UWAGA: zmieniłem styl "Rezerwuj" CTA z bg-brand-accent na
              bg-brand-primary żeby Voucher CTA (karmel) wybijał się jako
              akcent #1 — to świeży marketing hook, "Rezerwuj" jest core CTA
              ale wizualnie ustępuje (granat-czerń → neutralne ale stabilne).
            */}
            <UserMenu user={user} />
          </li>
          <li>
            <LanguageSwitcher />
          </li>
        </ul>

        <button
          type="button"
          className="md:hidden rounded-sm p-2 text-neutral-600"
          onClick={() => setMobileMenuOpen((open) => !open)}
          aria-label={
            mobileMenuOpen ? t("aria_mobile_menu_close") : t("aria_mobile_menu_open")
          }
          aria-expanded={mobileMenuOpen}
          aria-controls="mobile-nav"
        >
          {mobileMenuOpen ? (
            <X size={24} aria-hidden="true" />
          ) : (
            <Menu size={24} aria-hidden="true" />
          )}
        </button>
      </nav>

      <div
        id="mobile-nav"
        hidden={!mobileMenuOpen}
        className="md:hidden border-t border-brand-border bg-white"
      >
        <div className="px-6 py-6 space-y-4">
          <ul className="space-y-4 list-none m-0 p-0">
            {NAVIGATION_ITEMS.map((item) => {
              const active = isActive(item.pathname, item.activeSlug);
              const href = item.params
                ? { pathname: item.pathname, params: item.params }
                : item.pathname;
              return (
                <li key={item.tKey}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`block text-base font-medium hover:text-brand-primary ${
                      active ? "text-brand-primary" : "text-neutral-700"
                    }`}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    {t(item.tKey)}
                  </Link>
                </li>
              );
            })}
          </ul>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages --
              Świadome użycie `<a>` — patrz komentarz w desktop menu wyżej. */}
          <a
            href="/#hero-search"
            onClick={handleReserveClick}
            className="mt-4 block rounded-sm bg-brand-primary px-6 py-3 text-center text-sm font-medium text-white"
          >
            {t("reserve_cta")}
          </a>

          {/*
            Mobile auth section — Voucher pietryna #53.
            Separator (border-t) + warunkowy render:
            - Gość: prominent Voucher -5% CTA (karmel + sparkles, full-width)
                    + dyskretny link "Zaloguj się" (text-only)
            - Zalogowany: nazwa user'a + 3 linki konta + Wyloguj
          */}
          <div className="border-t border-brand-border pt-4 mt-4 space-y-3">
            {user ? (
              <>
                <p className="text-xs uppercase font-bold tracking-wider text-brand-primary/60">
                  {user.firstName} {user.lastName}
                </p>
                <Link
                  href="/konto"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 text-base text-neutral-700 hover:text-brand-primary transition-colors"
                >
                  <UserIcon size={18} className="text-neutral-400" aria-hidden="true" />
                  Moje konto
                </Link>
                <Link
                  href="/konto/rezerwacje"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 text-base text-neutral-700 hover:text-brand-primary transition-colors"
                >
                  <Calendar size={18} className="text-neutral-400" aria-hidden="true" />
                  Moje rezerwacje
                </Link>
                <Link
                  href="/konto/vouchery"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 text-base text-neutral-700 hover:text-brand-primary transition-colors"
                >
                  <Ticket size={18} className="text-neutral-400" aria-hidden="true" />
                  Moje vouchery
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center gap-2 text-base text-neutral-700 hover:text-brand-primary transition-colors"
                >
                  <LogOut size={18} className="text-neutral-400" aria-hidden="true" />
                  Wyloguj się
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/rejestracja"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-center gap-2 rounded-sm bg-brand-accent px-4 py-3 text-sm font-medium text-white hover:bg-brand-accent-hover transition-colors"
                >
                  <Sparkles size={16} aria-hidden="true" />
                  <span>Odbierz voucher -{WELCOME_VOUCHER_PERCENTAGE}%</span>
                </Link>
                <Link
                  href="/logowanie"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block text-center text-sm text-neutral-600 hover:text-brand-primary transition-colors"
                >
                  Masz już konto? <span className="font-medium underline">Zaloguj się</span>
                </Link>
              </>
            )}
          </div>

          <div className="pt-2 flex items-center justify-between gap-3">
            <a
              href={`tel:${CONTACT.phone}`}
              className="flex items-center gap-2 text-sm text-neutral-500"
            >
              <Phone size={16} aria-hidden="true" />
              {CONTACT.phoneFormatted}
            </a>
            <LanguageSwitcher />
          </div>
        </div>
      </div>
    </header>
  );
}
