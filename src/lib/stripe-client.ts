import { loadStripe, type Stripe } from "@stripe/stripe-js";

/**
 * Client-side Stripe.js singleton loader (Faza 4 #46).
 *
 * **WAŻNE — tylko Client Components.** Ten plik importuje `@stripe/stripe-js`,
 * który zawiera kod uruchamiany w przeglądarce (wstrzykuje `<script>` Stripe.js
 * do DOM). NIE importować w Server Components ani API routes — od tego jest
 * `@/lib/stripe` (server SDK).
 *
 * Patterns:
 *   - `loadStripe` zwraca `Promise<Stripe | null>`. Resolve gdy Stripe.js
 *     załaduje się w przeglądarce (idempotentnie — Stripe sam cache'uje skrypt
 *     przez `window.Stripe`).
 *   - Trzymamy singleton Promise żeby NIE wywoływać `loadStripe` przy każdym
 *     remount komponentu. Stripe ostrzega o `multiple Stripe.js instances`
 *     w konsoli gdy ktoś tworzy nową instancję per render.
 *
 * Konfiguracja przez env (`NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`):
 *   - W `.env.local` test mode: `pk_test_...`
 *   - W live mode (Faza 7 cleanup): `pk_live_...`
 *   - `NEXT_PUBLIC_` prefix — wbudowywane w bundle przy build → MUSISZ
 *     `npm run build` po zmianie klucza, inaczej stary zostaje w bundle.
 *
 * Use:
 *   ```tsx
 *   "use client";
 *   import { Elements } from "@stripe/react-stripe-js";
 *   import { getStripe } from "../lib/stripe-client";
 *
 *   <Elements stripe={getStripe()} options={{ clientSecret }}>
 *     <PaymentElement />
 *   </Elements>
 *   ```
 */

let _stripePromise: Promise<Stripe | null> | null = null;

/**
 * Zwraca singleton Promise z załadowanego Stripe.js.
 *
 * Pierwsze wywołanie inicjalizuje `loadStripe(publishableKey)`. Kolejne wracają
 * ten sam Promise — żeby `<Elements stripe={...}>` zawsze otrzymywał tę samą
 * instancję (inaczej React widzi nowy reference każdy render → re-mount Elementów).
 *
 * Jeśli `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` nie jest zdefiniowany przy
 * pierwszym wywołaniu, rzucamy błąd — wczesna detekcja błędu deploya
 * (`.env.local` zapomniany / nieprzebudowany bundle).
 */
export function getStripe(): Promise<Stripe | null> {
  if (!_stripePromise) {
    const pk = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
    if (!pk) {
      throw new Error(
        "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is not defined. " +
          "Add it to .env.local and rebuild (format: pk_test_... in test mode, " +
          "pk_live_... in production)."
      );
    }
    _stripePromise = loadStripe(pk);
  }
  return _stripePromise;
}

/** Czy publishable key jest w trybie test (pk_test_*)? Dla TestModeBanner i debugu. */
export const isStripeClientTestMode =
  (process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "").startsWith("pk_test_");
