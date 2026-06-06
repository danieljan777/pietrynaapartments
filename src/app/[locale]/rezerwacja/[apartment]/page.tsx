import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations , setRequestLocale} from "next-intl/server";
import { getListingBySlug, calculatePrice } from "../../../../lib/hostify";
import { RezerwacjaForm } from "../../../../components/RezerwacjaForm";
import { Link } from "../../../../i18n/navigation";
import { getAlternates } from "../../../../i18n/seo";
import type { Locale } from "../../../../i18n/routing";
import { getCurrentUser } from "../../../../lib/auth";
import { getActiveVoucherForUser } from "../../../../lib/voucher";

const APARTMENT_SLUGS = ["apartament-1", "apartament-2"] as const;
type ApartmentSlug = (typeof APARTMENT_SLUGS)[number];

export const dynamicParams = false;

export function generateStaticParams() {
  return APARTMENT_SLUGS.map((apartment) => ({ apartment }));
}

interface PageProps {
  params: Promise<{ apartment: string; locale: Locale }>;
  searchParams: Promise<{
    checkin?: string;
    checkout?: string;
    guests?: string;
    cancelled?: string;
  }>;
}

function isApartmentSlug(value: string): value is ApartmentSlug {
  return (APARTMENT_SLUGS as readonly string[]).includes(value);
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { apartment: slug, locale } = await params;
  const t = await getTranslations({ locale, namespace: "reservation_page" });

  if (!isApartmentSlug(slug)) {
    return {
      title: t("meta_title_fallback"),
      robots: { index: false, follow: false },
    };
  }
  const apartment = await getListingBySlug(slug);
  const name = apartment?.name || slug;

  return {
    title: t("meta_title", { name }),
    description: t("meta_description", { name }),
    // Strona transakcyjna — nie powinna być indeksowana w Google
    robots: { index: false, follow: false },
    alternates: getAlternates({
      href: {
        pathname: "/rezerwacja/[apartment]",
        params: { apartment: slug },
      },
      locale,
    }),
  };
}

/**
 * Strona checkout — formularz rezerwacji + Payment Element (Faza 4+5D #46).
 *
 * FLOW (po Fazie 4 — Payment Element):
 *   1. Klient klika "Zarezerwuj" w BookingWidget na `/apartament-X`
 *      (z wybranymi datami, gośćmi).
 *   2. Trafia tutaj — `/rezerwacja/[slug]?...` (PL) / `/en/booking/[slug]?...` (EN)
 *   3. Server pobiera authoritative cenę z Hostify i renderuje formularz
 *      z pre-fillowanymi datami + breakdown ceny.
 *   4. Klient wypełnia formularz, klika "Przejdź do płatności" →
 *      RezerwacjaForm wywołuje create-intent + renderuje PaymentElement in-page.
 *   5. Po confirmPayment Stripe robi redirect na `/rezerwacja/sukces`
 *      (lub URL z `cancelled=1` jeśli klient anulował przed confirm).
 *
 * Po Fazie 5D #46 — pełna lokalizacja PL/EN przez `getTranslations`.
 * Linki używają `<Link>` z `@/i18n/navigation` (localized routes).
 */
