import type { Metadata } from "next";
import Image from "next/image";
import { Heart, Award, MapPin } from "lucide-react";
import { getTranslations , setRequestLocale} from "next-intl/server";
import { MowiaONas } from "../../../components/MowiaONas";
import { RevealOnScroll } from "../../../components/RevealOnScroll";
import { Link } from "../../../i18n/navigation";
import { getAlternates } from "../../../i18n/seo";
import type { Locale } from "../../../i18n/routing";
import { CONTACT } from "../../../data/contact";

interface PageProps {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "about_page" });

  return {
    title: t("meta_title"),
    description: t("meta_description"),
    alternates: getAlternates({ href: "/o-nas", locale }),
  };
}

/**
 * Strona "O nas" — historia miejsca, koncept, wartości firmy.
 *
 * ŹRÓDŁO TREŚCI:
 *   Migracja 1:1 z legacy WordPress (`/o-nas/`), wyciągnięta przez
 *   WP REST API z lokalnej kopii. Sześć bloków `et_pb_text` z Divi:
 *     - Hero (eyebrow + tytuł) — pominięty (mamy własny header)
 *     - Nagłówek "O NAS" — pominięty
 *     - Główna narracja (5 akapitów) — sekcja "story"
 *     - "Mówią o nas" — wstawione przez komponent <MowiaONas />
 *     - 2 krótkie opisy apartamentów (1A i 1B) — sekcja CTA cards
 *
 * STRUKTURA SEMANTYCZNA:
 *   - <article> jako kontener strony
 *     <header>      — h1 + lead
 *     <section>     — story (5 akapitów + pull quote)
 *     <section>     — wartości (3 ikony)
 *     <section>     — karty apartamentów (CTA)
 *     <section>     — CTA do kontaktu
 *   - <MowiaONas /> jako siostra article (full-bleed)
 *
 * Po Fazie 5C #46 — async server component z `getTranslations`,
 * akapity z `<strong>` i `<em>` używają `t.rich()` z markup tags `<b>` i `<em>`.
 */

const APARTMENT_CARDS = [
  {
    slug: "apartament-1" as const,
    name: "Apartament 1A",
    image: "/images/apartment-1/cover.webp",
    descKey: "card_1_description" as const,
  },
  {
    slug: "apartament-2" as const,
    name: "Apartament 1B",
    image: "/images/apartment-2/cover.webp",
    descKey: "card_2_description" as const,
  },
];

/**
 * Wrappers `<strong>` i `<em>` używane przez `t.rich()` dla akapitów
 * narracyjnych. Wydzielone żeby `t.rich(key, {...wrappers})` był zwięzły.
 */
const RICH_WRAPPERS = {
  b: (chunks: React.ReactNode) => (
    <strong className="font-medium text-brand-primary">{chunks}</strong>
  ),
  em: (chunks: React.ReactNode) => (
    <em className="font-[family-name:var(--font-heading)] not-italic text-brand-primary">
      {chunks}
    </em>
  ),
};

