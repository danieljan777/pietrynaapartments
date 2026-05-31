import Image from "next/image";
import { Users, BedDouble, Bath, Maximize2, Star } from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { normalizeRatingTo10, type Listing } from "../lib/hostify";
import { Link } from "../i18n/navigation";
import { routing } from "../i18n/routing";

interface ApartmentCardProps {
  apartment: Listing;
  /**
   * Opcjonalne query params dopisywane do linku karty.
   * Używane przez `SearchResults`, żeby przejście na stronę apartamentu
   * pre-fillowało BookingWidget wybranymi w wyszukiwarce datami i gośćmi.
   *
   * Format: zwykły query string BEZ wiodącego "?" (np. "checkin=2026-06-01&checkout=2026-06-03&guests=2").
   * Jeśli nie podano, link prowadzi po prostu do `/{slug}`.
   */
  linkParams?: string;
}

/**
 * Karta apartamentu — używana na home i (z linkParams) w SearchResults.
 *
 * Po Fazie 5C #46 — namespace `apartment_card` z ICU plural format dla
 * `bedrooms`/`bathrooms` (PL: "sypialnia" vs "sypialnie", EN: "bedroom" vs "bedrooms").
 *
 * `useTranslations` (synchronous client hook) używamy bo komponent ma `<Link>`
 * (interaktywny) i jest renderowany w server component przez await getListings()
 * pre-fetch. Server component z useTranslations TEŻ działa w next-intl, więc
 * mogę zostawić sync hook bez "use client" — w razie potrzeby Next.js pozna
 * że to RSC. Brak interaktywnego state'u = czysty RSC.
 */
export function ApartmentCard({ apartment, linkParams }: ApartmentCardProps) {
  const t = useTranslations("apartment_card");
  const locale = useLocale();

  // Krok 12 audytu SEO — gdy user jest na EN ("/en/"), link bez prefiksu
  // tracił kontekst językowy. Budujemy prefix locale w client (default
  // locale PL = bez prefiksu, inne z `/{locale}` zgodnie z `as-needed`).
  // Apartament slug nie jest tłumaczony (zostaje `apartament-1`/`-2`).
  const localePrefix = locale === routing.defaultLocale ? "" : `/${locale}`;
  const linkContent = (
    <>
      <div className="relative aspect-[3/2] overflow-hidden bg-neutral-100">
        <Image
          src={
            apartment.coverImage ||
            apartment.images[0]?.url ||
            "/images/apartment-1/jacuzzi.webp"
          }
          alt={apartment.name}
          fill
          // IMAGE DELIVERY FIX (FAZA 9): PSI zgłaszał serwowanie wariantu 750px
          // dla slotu 634×422 (-15.6 KiB). Realna szerokość karty:
          //   - mobile (1 kolumna): ~viewport − padding ≈ 88vw
          //   - desktop md+ (2 kolumny w max-w-7xl): (1280 − 48 − 32)/2 ≈ 600px
          // Zmniejszamy największy hint z 640px → 600px i mobile ze 100vw → 88vw,
          // żeby Next.js dobrał wariant 640w zamiast 750w. Slot 634px pokryty
          // ostro przy DPR=1; dla karty-miniatury DPR=2 jest akceptowalny.
          sizes="(max-width: 768px) 88vw, (max-width: 1280px) 600px, 600px"
          // Cover apartamentu na karcie home — wizytówka klienta. Quality 85
          // (zamiast default 75) daje wyraźnie ostrzejszy obraz przy ~15%
          // większej wadze. AVIF z Next.js zminimalizuje koszt.
          quality={85}
          className="object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute bottom-3 right-3 rounded-sm bg-white/95 backdrop-blur-sm px-3 py-1.5">
          <span className="text-sm font-medium text-brand-primary">
            {t("price_from", {
              price: apartment.basePrice,
              currency: apartment.currency,
            })}
          </span>
          <span className="text-xs text-neutral-500"> {t("per_night")}</span>
        </div>
      </div>

      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-lg font-normal text-brand-primary group-hover:text-brand-accent transition-colors">
            {apartment.name}
          </h3>
          {/*
            Rating + (liczba opinii). Wyświetlany TYLKO gdy Hostify zwróci
            prawdziwą ocenę. Wzorzec wizualny zgodny z chillinlodz.pl —
            wypełniona gwiazdka amber, rating jako tabular-nums (równe
            cyfry), liczba opinii w nawiasach mniejszą czcionką.
          */}
          {apartment.rating &&
            (() => {
              const r10 = normalizeRatingTo10(apartment.rating);
              return (
                <span
                  className="flex shrink-0 items-center gap-1 text-sm pt-1"
                  aria-label={
                    apartment.reviewsCount
                      ? t("rating_aria_with_reviews", {
                          rating: r10.toFixed(2),
                          reviews: apartment.reviewsCount,
                        })
                      : t("rating_aria", { rating: r10.toFixed(2) })
                  }
                >
                  <Star
                    size={14}
                    className="fill-amber-400 text-amber-400"
                    aria-hidden="true"
                  />
                  <span className="font-medium text-neutral-800 tabular-nums">
                    {r10.toFixed(2)}
                  </span>
                  {apartment.reviewsCount ? (
                    <span className="text-xs text-neutral-500">
                      ({apartment.reviewsCount})
                    </span>
                  ) : null}
                </span>
              );
            })()}
        </div>
        <p className="mt-1 text-sm text-neutral-500 line-clamp-2">
          {apartment.shortDescription}
        </p>

        <div className="mt-4 flex items-center gap-4 text-xs text-neutral-400">
          <span className="flex items-center gap-1">
            <Users size={14} />
            {t("guests", { count: apartment.maxGuests })}
          </span>
          <span className="flex items-center gap-1">
            <BedDouble size={14} />
            {apartment.bedrooms} {t("bedrooms", { count: apartment.bedrooms })}
          </span>
          <span className="flex items-center gap-1">
            <Bath size={14} />
            {apartment.bathrooms} {t("bathrooms", { count: apartment.bathrooms })}
          </span>
          {apartment.area && (
            <span className="flex items-center gap-1">
              <Maximize2 size={14} />
              {t("area_unit", { area: apartment.area })}
            </span>
          )}
        </div>
      </div>
    </>
  );

  const className =
    "group block rounded-lg overflow-hidden border border-brand-border transition-all hover:shadow-lg hover:-translate-y-1 bg-white";

  // Z params używamy natywnego `<a>` żeby zachować pełen query string —
  // localized `<Link>` ma typowane params w `{pathname, params}` ale nie
  // wspiera dodatkowych query parametrów obok params route'y. SearchResults
  // pre-fill'uje datami przez query, więc używamy natywnego `<a>`.
  // KROK 12: dodajemy localePrefix żeby user na /en/ został na EN po kliku.
  if (linkParams) {
    return (
      <a
        href={`${localePrefix}/${apartment.slug}?${linkParams}`}
        className={className}
      >
        {linkContent}
      </a>
    );
  }


  return (
    <Link
      href={{
        pathname: "/[apartment]",
        params: { apartment: apartment.slug },
      }}
      className={className}
    >
      {linkContent}
    </Link>
  );
}
