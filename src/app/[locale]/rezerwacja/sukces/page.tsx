import type { Metadata } from "next";
import { CheckCircle2, AlertCircle } from "lucide-react";
import { getTranslations , setRequestLocale} from "next-intl/server";
import { stripe } from "../../../../lib/stripe";
import { CONTACT } from "../../../../data/contact";
import { Link } from "../../../../i18n/navigation";
import type { Locale } from "../../../../i18n/routing";

interface PageProps {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{
    // LEGACY (Stripe Checkout Session) — do usunięcia w Fazie 7 #46
    session_id?: string;
    // NEW (Payment Element flow) — Faza 4 #46
    payment_intent?: string;
    payment_intent_client_secret?: string;
    redirect_status?: string;
  }>;
}

interface BookingDetails {
  apartmentName: string;
  checkin: string;
  checkout: string;
  guests: string;
  total: number;
  currency: string;
  customerEmail: string;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({
    locale,
    namespace: "reservation.success",
  });
  return {
    title: t("meta_title"),
    robots: { index: false, follow: false },
  };
}

/**
 * Strona po sukcesie płatności — obsługuje OBA flow równolegle:
 *   - Payment Element (Faza 4 #46): ?payment_intent=...&payment_intent_client_secret=...&redirect_status=succeeded
 *   - Stripe Checkout legacy: ?session_id={CHECKOUT_SESSION_ID}
 *
 * Po Fazie 5D #46 — pełna lokalizacja PL/EN. Strona nie indeksowana
 * (`robots: noindex`), więc canonical alternates niepotrzebne.
 *
 * Server-side pobieramy szczegóły ze Stripe API żeby wyświetlić podsumowanie.
 * Nie polegamy na URL params bo klient mógłby je sfabrykować.
 *
 * UWAGA: faktyczne markBookingPaid + email do klienta zrobi WEBHOOK
 * (payment_intent.succeeded / checkout.session.completed), nie ta strona —
 * bo klient mógłby zamknąć browser przed dotarciem tu, a webhook od Stripe
 * przyjdzie zawsze. Ta strona jest tylko UX confirmation dla klienta.
 */
