"use client";

import { useState } from "react";
import {
  Elements,
  PaymentElement,
  useStripe,
  useElements,
} from "@stripe/react-stripe-js";
import type {
  StripeElementsOptions,
  StripePaymentElementOptions,
} from "@stripe/stripe-js";
import { Loader2, Lock } from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { getStripe } from "../lib/stripe-client";

/**
 * Embedded checkout flow z Payment Element (Faza 4 #46).
 *
 * Wzorzec: Stripe `clientSecret` mode (zsynchronizowane z PI utworzonym przez
 * /api/stripe/create-intent). Alternatywa to `deferred` mode bez PI z góry —
 * używana przez chillinlodz `UnifiedCheckout`. Wybraliśmy clientSecret mode bo:
 *   1. Pietryna ma prostszy flow (brak vouchera, brak userów, jedna cena server-side).
 *   2. Backend już istnieje (/api/stripe/create-intent zwraca clientSecret).
 *   3. PaymentElement dostaje finalną kwotę z góry → Apple/Google Pay buttons
 *      mają od razu prawidłową cenę bez retry'ów.
 *   4. Eliminuje race condition gdy user kliknie "Zapłać" zanim form gościa
 *      jest zwalidowany — w deferred mode trzeba pilnować kolejności.
 *
 * Struktura:
 *   - `<PietrynaCheckout>` — outer wrapper z `<Elements>` providerem.
 *   - `<CheckoutForm>` (inner) — useStripe/useElements + PaymentElement + submit.
 *
 * Flow przepływu kontroli:
 *   1. RezerwacjaForm dostaje clientSecret + paymentIntentId + bookingId z create-intent.
 *   2. Renderuje `<PietrynaCheckout clientSecret={...} ...>`.
 *   3. PaymentElement renderuje się in-page (karta/BLIK/P24/Apple/Google Pay).
 *   4. User klika "Zapłać X PLN" → confirmPayment z `return_url`.
 *   5. Stripe redirectuje na return_url z params `?payment_intent=pi_...&payment_intent_client_secret=...&redirect_status=succeeded`.
 *   6. Webhook payment_intent.succeeded (asynchronicznie) → markBookingPaid + maile.
 *
 * UWAGA — `return_url` MUSI być absolute URL z protokołem. Stripe odrzuci
 * relative path błędem `Cannot use a relative URL in confirmPayment`.
 */

interface PietrynaCheckoutProps {
  clientSecret: string;
  totalGr: number;
  currency: string;
  bookingId: string;
  /**
   * Bazowa ścieżka URL sukcesu, bez parametrów. Stripe sam doda
   * `?payment_intent=...&payment_intent_client_secret=...&redirect_status=...`.
   * Przykład: `/rezerwacja/sukces`.
   */
  successPath: string;
  /** Callback gdy user chce wrócić do edycji danych gościa. */
  onCancel?: () => void;
}

export function PietrynaCheckout({
  clientSecret,
  totalGr,
  currency,
  bookingId,
  successPath,
  onCancel,
}: PietrynaCheckoutProps) {
  // Po Fazie 5D #46 — Stripe Elements `locale` dynamic.
  // PL → "pl", EN → "en" (Stripe wspiera oba natywnie).
  const locale = useLocale();
  const stripeLocale = locale === "en" ? "en" : "pl";

  // `appearance` — visual tuning Stripe Elements pod brand Pietryny.
  // Dokumentacja: https://stripe.com/docs/elements/appearance-api
  const options: StripeElementsOptions = {
    clientSecret,
    locale: stripeLocale,
    appearance: {
      theme: "stripe",
      variables: {
        // Główne kolory pasujące do brand Pietryny (`brand-accent`, `brand-primary`)
        colorPrimary: "#8b6f47", // brand-accent (przybliżenie z Tailwind config)
        colorBackground: "#ffffff",
        colorText: "#2b2b37",
        colorDanger: "#dc2626",
        fontFamily: "var(--font-body), system-ui, sans-serif",
        fontSizeBase: "14px",
        borderRadius: "8px",
      },
      rules: {
        ".Input": {
          border: "1px solid #e5e7eb",
          padding: "12px 16px",
        },
        ".Input:focus": {
          borderColor: "#8b6f47",
          boxShadow: "0 0 0 1px #8b6f47",
        },
      },
    },
  };

  return (
    <Elements stripe={getStripe()} options={options}>
      <CheckoutForm
        totalGr={totalGr}
        currency={currency}
        bookingId={bookingId}
        successPath={successPath}
        onCancel={onCancel}
      />
    </Elements>
  );
}

interface CheckoutFormProps {
  totalGr: number;
  currency: string;
  bookingId: string;
  successPath: string;
  onCancel?: () => void;
}

