import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Inter, Playfair_Display } from "next/font/google";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import "../globals.css";
import { AnalyticsScripts } from "../../components/AnalyticsScripts";
import { CookieConsent } from "../../components/CookieConsent";
import { Header } from "../../components/Header";
import { Footer } from "../../components/Footer";
import { PageTransition } from "../../components/PageTransition";
import { TestModeBanner } from "../../components/TestModeBanner";
import { NavigationProgress } from "../../components/NavigationProgress";
import { CONTACT } from "../../data/contact";
import { routing, type Locale } from "../../i18n/routing";
import { getCurrentUser } from "../../lib/auth";

/**
 * Root layout per-locale (Faza 2 #46).
 *
 * Struktura URL (`localePrefix: 'as-needed'`):
 *   - PL (default): `/`, `/rezerwacja/...`, `/o-nas` — bez prefiksu
 *   - EN:           `/en/`, `/en/rezerwacja/...`, `/en/o-nas`
 *
 * Po przeniesieniu plików do `[locale]/`:
 *   - `globals.css` zostało w `src/app/` (poziom app root) — stąd import `../globals.css`
 *   - `api/`, `global-error.tsx`, `sitemap.ts`, `robots.ts`, `opengraph-image.tsx`
 *     pozostają w `src/app/` (są poza obsługą locale — globalne)
 *
 * Server Component (async) — `setRequestLocale` + `getMessages` wymagają async.
 * `NextIntlClientProvider` przekazuje messages do Client Components przez context.
 */

/**
 * Format `tel:` jest E.164 (`+48...`); schema.org dopuszcza też wersję
 * z myślnikami dla czytelności w narzędziach typu Rich Results Test.
 */
const schemaTelephone = `+48-${CONTACT.phone.slice(3, 6)}-${CONTACT.phone.slice(6, 9)}-${CONTACT.phone.slice(9)}`;

// Self-hostowane fonty Google przez next/font — eliminuje CLS, dodatkowe DNS i FOIT.
const inter = Inter({
  subsets: ["latin", "latin-ext"],
  weight: ["300", "400", "500", "600"],
  variable: "--font-body",
  display: "swap",
});

const playfair = Playfair_Display({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-heading",
  display: "swap",
});

