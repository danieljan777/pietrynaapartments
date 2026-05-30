import type { Metadata } from "next";
import { Phone, Mail, MapPin } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ApartmentMap } from "../../../components/ApartmentMap";
import { ErrorBoundary } from "../../../components/ErrorBoundary";
import { MapFallback } from "../../../components/MapFallback";
import { RevealOnScroll } from "../../../components/RevealOnScroll";
import { CONTACT } from "../../../data/contact";
import { getListings } from "../../../lib/hostify";
import { getAlternates } from "../../../i18n/seo";
import type { Locale } from "../../../i18n/routing";

interface PageProps {
  params: Promise<{ locale: Locale }>;
}

/**
 * Dynamic metadata generation per locale (Faza 5C #46).
 *
 * Każda wersja językowa ma własny `canonical` URL (mapped przez `getPathname`
 * z `@/i18n/navigation`) — np. `/en/contact` dla EN, `/kontakt` dla PL.
 * Hreflang alternates dojdzie w Sub-fazie 5F.
 */
export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "contact_page" });

  return {
    title: t("meta_title"),
    description: t("meta_description", {
      phone: CONTACT.phoneFormatted,
      email: CONTACT.email,
      street: CONTACT.address.street,
    }),
    alternates: getAlternates({ href: "/kontakt", locale }),
  };
}