/**
 * Inner form component — używa hooków useStripe/useElements które wymagają
 * obecności w drzewie `<Elements>` providera. Stąd separacja na outer/inner.
 *
 * Submit flow:
 *   1. Walidacja inputs przez Stripe (`elements.submit()` — opcjonalne ale daje
 *      wcześniejsze błędy klientowi przed confirmPayment).
 *   2. `stripe.confirmPayment({elements, confirmParams: {return_url}})` — Stripe
 *      przetwarza płatność: dla karty robi 3DS jeśli wymagane, dla BLIK pokazuje
 *      modal kod, dla P24 redirectuje na banki itd.
 *   3. Jeśli wszystko OK → Stripe robi window.location.href = return_url.
 *      My nigdy nie dochodzimy do kodu po confirmPayment (browser już na sukcesie).
 *   4. Jeśli error klienta (karta odrzucona, wrong cvv) → resolve z `error` polem,
 *      pokazujemy alert i pozwalamy spróbować ponownie.
 */
function CheckoutForm({
  totalGr,
  currency,
  bookingId,
  successPath,
  onCancel,
}: CheckoutFormProps) {
  // Po Fazie 5D #46 — pełna lokalizacja błędów płatności.
  const t = useTranslations("reservation.payment");

  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Opcje PaymentElement — pełen layout, wszystkie metody włączone.
  // Defaults od Stripe są dobre, ale doprecyzowujemy `layout` dla spójnego UX.
  const paymentElementOptions: StripePaymentElementOptions = {
    layout: { type: "tabs", defaultCollapsed: false },
    // `defaultValues.billingDetails` nie podajemy — Stripe sam zbierze z karty.
    // `business.name` pokazane przy potwierdzeniu Apple Pay / Google Pay.
    business: { name: "Pietryna Apartments" },
  };

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (!stripe || !elements) {
      // Stripe.js jeszcze się ładuje. Theoretically nie powinno się zdarzyć,
      // bo button jest disabled przez `!stripe`. Defensywnie.
      setError(t("loading_error"));
      return;
    }

    setSubmitting(true);

    // `elements.submit()` waliduje wszystkie inputs PaymentElement przed
    // sending do Stripe. Daje user wcześniejszy feedback (np. brak CVV).
    const { error: submitError } = await elements.submit();
    if (submitError) {
      // Stripe.js native messages są już lokalizowane przez `locale` w
      // Elements opcjach (PL/EN) — bierzemy je gdy są, fallback do nasze klucze.
      setError(submitError.message || t("validation_error"));
      setSubmitting(false);
      return;
    }

    // `return_url` MUSI być absolute URL. window.location.origin bierze
    // protokoły poprawnie (http://localhost:3000 lokalnie, https://...
    // w prod). Path z props — RezerwacjaForm przekazuje już localized path:
    //   PL: /rezerwacja/sukces
    //   EN: /en/booking/success
    const returnUrl = `${window.location.origin}${successPath}`;

    const { error: confirmError } = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: returnUrl,
      },
    });

    // Jeśli dotarliśmy tu, to confirmPayment NIE zrobiło redirectu (czyli
    // wystąpił błąd lub user anulował). Sukces oznacza że browser już jest
    // na return_url i ten kod nie wykonuje się.
    if (confirmError) {
      if (
        confirmError.type === "card_error" ||
        confirmError.type === "validation_error"
      ) {
        // Stripe.js native message (lokalizowane przez `locale` Elements)
        // gdy dostępne; fallback do naszego klucza.
        setError(confirmError.message || t("card_error"));
      } else {
        // Inne błędy (api_error, idempotency_error, rate_limit_error...) —
        // pokazujemy generic message, szczegóły w konsoli.
        console.error("[PietrynaCheckout] confirmPayment error:", confirmError);
        setError(t("generic_error"));
      }
    }
    setSubmitting(false);
  }

  const totalPln = totalGr / 100;
  // BCP-47 locale tag dla formatowania kwoty — pl-PL wybiera spację jako
  // separator tysięcy, en-GB przecinek. Czyste, lokalnie poprawne wyświetlenie.
  const numberLocale = useLocale() === "en" ? "en-GB" : "pl-PL";
  const formattedTotal = totalPln.toLocaleString(numberLocale);

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <PaymentElement options={paymentElementOptions} />

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || !stripe || !elements}
        className={`w-full inline-flex items-center justify-center gap-2 rounded-lg py-3.5 text-sm font-medium text-white transition-all ${
          submitting || !stripe || !elements
            ? "bg-neutral-300 cursor-not-allowed"
            : "bg-brand-accent hover:bg-brand-accent-hover"
        }`}
      >
        {submitting ? (
          <>
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            <span>{t("submit_loading")}</span>
          </>
        ) : (
          <>
            <Lock size={14} aria-hidden="true" />
            <span>
              {t("submit", { amount: formattedTotal, currency })}
            </span>
          </>
        )}
      </button>

      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          disabled={submitting}
          className="w-full text-center text-xs text-neutral-500 hover:text-neutral-800 transition-colors py-2"
        >
          ← {t("cancel")}
        </button>
      )}

      <p className="text-center text-xs text-neutral-500">
        {t("secure_notice", { bookingId })}
      </p>
    </form>
  );
}