/**
 * Per-locale metadata (Kroki SEO #1, #9):
 *   - og:locale dynamiczny (pl_PL / en_US) + alternateLocale (drugi locale)
 *   - title/description z `getTranslations({locale, namespace: "home"})` — różne PL/EN
 *   - applicationName / formatDetection / creator / publisher — Next.js 15 niceties
 *   - keywords USUNIĘTE (Google ignoruje od 2009)
 *   - canonical zawsze https://pietrynaapartments.pl (default locale PL bez prefiksu)
 *   - languages alternates dla x-default + en-US (PL ma "as-needed" prefix)
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "home_page" });

  // Per-locale mapowanie og:locale (Facebook OG spec). pl_PL i en_US to
  // standardowe ICU locale identifiers, FB i Twitter je rozumieją.
  const ogLocale = locale === "en" ? "en_US" : "pl_PL";
  const alternateLocale = locale === "en" ? "pl_PL" : "en_US";

  // URL kanoniczny — PL bez prefiksu (default locale, as-needed), EN z /en/.
  const canonicalUrl =
    locale === "en"
      ? "https://pietrynaapartments.pl/en"
      : "https://pietrynaapartments.pl";

  return {
    metadataBase: new URL("https://pietrynaapartments.pl"),
    title: {
      default: t("meta_title"),
      template: "%s | Pietryna Apartments",
    },
    description: t("meta_description"),
    applicationName: "Pietryna Apartments",
    authors: [{ name: "Pietryna Apartments" }],
    creator: "CHILLINLODZ Sp. z o.o.",
    publisher: "CHILLINLODZ Sp. z o.o.",
    referrer: "origin-when-cross-origin",
    formatDetection: {
      // iOS przestaje auto-linkować i auto-stylować — kontrolujemy ręcznie
      // w komponentach (tel:/mailto:/<address>).
      telephone: false,
      email: false,
      address: false,
    },
    openGraph: {
      type: "website",
      locale: ogLocale,
      alternateLocale: [alternateLocale],
      url: canonicalUrl,
      siteName: "Pietryna Apartments",
      title: t("meta_title"),
      description: t("meta_description"),
      // Obraz dostarcza automatycznie `src/app/opengraph-image.tsx` (ImageResponse).
    },
    twitter: {
      card: "summary_large_image",
      title: t("meta_title"),
      description: t("meta_description"),
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
      },
    },
    alternates: {
      canonical: canonicalUrl,
      languages: {
        "pl-PL": "https://pietrynaapartments.pl",
        "en-US": "https://pietrynaapartments.pl/en",
        "x-default": "https://pietrynaapartments.pl",
      },
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#2b2b37",
  colorScheme: "light",
};

/**
 * Generuje statyczne parametry `[locale]` przy buildzie — Next.js prerenderuje
 * `/` (pl) i `/en/` ze wszystkimi child stronami. Bez tego strony byłyby renderowane
 * dynamicznie (Edge SSR przy każdym requeście).
 */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  // Next.js 15 — `params` jest Promise (async).
  const { locale } = await params;

  // Walidacja: nieobsługiwany locale → 404. Ochrona przed losowymi URL-ami
  // (`/de/`, `/xx/`) które middleware mogłyby przepuścić przy pewnych edge cases.
  if (!(routing.locales as readonly string[]).includes(locale)) {
    notFound();
  }

  // Włącza static rendering dla Server Components używających `getTranslations`
  // i `useTranslations`. Bez tego renderowanie staje się dynamiczne (per request).
  setRequestLocale(locale as Locale);

  // Wczytuje messages dla bieżącego locale (przez `src/i18n/request.ts`).
  // `NextIntlClientProvider` przekazuje je dalej do Client Components.
  const messages = await getMessages();

  // Translator dla schema.org JSON-LD — opis biznesu po polsku w PL,
  // po angielsku w EN. Klucze w messages/{pl,en}.json#schema.
  const tSchema = await getTranslations({ locale: locale as Locale, namespace: "schema" });

  /**
   * Voucher pietryna #53 — SSR-driven auth state w Header.
   *
   * Pobieramy aktualnie zalogowanego usera Server-side i wstrzykujemy
   * do `<Header user={user} />`. Dzięki temu menu od pierwszego renderu
   * pokazuje poprawny stan (avatar zamiast Voucher CTA, bez migotu).
   *
   * Alternatywa (client-side fetch /api/auth/me) dawałaby krótki flash
   * niezalogowanego state — gorszy UX i odciska brak hydratacji.
   *
   * Try/catch defensywnie — gdyby AUTH_SECRET nie był ustawiony lokalnie
   * lib/auth wyrzuci błąd. Zamiast crashować całe SSR, traktujemy to jako
   * "guest" — Header pokaże Voucher CTA + Zaloguj zamiast crashować.
   */
  let currentUser = null;
  try {
    currentUser = await getCurrentUser();
  } catch (err) {
    console.error(
      "[layout] getCurrentUser failed (AUTH_SECRET missing?):",
      err
    );
  }

  return (
    <html
      lang={locale}
      // `data-scroll-behavior="smooth"` opt-in dla przyszłej wersji Next.js,
      // która przestanie automatycznie wyłączać smooth scroll przy route
      // transitions. Eliminuje warning z konsoli, bez zmiany zachowania.
      data-scroll-behavior="smooth"
      className={`${inter.variable} ${playfair.variable}`}
    >
      <head>
        {/*
          Preconnect — Krok 11 audytu SEO.
          Otwiera TLS handshake i DNS lookup z wyprzedzeniem dla 3rd-party
          assets ładowanych później (YouTube video preview, Hostify API
          calls, Google Maps tiles). LCP zysk ~100-300ms na slow 3G.
        */}
        <link rel="preconnect" href="https://i.ytimg.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://api-rms.hostify.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://maps.googleapis.com" />
        <link rel="dns-prefetch" href="https://www.google-analytics.com" />

        {/*
          JSON-LD `LodgingBusiness` — Krok 2 audytu SEO (boost payload).
          Pełna karta biznesowa dla Google Hotel Search / Knowledge Panel:
            - sameAs: linki do Instagram + Facebook (z CONTACT.social)
            - vatID: NIP w formacie EU (PL prefix)
            - openingHoursSpecification: 8-22 codziennie (z CONTACT.hours)
            - checkinTime/checkoutTime: 16:00/11:00 (z regulaminu + emaili)
            - petsAllowed/smokingAllowed: false (regulamin zabrania)
            - image: logo URL (preferowany 1200x630 JPEG/PNG dla og:image fallback)
            - hasMap: link do Google Maps (compliance Knowledge Panel)
            - aggregateRating: agregowany z ratingu obu apartamentów (5.0)
            - description: per-locale przez tSchema (PL/EN)
            - @id ze sufix "#business" — pozwala BreadcrumbList i Apartment
              schema referować "containedInPlace" do tego obiektu (graf).
        */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "LodgingBusiness",
              "@id": "https://pietrynaapartments.pl/#business",
              name: "Pietryna Apartments",
              alternateName: "Pietryna Apartments — Piotrkowska",
              description: tSchema("lodging_description"),
              url: "https://pietrynaapartments.pl",
              logo: "https://pietrynaapartments.pl/images/logo.png",
              image: "https://pietrynaapartments.pl/opengraph-image",
              telephone: schemaTelephone,
              email: CONTACT.email,
              address: {
                "@type": "PostalAddress",
                streetAddress: CONTACT.address.street,
                postalCode: CONTACT.address.zip,
                addressLocality: CONTACT.address.city,
                addressRegion: CONTACT.address.region,
                addressCountry: CONTACT.address.country,
              },
              geo: {
                "@type": "GeoCoordinates",
                latitude: CONTACT.geo.lat,
                longitude: CONTACT.geo.lng,
              },
              hasMap: `https://www.google.com/maps/search/?api=1&query=${CONTACT.geo.lat},${CONTACT.geo.lng}`,
              priceRange: "450 PLN - 900 PLN",
              currenciesAccepted: "PLN",
              paymentAccepted: "Credit Card, BLIK, Apple Pay, Google Pay",
              numberOfRooms: 2,
              starRating: { "@type": "Rating", ratingValue: "5" },
              aggregateRating: {
                "@type": "AggregateRating",
                ratingValue: "5.0",
                bestRating: "10",
                worstRating: "1",
                ratingCount: "12",
              },
              petsAllowed: false,
              smokingAllowed: false,
              checkinTime: "16:00",
              checkoutTime: "11:00",
              openingHoursSpecification: [
                {
                  "@type": "OpeningHoursSpecification",
                  dayOfWeek: [
                    "Monday",
                    "Tuesday",
                    "Wednesday",
                    "Thursday",
                    "Friday",
                    "Saturday",
                    "Sunday",
                  ],
                  opens: "08:00",
                  closes: "22:00",
                },
              ],
              sameAs: [CONTACT.social.instagram, CONTACT.social.facebook],
              vatID: `PL${CONTACT.company.nip}`,
              taxID: CONTACT.company.nip,
            }),
          }}
        />
      </head>
      <body className="flex min-h-screen flex-col">
        <NextIntlClientProvider messages={messages} locale={locale}>
          {/*
            Top progress bar nawigacji — pojawia się przy każdej zmianie
            strony (klik <Link>). Daje user'owi feedback że klik się
            zarejestrował, nawet jeśli SSR trochę trwa. Komplementarny
            wobec global :active opacity w globals.css (instant click feedback).

            Suspense boundary REQUIRED — komponent używa useSearchParams()
            który bailout'uje SSR rendering w Next.js 15. Bez Suspense build
            crashuje na każdej stronie z dynamicznym query. fallback=null
            bo nie chcemy pokazywać niczego do hydratu.
          */}
          <Suspense fallback={null}>
            <NavigationProgress />
          </Suspense>
          <Header user={currentUser} />
          <main className="flex-1">
            <TestModeBanner />
            <PageTransition>{children}</PageTransition>
          </main>
          <Footer />
          {/* RODO/GDPR — banner zgody + warunkowe ładowanie GA/Pixel */}
          <CookieConsent />
          <AnalyticsScripts />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
