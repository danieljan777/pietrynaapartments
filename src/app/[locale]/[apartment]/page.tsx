import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  Users,
  BedDouble,
  Bath,
  Maximize2,
  Star,
  MapPin,
  ChevronLeft,
  Check,
} from "lucide-react";
import { getTranslations , setRequestLocale} from "next-intl/server";
import { getListingBySlug, getReviews, normalizeRatingTo10 } from "../../../lib/hostify";
import { BookingWidget } from "../../../components/BookingWidget";
import { ApartmentMap } from "../../../components/ApartmentMap";
import { ApartmentGallery } from "../../../components/ApartmentGallery";
import { ApartmentReviews } from "../../../components/ApartmentReviews";
import { ErrorBoundary } from "../../../components/ErrorBoundary";
import { MapFallback } from "../../../components/MapFallback";
import { MowiaONas } from "../../../components/MowiaONas";
import { RevealOnScroll } from "../../../components/RevealOnScroll";
import { Link, getPathname } from "../../../i18n/navigation";
import { getAlternates, trimDesc } from "../../../i18n/seo";
import type { Locale } from "../../../i18n/routing";

/**
 * Lista dozwolonych slugów. Dodanie nowego apartamentu sprowadza się do:
 *   1. dopisania slugu tutaj,
 *   2. dodania wpisu w `SLUG_TO_HOSTIFY_ID` w `lib/hostify.ts`,
 *   3. dodania wpisu w `sitemap.ts`.
 *
 * Dzięki `generateStaticParams` + `dynamicParams = false` Next.js wygeneruje
 * wyłącznie te ścieżki w build-time i zwróci 404 dla wszystkich innych —
 * bez konieczności pisania osobnych plików `page.tsx` dla każdego apartamentu.
 */
const APARTMENT_SLUGS = ["apartament-1", "apartament-2"] as const;
type ApartmentSlug = (typeof APARTMENT_SLUGS)[number];

export const dynamicParams = false;

export function generateStaticParams() {
  return APARTMENT_SLUGS.map((apartment) => ({ apartment }));
}

interface PageProps {
  params: Promise<{ apartment: string; locale: Locale }>;
}

function isApartmentSlug(value: string): value is ApartmentSlug {
  return (APARTMENT_SLUGS as readonly string[]).includes(value);
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { apartment: slug, locale } = await params;
  if (!isApartmentSlug(slug)) return {};
  const apartment = await getListingBySlug(slug);
  if (!apartment) return {};

  const t = await getTranslations({ locale, namespace: "apartment_page" });
  const title = t("meta_title_template", { name: apartment.name });

  // trimDesc — Krok 13 audytu SEO. Helper z `i18n/seo.ts` tnie na granicy
  // słowa zamiast w środku zdania (apartment.description z Hostify ma 500+
  // znaków, raw `.slice(0,160)` urwałby "Luksusowy apartament z saun").
  const description = trimDesc(
    apartment.shortDescription || apartment.description,
    158
  );

  // OG description może być dłuższe (FB lubi 200-300 chars) — pełen
  // shortDescription jeśli ≤200, inaczej trim do 200.
  const ogDescription = trimDesc(
    apartment.shortDescription || apartment.description,
    200
  );

  // Per-locale og:locale (analogicznie do layout.tsx generateMetadata).
  const ogLocale = locale === "en" ? "en_US" : "pl_PL";
  const alternateLocale = locale === "en" ? "pl_PL" : "en_US";

  return {
    title,
    description,
    openGraph: {
      type: "website",
      locale: ogLocale,
      alternateLocale: [alternateLocale],
      title: `${apartment.name} | Pietryna Apartments`,
      description: ogDescription,
      images: apartment.images.slice(0, 4).map((img) => ({
        url: img.url,
        alt: img.caption || apartment.name,
      })),
    },
    alternates: getAlternates({
      href: { pathname: "/[apartment]", params: { apartment: slug } },
      locale,
    }),
  };
}