export default async function RezerwacjaPage({
  params,
  searchParams,
}: PageProps) {
  const { apartment: slug, locale } = await params;
  if (!isApartmentSlug(slug)) {
    notFound();
  }

  const apartment = await getListingBySlug(slug);
  if (!apartment) {
    notFound();
  }

  const t = await getTranslations({ locale, namespace: "reservation_page" });
  const tCard = await getTranslations({ locale, namespace: "apartment_card" });

  const { checkin, checkout, guests, cancelled } = await searchParams;

  // Walidacja query — bez dat lub guests nie ma sensu kontynuować
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  const guestsNum = guests ? Number(guests) : NaN;
  const datesValid =
    typeof checkin === "string" &&
    typeof checkout === "string" &&
    dateRe.test(checkin) &&
    dateRe.test(checkout) &&
    new Date(checkout) > new Date(checkin);
  const guestsValid =
    Number.isInteger(guestsNum) && guestsNum >= 1 && guestsNum <= 3;

  if (!datesValid || !guestsValid) {
    return (
      <div className="pt-32 pb-20">
        <div className="mx-auto max-w-2xl px-6 lg:px-8 text-center">
          <h1 className="text-3xl md:text-4xl text-brand-primary font-light">
            {t("no_data_title")}
          </h1>
          <p className="mt-4 text-neutral-600 leading-relaxed">
            {t("no_data_message")}
          </p>
          <Link
            href={{
              pathname: "/[apartment]",
              params: { apartment: slug },
            }}
            className="mt-8 inline-block rounded-sm bg-brand-accent px-8 py-3 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
          >
            {t("back_to_apartment", { name: apartment.name })}
          </Link>
        </div>
      </div>
    );
  }

  // Cena z Hostify (authoritative, server-side)
  const quote = await calculatePrice(apartment.id, checkin, checkout, guestsNum);
  const priceFailed = !quote.success || quote.total <= 0;

  // Defensywna korekta total — Hostify czasem zwraca total === accommodation
  // (bez opłaty za sprzątanie). Stosujemy tę samą logikę co w BookingWidget:
  // bierzemy MAX(quote.total, accommodation + cleaningFee).
  const correctedTotal = quote.success
    ? Math.max(quote.total, quote.accommodation + quote.cleaningFee)
    : quote.total;

  // ── Voucher #53, Sub-faza 5B — auth state + active voucher ─────
  //
  // Pobieramy zalogowanego usera + jego aktywny welcome voucher SERVER-SIDE,
  // żeby przekazać jako prop do RezerwacjaForm. Dzięki temu form od razu
  // wie:
  //   - czy pokazać checkbox "Utwórz konto" (NIE pokazujemy zalogowanym)
  //   - czy auto-fill imię/email/telefon (z user)
  //   - czy pokazać "Voucher zastosowany -5%" w summary (gdy activeVoucher)
  //   - czy pokazać input "Mam voucher" (tylko zalogowanym)
  //
  // Try/catch defensywnie — gdyby AUTH_SECRET nie był ustawiony lub jakaś
  // inna chochlika w auth, lepiej dalej pokazać form jako guest, niż crashować
  // całą stronę rezerwacji (KRYTYCZNY flow biznesowy — guest checkout
  // zawsze musi działać).
  let currentUser = null;
  try {
    currentUser = await getCurrentUser();
  } catch (err) {
    console.error("[rezerwacja] getCurrentUser failed:", err);
  }
  const activeVoucher = currentUser
    ? getActiveVoucherForUser(currentUser.id)
    : null;

  return (
    <div className="pt-32 pb-20">
      <div className="mx-auto max-w-3xl px-6 lg:px-8">
        <header className="mb-10">
          <p className="text-xs md:text-sm font-medium tracking-[0.4em] text-brand-accent uppercase mb-3">
            {t("eyebrow")}
          </p>
          <h1 className="text-3xl md:text-4xl text-brand-primary font-light">
            {apartment.name}
          </h1>
          <p className="mt-3 text-neutral-500 text-sm">
            {t("stay_info", {
              checkin,
              checkout,
              guests: tCard("guests", { count: guestsNum }),
            })}
          </p>
        </header>

        {cancelled === "1" && (
          <div
            role="alert"
            className="mb-8 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
          >
            {t("cancelled_message")}
          </div>
        )}

        {priceFailed ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-6 text-sm text-red-800"
          >
            <p className="font-medium mb-2">{t("price_failed_title")}</p>
            <p>{t("price_failed_message")}</p>
            <Link
              href={{
                pathname: "/[apartment]",
                params: { apartment: slug },
              }}
              className="mt-4 inline-block rounded-sm bg-brand-accent px-6 py-2.5 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
            >
              {t("back_to_apartment", { name: apartment.name })}
            </Link>
          </div>
        ) : (
          <RezerwacjaForm
            apartmentSlug={slug}
            apartmentName={apartment.name}
            // Miniaturka apartamentu do sticky sidebar "Podsumowanie".
            // Preferujemy lokalny override (SLUG_TO_COVER_IMAGE — wybór
            // celowy okładki niezależnie od kolejności w Hostify), fallback
            // do pierwszego zdjęcia z Hostify gdy brak override.
            // Undefined gdy ani jedno ani drugie (rzadkie) — sidebar
            // renderuje się bez miniaturki (gracefully).
            apartmentImage={apartment.coverImage ?? apartment.images[0]?.url}
            checkin={checkin}
            checkout={checkout}
            guests={guestsNum}
            quote={{
              accommodation: quote.accommodation,
              cleaningFee: quote.cleaningFee,
              total: correctedTotal,
              nights: quote.nights,
              perNight: quote.perNight,
              currency: quote.currency,
            }}
            // Voucher #53, Sub-faza 5B — SSR-driven user/voucher.
            // Plain serializable obiekty żeby Next.js mógł je przesłać
            // do client component (nie można przekazać Date / Map / func).
            user={
              currentUser
                ? {
                    firstName: currentUser.firstName,
                    lastName: currentUser.lastName,
                    email: currentUser.email,
                    phone: currentUser.phone,
                  }
                : null
            }
            activeVoucher={
              activeVoucher
                ? {
                    code: activeVoucher.code,
                    percentage: activeVoucher.percentage,
                  }
                : null
            }
          />
        )}

        <p className="mt-10 text-xs text-neutral-400 leading-relaxed">
          {t("footer_disclaimer")}
        </p>
      </div>
    </div>
  );
}