export default async function ONasPage({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "about_page" });

  // JSON-LD Organization — Krok 8 audytu SEO.
  // Operator CHILLINLODZ Sp. z o.o., zarejestrowany w Polsce, NIP 7272895210.
  // foundingLocation, vatID, sameAs (IG/FB), address siedziby = adres obiektu
  // (Piotrkowska 103/105). aggregateRating agregowany z apartamentów.
  const organizationJsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": "https://pietrynaapartments.pl/#organization",
    name: "Pietryna Apartments",
    legalName: "CHILLINLODZ Sp. z o.o.",
    alternateName: "Pietryna Apartments — Piotrkowska",
    url: "https://pietrynaapartments.pl",
    logo: "https://pietrynaapartments.pl/images/logo.png",
    description: locale === "en"
      ? "Operator of Pietryna Apartments — two luxury 100 m² apartments with private SPA on Piotrkowska 103/105 in Łódź."
      : "Operator Pietryna Apartments — dwa luksusowe apartamenty 100 m² z prywatnym SPA przy Piotrkowskiej 103/105 w Łodzi.",
    foundingLocation: {
      "@type": "Place",
      name: "Łódź, Polska",
      address: {
        "@type": "PostalAddress",
        addressLocality: "Łódź",
        addressCountry: "PL",
      },
    },
    address: {
      "@type": "PostalAddress",
      streetAddress: CONTACT.address.street,
      postalCode: CONTACT.address.zip,
      addressLocality: CONTACT.address.city,
      addressRegion: CONTACT.address.region,
      addressCountry: CONTACT.address.country,
    },
    contactPoint: {
      "@type": "ContactPoint",
      telephone: `+48-${CONTACT.phone.slice(3, 6)}-${CONTACT.phone.slice(6, 9)}-${CONTACT.phone.slice(9)}`,
      email: CONTACT.email,
      contactType: "customer service",
      areaServed: "PL",
      availableLanguage: ["Polish", "English"],
    },
    sameAs: [CONTACT.social.instagram, CONTACT.social.facebook],
    vatID: `PL${CONTACT.company.nip}`,
    taxID: CONTACT.company.nip,
  };

  return (
    <div className="pt-32">
      {/* JSON-LD Organization — Krok 8 audytu SEO */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
      />
      {/* ─── Header sekcji ─────────────────────────────────────────── */}
      <RevealOnScroll>
        <header className="mx-auto max-w-4xl px-6 lg:px-8 text-center">
          <p className="text-xs md:text-sm font-medium tracking-[0.4em] text-brand-accent uppercase mb-4">
            {t("eyebrow")}
          </p>
          <h1 className="text-4xl md:text-5xl lg:text-6xl text-brand-primary font-light tracking-tight">
            {t("h1")}
          </h1>
          <p className="mt-4 text-lg md:text-xl text-brand-accent font-[family-name:var(--font-heading)] italic">
            {t("tagline")}
          </p>
        </header>
      </RevealOnScroll>

      {/* ─── Sekcja narracyjna — historia, koncept, misja ─────────── */}
      <RevealOnScroll>
        <section
          aria-labelledby="o-nas-story-heading"
          className="mx-auto max-w-3xl px-6 lg:px-8 mt-16 md:mt-20"
        >
          <h2 id="o-nas-story-heading" className="sr-only">
            {t("story_aria")}
          </h2>

          {/* Pierwszy akapit jako lead — większy font dla hierarchii */}
          <p className="text-lg md:text-xl text-neutral-700 leading-relaxed font-light">
            {t.rich("p1", RICH_WRAPPERS)}
          </p>

          {/* Drugi akapit — historia miejsca, z italickim wyróżnieniem nazwy */}
          <p className="mt-6 text-base md:text-lg text-neutral-600 leading-relaxed">
            {t.rich("p2", RICH_WRAPPERS)}
          </p>

          {/* Trzeci akapit — co teraz oferujemy */}
          <p className="mt-6 text-base md:text-lg text-neutral-600 leading-relaxed">
            {t("p3")}
          </p>

          {/* Pull quote — myśl przewodnia firmy, oddzielnie wizualnie */}
          <blockquote className="mt-10 md:mt-12 border-l-2 border-brand-accent pl-6 md:pl-8 py-2">
            <p className="text-lg md:text-xl text-brand-primary font-[family-name:var(--font-heading)] italic leading-relaxed">
              {t("quote_main")}
            </p>
            <p className="mt-4 text-sm md:text-base text-neutral-600 leading-relaxed not-italic">
              {t("quote_sub")}
            </p>
          </blockquote>

          {/* Piąty akapit — concierge */}
          <p className="mt-10 text-base md:text-lg text-neutral-600 leading-relaxed">
            {t.rich("p5", RICH_WRAPPERS)}
          </p>
        </section>
      </RevealOnScroll>

      {/* ─── Wartości — 3 ikony (zachowane z poprzedniej wersji) ──── */}
      <RevealOnScroll>
        <section
          aria-labelledby="o-nas-wartosci-heading"
          className="mx-auto max-w-5xl px-6 lg:px-8 mt-20 md:mt-28"
        >
          <h2
            id="o-nas-wartosci-heading"
            className="text-3xl md:text-4xl text-brand-primary text-center font-light mb-12"
          >
            {t("values_title")}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-12">
            <div className="text-center">
              <Heart
                size={36}
                className="mx-auto text-brand-accent mb-5"
                strokeWidth={1.25}
                aria-hidden="true"
              />
              <h3 className="text-xl md:text-2xl text-brand-primary mb-3">
                {t("value_hospitality_title")}
              </h3>
              <p className="text-sm md:text-base text-neutral-600 leading-relaxed">
                {t("value_hospitality_desc")}
              </p>
            </div>
            <div className="text-center">
              <Award
                size={36}
                className="mx-auto text-brand-accent mb-5"
                strokeWidth={1.25}
                aria-hidden="true"
              />
              <h3 className="text-xl md:text-2xl text-brand-primary mb-3">
                {t("value_quality_title")}
              </h3>
              <p className="text-sm md:text-base text-neutral-600 leading-relaxed">
                {t("value_quality_desc")}
              </p>
            </div>
            <div className="text-center">
              <MapPin
                size={36}
                className="mx-auto text-brand-accent mb-5"
                strokeWidth={1.25}
                aria-hidden="true"
              />
              <h3 className="text-xl md:text-2xl text-brand-primary mb-3">
                {t("value_location_title")}
              </h3>
              <p className="text-sm md:text-base text-neutral-600 leading-relaxed">
                {t("value_location_desc")}
              </p>
            </div>
          </div>
        </section>
      </RevealOnScroll>

      {/* ─── Karty apartamentów (CTA z legacy WP) ─────────────────── */}
      <RevealOnScroll>
        <section
          aria-labelledby="o-nas-apartments-heading"
          className="mx-auto max-w-7xl px-6 lg:px-8 mt-20 md:mt-28"
        >
          <h2
            id="o-nas-apartments-heading"
            className="text-3xl md:text-4xl text-brand-primary text-center font-light mb-12"
          >
            {t("apartments_title")}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {APARTMENT_CARDS.map((apt) => (
              <Link
                key={apt.slug}
                href={{ pathname: "/[apartment]", params: { apartment: apt.slug } }}
                className="group block rounded-xl overflow-hidden border border-brand-border bg-white transition-all hover:shadow-lg hover:-translate-y-1"
              >
                <div className="relative aspect-[3/2] overflow-hidden bg-neutral-100">
                  <Image
                    src={apt.image}
                    alt={apt.name}
                    fill
                    sizes="(max-width: 768px) 100vw, 50vw"
                    quality={85}
                    className="object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
                <div className="p-6 md:p-7">
                  <h3 className="text-xl md:text-2xl text-brand-primary group-hover:text-brand-accent transition-colors">
                    {apt.name}
                  </h3>
                  <p className="mt-3 text-sm md:text-base text-neutral-600 leading-relaxed">
                    {t(apt.descKey)}
                  </p>
                  <span className="mt-5 inline-flex items-center text-sm font-medium text-brand-accent group-hover:text-brand-primary transition-colors border-b border-brand-accent">
                    {t("card_see_more")}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </RevealOnScroll>

      {/* ─── CTA — kontakt ────────────────────────────────────────── */}
      <RevealOnScroll>
        <section
          aria-labelledby="o-nas-cta-heading"
          className="mx-auto max-w-3xl px-6 lg:px-8 mt-20 md:mt-28 text-center"
        >
          <h2
            id="o-nas-cta-heading"
            className="text-2xl md:text-3xl text-brand-primary font-light mb-4"
          >
            {t("cta_title")}
          </h2>
          <p className="text-neutral-600 leading-relaxed mb-8">
            {t("cta_description")}
          </p>
          <Link
            href="/kontakt"
            className="inline-block rounded-sm bg-brand-accent px-10 py-3.5 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
          >
            {t("cta_button")}
          </Link>
        </section>
      </RevealOnScroll>

      {/* ─── Mówią o nas — full-bleed na ciemnym tle ──────────────── */}
      <div className="mt-20 md:mt-28">
        <RevealOnScroll>
          <MowiaONas />
        </RevealOnScroll>
      </div>
    </div>
  );
}