export default async function RezerwacjaSukcesPage({
  params,
  searchParams,
}: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tSuccess = await getTranslations({
    locale,
    namespace: "reservation.success",
  });
  const tFailed = await getTranslations({
    locale,
    namespace: "reservation.failed",
  });
  const tProcessing = await getTranslations({
    locale,
    namespace: "reservation.processing",
  });
  const tCommon = await getTranslations({ locale, namespace: "common" });

  const sp = await searchParams;
  const {
    session_id: sessionId,
    payment_intent: paymentIntentId,
    redirect_status: redirectStatus,
  } = sp;

  let bookingDetails: BookingDetails | null = null;
  let paymentFailed = false;
  let paymentProcessing = false;

  // ── NEW flow: Payment Element ─────────────────────────────────────
  if (paymentIntentId) {
    try {
      const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
      const md = pi.metadata || {};

      if (pi.status === "succeeded") {
        bookingDetails = {
          apartmentName:
            md.apartmentSlug === "apartament-2"
              ? "Apartament 1B"
              : "Apartament 1A",
          checkin: md.checkin || "—",
          checkout: md.checkout || "—",
          guests: md.guests || "—",
          total: pi.amount / 100,
          currency: pi.currency.toUpperCase(),
          customerEmail: md.customerEmail || pi.receipt_email || "",
        };
      } else if (pi.status === "processing") {
        paymentProcessing = true;
      } else {
        paymentFailed = true;
      }
    } catch (err) {
      console.error(
        "[rezerwacja/sukces] retrieve PaymentIntent failed:",
        err
      );
    }
  }
  // ── LEGACY flow: Stripe Checkout Session ─────────────────────────
  else if (sessionId) {
    try {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      const md = session.metadata || {};
      bookingDetails = {
        apartmentName:
          md.apartmentSlug === "apartament-2"
            ? "Apartament 1B"
            : "Apartament 1A",
        checkin: md.checkin || "—",
        checkout: md.checkout || "—",
        guests: md.guests || "—",
        total: session.amount_total ? session.amount_total / 100 : 0,
        currency: (session.currency || "pln").toUpperCase(),
        customerEmail:
          session.customer_email || session.customer_details?.email || "",
      };
    } catch (err) {
      console.error("[rezerwacja/sukces] retrieve Session failed:", err);
    }
  }

  // ── Render: payment processing (case rzadki, async metody) ───────
  if (paymentProcessing) {
    return (
      <div className="pt-32 pb-20 min-h-[60vh]">
        <div className="mx-auto max-w-2xl px-6 lg:px-8">
          <div className="text-center mb-10">
            <Loader2Icon />
            <h1 className="text-3xl md:text-4xl text-brand-primary font-light">
              {tProcessing("title")}
            </h1>
            <p className="mt-4 text-neutral-600 leading-relaxed">
              {tProcessing("message")}
            </p>
            <p className="mt-4 text-sm text-neutral-500">
              {tSuccess("contact_info_prefix")}{" "}
              <a
                href={`tel:${CONTACT.phone}`}
                className="text-brand-accent hover:text-brand-primary border-b border-brand-accent transition-colors"
              >
                {CONTACT.phoneFormatted}
              </a>
              .
            </p>
          </div>
          <div className="text-center">
            <Link
              href="/"
              className="inline-block rounded-sm bg-brand-accent px-8 py-3 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
            >
              {tCommon("back_home")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ── Render: payment failed (klient powinien spróbować ponownie) ──
  if (
    paymentFailed ||
    (redirectStatus && redirectStatus !== "succeeded" && !bookingDetails)
  ) {
    return (
      <div className="pt-32 pb-20 min-h-[60vh]">
        <div className="mx-auto max-w-2xl px-6 lg:px-8">
          <div className="text-center mb-10">
            <AlertCircle
              size={64}
              className="mx-auto text-red-500 mb-6"
              strokeWidth={1.25}
              aria-hidden="true"
            />
            <h1 className="text-3xl md:text-4xl text-brand-primary font-light">
              {tFailed("title")}
            </h1>
            <p className="mt-4 text-neutral-600 leading-relaxed">
              {tFailed("message")}
            </p>
            <p className="mt-4 text-sm">
              <a
                href={`tel:${CONTACT.phone}`}
                className="text-brand-accent hover:text-brand-primary border-b border-brand-accent transition-colors"
              >
                {CONTACT.phoneFormatted}
              </a>
            </p>
          </div>
          <div className="text-center">
            <Link
              href="/"
              className="inline-block rounded-sm bg-brand-accent px-8 py-3 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
            >
              {tCommon("back_home")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ── Render: sukces (default + happy path) ─────────────────────────
  return (
    <div className="pt-32 pb-20 min-h-[60vh]">
      <div className="mx-auto max-w-2xl px-6 lg:px-8">
        <div className="text-center mb-10">
          <CheckCircle2
            size={64}
            className="mx-auto text-brand-accent mb-6"
            strokeWidth={1.25}
            aria-hidden="true"
          />
          <h1 className="text-3xl md:text-4xl text-brand-primary font-light">
            {tSuccess("title")}
          </h1>
          <p className="mt-4 text-neutral-600 leading-relaxed">
            {bookingDetails?.customerEmail ? (
              <>
                {tSuccess("subtitle_with_email")}{" "}
                <strong className="text-brand-primary">
                  {bookingDetails.customerEmail}
                </strong>
                .
              </>
            ) : (
              tSuccess("subtitle_no_email")
            )}
          </p>
        </div>

        {bookingDetails && (
          <div className="rounded-xl border border-brand-border bg-white p-6 md:p-8">
            <h2 className="text-sm font-medium uppercase tracking-wider text-neutral-400 mb-5">
              {tSuccess("details_title")}
            </h2>
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between border-b border-brand-border pb-3">
                <dt className="text-neutral-500">{tSuccess("apartment")}</dt>
                <dd className="text-brand-primary font-medium">
                  {bookingDetails.apartmentName}
                </dd>
              </div>
              <div className="flex justify-between border-b border-brand-border pb-3">
                <dt className="text-neutral-500">
                  {/* Reuse z reservation.summary */}
                  <SummaryDt locale={locale} tKey="checkin" />
                </dt>
                <dd className="text-neutral-800 tabular-nums">
                  {bookingDetails.checkin}
                </dd>
              </div>
              <div className="flex justify-between border-b border-brand-border pb-3">
                <dt className="text-neutral-500">
                  <SummaryDt locale={locale} tKey="checkout" />
                </dt>
                <dd className="text-neutral-800 tabular-nums">
                  {bookingDetails.checkout}
                </dd>
              </div>
              <div className="flex justify-between border-b border-brand-border pb-3">
                <dt className="text-neutral-500">
                  <SummaryDt locale={locale} tKey="guests" />
                </dt>
                <dd className="text-neutral-800 tabular-nums">
                  {bookingDetails.guests}
                </dd>
              </div>
              <div className="flex justify-between pt-1">
                <dt className="text-brand-primary font-medium">
                  {tSuccess("paid")}
                </dt>
                <dd className="text-brand-primary font-medium tabular-nums">
                  {bookingDetails.total} {bookingDetails.currency}
                </dd>
              </div>
            </dl>
          </div>
        )}

        <div className="mt-10 text-center">
          <p className="text-sm text-neutral-600 leading-relaxed mb-6">
            {tSuccess("contact_info_prefix")}{" "}
            <a
              href={`tel:${CONTACT.phone}`}
              className="text-brand-accent hover:text-brand-primary border-b border-brand-accent transition-colors"
            >
              {CONTACT.phoneFormatted}
            </a>
            .
          </p>
          <Link
            href="/"
            className="inline-block rounded-sm bg-brand-accent px-8 py-3 text-sm font-medium text-white transition-all hover:bg-brand-accent-hover"
          >
            {tCommon("back_home")}
          </Link>
        </div>
      </div>
    </div>
  );
}

/**
 * Helper sub-component dla reusowania `reservation.summary` labels
 * (checkin / checkout / guests). Każdy element wymaga osobnego await
 * getTranslations dla namespace przy server async pattern — wydzielamy
 * w sub-component żeby parent był czytelny.
 */
async function SummaryDt({
  locale,
  tKey,
}: {
  locale: Locale;
  tKey: "checkin" | "checkout" | "guests";
}) {
  const t = await getTranslations({
    locale,
    namespace: "reservation.summary",
  });
  return <>{t(tKey)}</>;
}

/**
 * Animowany spinner dla case 'processing'. Inline SVG z `animate-spin`.
 */
function Loader2Icon() {
  return (
    <div className="flex justify-center mb-6">
      <svg
        className="animate-spin h-16 w-16 text-brand-accent"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M21 12a9 9 0 1 1-6.219-8.56" />
      </svg>
    </div>
  );
}