export default async function KontaktPage({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "contact_page" });

  /**
   * Współrzędne mapy ciągniemy z Hostify (przez `getListings()`) — pierwszy
   * apartament z poprawnym lat/lng. Tym samym pin na /kontakt zawsze zgadza
   * się 1:1 z pinem na stronach apartamentów (które klient już potwierdził,
   * że są w prawidłowym miejscu).
   *
   * Fallback do `CONTACT.geo` tylko gdy Hostify zawiedzie — mało prawdopodobne,
   * ale bezpieczna polisa.
   */
  // Jawnie `: number`, bo `CONTACT` ma `as const` — bez tego TypeScript
  // zawęziłby typ do literalnej wartości fallbacku i odrzucił przypisanie
  // wartości z Hostify.
  let mapLat: number = CONTACT.geo.lat;
  let mapLng: number = CONTACT.geo.lng;
  try {
    const listings = await getListings();
    const first = listings.find(
      (l) =>
        typeof l.address.lat === "number" &&
        typeof l.address.lng === "number" &&
        l.address.lat !== 0 &&
        l.address.lng !== 0
    );
    if (first) {
      mapLat = first.address.lat;
      mapLng = first.address.lng;
    }
  } catch {
    // ignoruj — używamy fallbacku CONTACT.geo
  }

  // JSON-LD ContactPage + LocalBusiness — Krok 7 audytu SEO.
  // Najważniejsza strona dla Local SEO i Google Maps Knowledge Panel.
  // contactPoint z dwoma availableLanguage (Polish, English) — sygnał że
  // obsługujemy klientów w obu językach. mainEntity wskazuje na ten sam
  // @id co LodgingBusiness w layout — buduje graf semantyczny.
  const contactPageJsonLd = {
    "@context": "https://schema.org",
    "@type": "ContactPage",
    "@id": `https://pietrynaapartments.pl${locale === "en" ? "/en/contact" : "/kontakt"}#contactpage`,
    url: `https://pietrynaapartments.pl${locale === "en" ? "/en/contact" : "/kontakt"}`,
    name: locale === "en" ? "Contact — Pietryna Apartments" : "Kontakt — Pietryna Apartments",
    inLanguage: locale === "en" ? "en-US" : "pl-PL",
    mainEntity: {
      "@type": "LodgingBusiness",
      "@id": "https://pietrynaapartments.pl/#business",
      name: "Pietryna Apartments",
      telephone: `+48-${CONTACT.phone.slice(3, 6)}-${CONTACT.phone.slice(6, 9)}-${CONTACT.phone.slice(9)}`,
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
        latitude: mapLat,
        longitude: mapLng,
      },
      contactPoint: [
        {
          "@type": "ContactPoint",
          telephone: `+48-${CONTACT.phone.slice(3, 6)}-${CONTACT.phone.slice(6, 9)}-${CONTACT.phone.slice(9)}`,
          contactType: "customer service",
          areaServed: "PL",
          availableLanguage: ["Polish", "English"],
        },
        {
          "@type": "ContactPoint",
          email: CONTACT.email,
          contactType: "reservations",
          areaServed: "PL",
          availableLanguage: ["Polish", "English"],
        },
      ],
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
    },
  };

  return (
    <div className="pt-32 pb-20">
      {/* JSON-LD ContactPage + LocalBusiness — Krok 7 audytu SEO */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(contactPageJsonLd) }}
      />
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <RevealOnScroll>
          <h1 className="text-4xl md:text-5xl text-brand-primary text-center">
            {t("h1")}
          </h1>
          <p className="mt-4 text-center text-neutral-500 max-w-xl mx-auto">
            {t("subtitle")}
          </p>
        </RevealOnScroll>

        <RevealOnScroll>
          <div className="mt-16 grid grid-cols-1 lg:grid-cols-3 gap-12">
            {/* Dane kontaktowe */}
            <section aria-labelledby="kontakt-dane-heading">
              <h2 id="kontakt-dane-heading" className="sr-only">
                {t("contact_data_aria")}
              </h2>
              <address className="not-italic space-y-8">
                <div>
                  <Phone
                    size={24}
                    className="text-brand-accent mb-2"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <p className="text-sm font-semibold uppercase tracking-wider text-brand-primary mb-2 font-[family-name:var(--font-body)]">
                    {t("section_phone")}
                  </p>
                  <a
                    href={`tel:${CONTACT.phone}`}
                    className="text-lg text-neutral-700 hover:text-brand-accent transition-colors"
                  >
                    {CONTACT.phoneFormatted}
                  </a>
                  <p className="mt-1 text-sm text-neutral-500">{CONTACT.hours}</p>
                </div>

                <div>
                  <Mail
                    size={24}
                    className="text-brand-accent mb-2"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <p className="text-sm font-semibold uppercase tracking-wider text-brand-primary mb-2 font-[family-name:var(--font-body)]">
                    {t("section_email")}
                  </p>
                  <a
                    href={`mailto:${CONTACT.email}`}
                    className="text-lg text-neutral-700 hover:text-brand-accent transition-colors break-all"
                  >
                    {CONTACT.email}
                  </a>
                  <p className="mt-1 text-sm text-neutral-500">{CONTACT.responseTime}</p>
                </div>

                <div>
                  <MapPin
                    size={24}
                    className="text-brand-accent mb-2"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <p className="text-sm font-semibold uppercase tracking-wider text-brand-primary mb-2 font-[family-name:var(--font-body)]">
                    {t("section_address")}
                  </p>
                  <p className="text-lg text-neutral-700">
                    {CONTACT.address.street}
                    <br />
                    {CONTACT.address.zip} {CONTACT.address.city}
                  </p>
                </div>
              </address>
            </section>

            {/* Mapa */}
            <div className="lg:col-span-2">
              <ErrorBoundary
                label="ApartmentMap (kontakt)"
                fallback={
                  <MapFallback
                    street={CONTACT.address.street}
                    city={CONTACT.address.city}
                    zip={CONTACT.address.zip}
                    reason={t("map_unavailable")}
                  />
                }
              >
                <ApartmentMap
                  lat={mapLat}
                  lng={mapLng}
                  name="Pietryna Apartments"
                  street={CONTACT.address.street}
                  city={CONTACT.address.city}
                  zip={CONTACT.address.zip}
                />
              </ErrorBoundary>
            </div>
          </div>
        </RevealOnScroll>

        {/* Statyczny formularz (mailto:) */}
        <RevealOnScroll>
          <section aria-labelledby="kontakt-form-heading" className="mt-20 max-w-2xl mx-auto">
            <h2 id="kontakt-form-heading" className="text-3xl text-brand-primary text-center">
              {t("form_title")}
            </h2>
            <p className="mt-3 text-center text-sm text-neutral-500">
              {t("form_subtitle")}
            </p>

            <form
              method="get"
              action={`mailto:${CONTACT.email}`}
              encType="text/plain"
              className="mt-8 space-y-5"
              aria-describedby="form-disclaimer"
            >
              <div>
                <label
                  htmlFor="kontakt-name"
                  className="block text-sm font-medium text-neutral-700 mb-1"
                >
                  {t("form_name_label")}
                </label>
                <input
                  type="text"
                  id="kontakt-name"
                  name="Imie"
                  autoComplete="given-name"
                  required
                  className="w-full rounded-md border border-brand-border px-4 py-2.5 text-sm focus:outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent"
                />
              </div>
              <div>
                <label
                  htmlFor="kontakt-email"
                  className="block text-sm font-medium text-neutral-700 mb-1"
                >
                  {t("form_email_label")}
                </label>
                <input
                  type="email"
                  id="kontakt-email"
                  name="Email"
                  autoComplete="email"
                  required
                  className="w-full rounded-md border border-brand-border px-4 py-2.5 text-sm focus:outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent"
                />
              </div>
              <div>
                <label
                  htmlFor="kontakt-message"
                  className="block text-sm font-medium text-neutral-700 mb-1"
                >
                  {t("form_message_label")}
                </label>
                <textarea
                  id="kontakt-message"
                  name="Wiadomosc"
                  required
                  rows={5}
                  className="w-full rounded-md border border-brand-border px-4 py-2.5 text-sm focus:outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent resize-none"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-sm bg-brand-accent px-8 py-3 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
              >
                {t("form_submit")}
              </button>
            </form>
            <p
              id="form-disclaimer"
              className="mt-4 text-xs text-neutral-400 text-center"
            >
              {t("form_disclaimer")}
            </p>
          </section>
        </RevealOnScroll>
      </div>
    </div>
  );
}