export default async function ApartamentPage({ params }: PageProps) {
  const { apartment: slug, locale } = await params;
  if (!isApartmentSlug(slug)) notFound();
  const apartment = await getListingBySlug(slug);
  if (!apartment) notFound();

  const t = await getTranslations({ locale, namespace: "apartment_page" });
  const tCard = await getTranslations({ locale, namespace: "apartment_card" });
  const tReviews = await getTranslations({ locale, namespace: "reviews" });

  // Pobierz opinie równolegle z dostępnych Hostify reviews (per listing).
  const reviews = await getReviews(apartment.id);

  return (
    <div className="pt-20">
      {/* Breadcrumb (semantyczny: nav + ol) */}
      <nav
        aria-label={t("breadcrumb_aria")}
        className="mx-auto max-w-7xl px-6 py-4 lg:px-8"
      >
        <ol className="flex flex-wrap items-center gap-1 text-sm text-neutral-500 list-none m-0 p-0">
          <li className="flex items-center">
            <Link
              href="/"
              className="inline-flex items-center gap-1 hover:text-brand-primary transition-colors"
            >
              <ChevronLeft size={16} aria-hidden="true" />
              {t("breadcrumb_home")}
            </Link>
          </li>
          <li className="flex items-center" aria-hidden="true">
            <span className="mx-2 text-neutral-300">/</span>
          </li>
          <li aria-current="page" className="text-neutral-700">
            {apartment.name}
          </li>
        </ol>
      </nav>

      {/* Galeria — wideo (YouTube) wstawia się jako 2. miniatura jeśli `youtubeId` jest ustawione */}
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <ApartmentGallery
          images={apartment.images}
          title={apartment.name}
          videoYoutubeId={apartment.youtubeId}
        />
      </div>

      {/* Treść */}
      <div className="mx-auto max-w-7xl px-6 py-10 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
          {/* Lewa kolumna */}
          <article className="lg:col-span-2">
            <header>
              <h1 className="text-3xl md:text-4xl text-brand-primary">
                {apartment.name}
              </h1>
              <address className="not-italic mt-2 flex items-center gap-2 text-neutral-500">
                <MapPin size={16} aria-hidden="true" />
                <span>
                  {apartment.address.street}, {apartment.address.city}
                </span>
              </address>
            </header>

            <ul
              className="mt-6 flex flex-wrap gap-6 border-b border-brand-border pb-8 list-none m-0 p-0"
              aria-label={t("capacity_aria")}
            >
              <li className="flex items-center gap-2 text-neutral-600">
                <Users
                  size={18}
                  className="text-brand-accent"
                  aria-hidden="true"
                />
                <span className="text-sm">
                  {t("up_to_guests", { count: apartment.maxGuests })}
                </span>
              </li>
              <li className="flex items-center gap-2 text-neutral-600">
                <BedDouble
                  size={18}
                  className="text-brand-accent"
                  aria-hidden="true"
                />
                <span className="text-sm">
                  {apartment.bedrooms}{" "}
                  {tCard("bedrooms", { count: apartment.bedrooms })}
                </span>
              </li>
              <li className="flex items-center gap-2 text-neutral-600">
                <Bath
                  size={18}
                  className="text-brand-accent"
                  aria-hidden="true"
                />
                <span className="text-sm">
                  {apartment.bathrooms}{" "}
                  {tCard("bathrooms", { count: apartment.bathrooms })}
                </span>
              </li>
              {apartment.area && (
                <li className="flex items-center gap-2 text-neutral-600">
                  <Maximize2
                    size={18}
                    className="text-brand-accent"
                    aria-hidden="true"
                  />
                  <span className="text-sm">{apartment.area} m²</span>
                </li>
              )}
              {apartment.rating && (
                <li className="flex items-center gap-2 text-neutral-600">
                  <Star
                    size={18}
                    className="fill-amber-400 text-amber-400"
                    aria-hidden="true"
                  />
                  <span className="text-sm">
                    <span className="font-medium text-neutral-800 tabular-nums">
                      {normalizeRatingTo10(apartment.rating).toFixed(2)}
                    </span>
                    {apartment.reviewsCount ? (
                      <span className="text-neutral-500">
                        {" "}
                        ({apartment.reviewsCount}{" "}
                        {tReviews("count_plural", {
                          count: apartment.reviewsCount,
                        })}
                        )
                      </span>
                    ) : null}
                  </span>
                </li>
              )}
            </ul>

            {/* Booking Widget — tylko mobile, desktop ma go w prawej kolumnie */}
            <div className="lg:hidden py-8 border-b border-brand-border">
              <BookingWidget apartment={apartment} />
            </div>

            <section
              aria-labelledby="apartament-opis"
              className="py-8 border-b border-brand-border"
            >
              <h2
                id="apartament-opis"
                className="text-2xl text-brand-primary mb-4"
              >
                {t("section_description")}
              </h2>
              <p className="text-neutral-600 leading-relaxed whitespace-pre-line">
                {apartment.description}
              </p>
            </section>

            <section
              aria-labelledby="apartament-amenities"
              className="py-8 border-b border-brand-border"
            >
              {apartment.amenitiesByRoom && apartment.amenitiesByRoom.length > 0 ? (
                <>
                  {/* h2 wizualnie ukryty (zostawiony dla a11y i outline dokumentu).
                      Per-pomieszczenie h3 pełnią rolę widocznych nagłówków. */}
                  <h2 id="apartament-amenities" className="sr-only">
                    {t("section_amenities_aria")}
                  </h2>
                  {/* Multi-column layout — sekcje pomieszczeń floatują
                      naturalnie w 2 kolumnach na desktopie, balansują się
                      sami. break-inside-avoid zapobiega rozcięciu sekcji
                      pomieszczenia między kolumnami. */}
                  <div className="columns-1 md:columns-2 gap-x-12">
                    {apartment.amenitiesByRoom.map((roomGroup) => (
                      <div
                        key={roomGroup.room}
                        className="break-inside-avoid mb-8"
                      >
                        <h3 className="text-xl text-brand-primary mb-3 font-[family-name:var(--font-heading)]">
                          {roomGroup.room}
                        </h3>
                        <ul className="space-y-2 list-none m-0 p-0">
                          {roomGroup.items.map((item) => (
                            <li
                              key={item}
                              className="flex items-start gap-3 text-neutral-600 text-sm leading-relaxed"
                            >
                              <Check
                                size={14}
                                className="text-brand-accent flex-shrink-0 mt-1"
                                aria-hidden="true"
                              />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                /* Fallback dla apartamentów bez `amenitiesByRoom`
                   (np. apartament-2 — dotychczasowy wygląd). */
                <>
                  <h2
                    id="apartament-amenities"
                    className="text-2xl text-brand-primary mb-6"
                  >
                    {t("section_amenities_fallback")}
                  </h2>
                  <ul className="grid grid-cols-2 gap-4 list-none m-0 p-0">
                    {apartment.amenities.map((a) => (
                      <li
                        key={a}
                        className="flex items-center gap-3 text-neutral-600"
                      >
                        <Check
                          size={16}
                          className="text-brand-accent flex-shrink-0"
                          aria-hidden="true"
                        />
                        <span className="text-sm">{a}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>

            {/* Opinie naszych gości — pobrane dynamicznie z Hostify /reviews */}
            {reviews.length > 0 && (
              <ApartmentReviews
                reviews={reviews}
                averageRating={
                  apartment.rating
                    ? normalizeRatingTo10(apartment.rating)
                    : 10
                }
                totalCount={apartment.reviewsCount ?? reviews.length}
                locale={locale}
              />
            )}

            <section aria-labelledby="apartament-lokalizacja" className="py-8">
              <h2
                id="apartament-lokalizacja"
                className="text-2xl text-brand-primary mb-4"
              >
                {t("section_location")}
              </h2>
              <address className="not-italic text-neutral-500 text-sm mb-2">
                {apartment.address.street}, {apartment.address.zip}{" "}
                {apartment.address.city}
              </address>
              {/*
                Numer ewidencyjny (#9 — compliance UM Łodzi V/2026).
                Dyskretna linijka pod adresem — wymóg ustawowy "jawnego
                wyświetlania" numeru wpisu do ewidencji obiektów świadczących
                usługi hotelarskie. PL only (nawet w EN wersji), bo to polski
                wpis prawny, naturalne że po polsku.
                Render warunkowy: gdy SLUG_TO_EVIDENCJA_NUMBER puste dla tego
                slug → sekcja nie wyświetla się.
              */}
              {apartment.evidencjaNumber && (
                <p className="text-neutral-400 text-[11px] leading-snug mb-4">
                  Numer ewidencyjny:{" "}
                  <span className="font-mono text-neutral-500">
                    {apartment.evidencjaNumber}
                  </span>
                  <br />
                  <span className="text-[10px]">
                    Wpis do ewidencji innych obiektów świadczących usługi
                    hotelarskie m. Łodzi
                  </span>
                </p>
              )}
              <ErrorBoundary
                label="ApartmentMap"
                fallback={
                  <MapFallback
                    street={apartment.address.street}
                    city={apartment.address.city}
                    zip={apartment.address.zip}
                    reason={t("map_error_fallback")}
                  />
                }
              >
                <ApartmentMap
                  lat={apartment.address.lat}
                  lng={apartment.address.lng}
                  name={apartment.name}
                  street={apartment.address.street}
                  city={apartment.address.city}
                  zip={apartment.address.zip}
                />
              </ErrorBoundary>
            </section>
          </article>

          {/* Prawa kolumna — booking (desktop only) */}
          <aside className="lg:col-span-1 hidden lg:block" aria-label="Rezerwacja">
            <BookingWidget apartment={apartment} />
          </aside>
        </div>
      </div>

      {/* Mówią o nas — testimoniale gości (migrowane z legacy WP) */}
      <RevealOnScroll>
        <MowiaONas />
      </RevealOnScroll>

      {/*
        JSON-LD — schema.org Apartment + LodgingBusiness (Krok 4 audytu SEO).
        @type tablica: dual rich-snippet — Apartment (mieszkanie) +
        LodgingBusiness (gwiazdki/ceny w SERP). Pola:
          - aggregateRating TYLKO gdy MAMY prawdziwy reviewsCount (USUNIĘTO
            fake reviewCount:1 z poprzedniej wersji — ryzyko manual action!)
          - petsAllowed/smokingAllowed false (regulamin zabrania)
          - checkinTime/checkoutTime 16:00/11:00 (z emaili + regulaminu)
          - priceSpecification z unitText "NIGHT" — Google wie że to cena za noc
          - containedInPlace @id "#business" — graf do LodgingBusiness w layout
      */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(buildApartmentJsonLd(apartment, slug, locale, reviews)),
        }}
      />

      {/*
        BreadcrumbList — Krok 5 audytu SEO.
        Pokazuje breadcrumby w SERP zamiast surowego URL → wyższy CTR.
        Per-locale: PL "Strona główna → Apartament X", EN "Home → Apartment X".
      */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              {
                "@type": "ListItem",
                position: 1,
                name: t("breadcrumb_home"),
                item: `https://pietrynaapartments.pl${getPathname({ href: "/", locale })}`,
              },
              {
                "@type": "ListItem",
                position: 2,
                name: apartment.name,
                item: `https://pietrynaapartments.pl${canonicalPath(slug, locale)}`,
              },
            ],
          }),
        }}
      />
    </div>
  );
}

/**
 * Buduje JSON-LD dla apartamentu (Krok 4 audytu SEO).
 *
 * Wyodrębniony żeby JSX body strony było czytelne. Zwraca obiekt zgodny
 * ze schema.org Apartment + LodgingBusiness (dual @type dla dual rich-snippet).
 *
 * KRYTYCZNA ZMIANA vs poprzednia wersja:
 *   - `aggregateRating` renderowany TYLKO gdy mamy prawdziwy `reviewsCount`
 *     (>= 1). Wcześniej był fallback `reviewCount: 1` przy braku — to
 *     wprowadzało Google w błąd (rating 10 z 1 review = fake signal,
 *     ryzyko manual action od Google).
 */
function buildApartmentJsonLd(
  apartment: Awaited<ReturnType<typeof getListingBySlug>>,
  slug: ApartmentSlug,
  locale: Locale,
  reviews: Awaited<ReturnType<typeof getReviews>>
) {
  if (!apartment) return {};

  // Telefon w formacie Google rekomendowanym (z myślnikami dla czytelności).
  // Te same dane co schemaTelephone w layout.tsx, ale duplikujemy bo
  // import z layout.tsx z modułu Server Component byłby cyklem. Mała cena.
  const apartmentTelephone = "+48-539-997-995";

  const base: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": ["Apartment", "LodgingBusiness"],
    "@id": `https://pietrynaapartments.pl${canonicalPath(slug, locale)}#apartment`,
    name: apartment.name,
    description: apartment.description,
    url: `https://pietrynaapartments.pl${canonicalPath(slug, locale)}`,
    // telephone + email — wymagane dla LodgingBusiness (Google Rich Results).
    // Te same dane jak w głównym LodgingBusiness w layout.tsx (CONTACT).
    telephone: apartmentTelephone,
    email: "biuro@pietrynaapartments.pl",
    address: {
      "@type": "PostalAddress",
      streetAddress: apartment.address.street,
      addressLocality: apartment.address.city,
      postalCode: apartment.address.zip,
      addressCountry: "PL",
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: apartment.address.lat,
      longitude: apartment.address.lng,
    },
    numberOfBedrooms: apartment.bedrooms,
    numberOfRooms: apartment.bedrooms,
    numberOfBathroomsTotal: apartment.bathrooms,
    occupancy: {
      "@type": "QuantitativeValue",
      maxValue: apartment.maxGuests,
      unitCode: "C62", // UN/CEFACT: "one" (count of guests)
    },
    petsAllowed: false,
    smokingAllowed: false,
    checkinTime: "16:00",
    checkoutTime: "11:00",
    // priceRange — Google rekomenduje na poziomie LodgingBusiness/Hotel
    // (nie tylko w offers). Format: range "od-do" w lokalnej walucie albo
    // skrót "$$" - "$$$$". Używamy konkretnych liczb bo to bardziej
    // informacyjne dla Knowledge Panel.
    priceRange: `${apartment.basePrice} ${apartment.currency} - ${apartment.basePrice * 2} ${apartment.currency}`,
    currenciesAccepted: apartment.currency,
    paymentAccepted: "Credit Card, BLIK, Apple Pay, Google Pay",
    offers: {
      "@type": "Offer",
      price: apartment.basePrice,
      priceCurrency: apartment.currency,
      availability: "https://schema.org/InStock",
      url: `https://pietrynaapartments.pl${canonicalPath(slug, locale)}`,
      priceSpecification: {
        "@type": "UnitPriceSpecification",
        price: apartment.basePrice,
        priceCurrency: apartment.currency,
        unitText: "NIGHT",
        unitCode: "NIT", // UN/CEFACT: "night"
      },
    },
    // image jako array ImageObject — Google preferuje strukturalne dane
    // z metadanymi (caption) zamiast plain URL array. Limituje do top 10
    // żeby JSON-LD payload nie urósł do 100KB przy galeriach 50+ zdjęć.
    image: apartment.images.slice(0, 10).map((img) => ({
      "@type": "ImageObject",
      url: img.url,
      ...(img.caption ? { caption: img.caption } : {}),
    })),
    amenityFeature: apartment.amenities.map((a) => ({
      "@type": "LocationFeatureSpecification",
      name: a,
      value: true,
    })),
    // Graf do głównego LodgingBusiness w layout.tsx — "ten apartament
    // należy do Pietryna Apartments (CHILLINLODZ Sp. z o.o.)"
    containedInPlace: {
      "@id": "https://pietrynaapartments.pl/#business",
    },
  };

  // floorSize jeśli mamy area (Hostify czasem zwraca undefined)
  if (apartment.area) {
    base.floorSize = {
      "@type": "QuantitativeValue",
      value: apartment.area,
      unitCode: "MTK", // UN/CEFACT: square meter
    };
  }

  // aggregateRating TYLKO gdy mamy prawdziwy reviewsCount — bez fake `1`.
  // Jeśli reviewsCount === 0 lub undefined, w ogóle pomijamy pole.
  if (apartment.rating && apartment.reviewsCount && apartment.reviewsCount > 0) {
    base.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: normalizeRatingTo10(apartment.rating),
      bestRating: "10",
      worstRating: "1",
      ratingCount: apartment.reviewsCount,
    };
  }

  // Review array — tylko gdy mamy prawdziwe opinie z Hostify
  if (reviews.length > 0) {
    base.review = reviews.slice(0, 5).map((r) => ({
      "@type": "Review",
      author: { "@type": "Person", name: r.guestName },
      ...(r.date ? { datePublished: r.date } : {}),
      reviewBody: r.text,
      reviewRating: {
        "@type": "Rating",
        ratingValue: r.rating,
        bestRating: "10",
        worstRating: "1",
      },
    }));
  }

  return base;
}

/**
 * Helper do JSON-LD `url` — buduje localized path dla bieżącego apartamentu.
 * Wydzielony żeby JSON-LD body było czytelniejsze.
 */
function canonicalPath(slug: ApartmentSlug, locale: Locale): string {
  return getPathname({
    href: { pathname: "/[apartment]", params: { apartment: slug } },
    locale,
  });
}
