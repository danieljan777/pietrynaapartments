import Stripe from "stripe";

/**
 * Server-side Stripe SDK singleton.
 *
 * Klucz `STRIPE_SECRET_KEY` MUSI być zdefiniowany w `.env.local`. W trybie
 * test zaczyna się od `sk_test_...`, w live od `sk_live_...`. Klucz jest
 * tajny — nigdy nie eksportowany do klienta, używany tylko w API routes
 * i Server Components.
 *
 * `apiVersion` celowo nie hardcodowany — pozwalamy SDK użyć swojej
 * domyślnej wersji (zgodnej z timestampem release SDK). Pinning wersji
 * API to optymalizacja na poziomie firm z setkami webhooków, nie dla nas.
 */

if (!process.env.STRIPE_SECRET_KEY) {
  throw new Error(
    "STRIPE_SECRET_KEY is not defined. Add it to .env.local " +
      "(format: sk_test_... in test mode, sk_live_... in production)."
  );
}

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
  // Najlepsze praktyki: tagujemy nasze requesty, żeby w Stripe Logs widać
  // było że ruch idzie z tej aplikacji. Pomocne przy debugowaniu wielu
  // środowisk (lokalne dev / cPanel staging / live).
  appInfo: {
    name: "pietrynaapartments-next",
    url: "https://pietrynaapartments.pl",
  },
  typescript: true,
});

/** Czy klucz jest w trybie test (sk_test_*)? Przydatne do warunkowych logów. */
export const isStripeTestMode =
  process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_") ?? false;

/**
 * Identyfikator marki/strony — zapisywany w `metadata.site` każdego
 * Stripe Checkout Session i PaymentIntent. Używany do filtrowania
 * eventów w webhook handler.
 *
 * KONTEKST:
 *   CHILLINLODZ Sp. z o.o. (operator) prowadzi DWIE marki:
 *     - pietrynaapartments.pl
 *     - chillinlodz.pl
 *   Obie używają TEGO SAMEGO konta Stripe — czyli każdy event płatniczy
 *   trafia do WSZYSTKICH webhook endpointów obu marek. Bez filtra:
 *     - nasz webhook dostaje eventy chillinlodz → ignoruje (incompatible
 *       metadata schema) → 200 OK ale niepotrzebny noise w logach
 *     - chillinlodz webhook dostaje nasze eventy → potencjalnie crashuje
 *       (jak widzieliśmy w 500 errach na ich endpoint)
 *
 *   `metadata.site` pozwala każdemu webhookowi early-returnować eventy
 *   "obcej" marki, zachowując clean separation.
 */
export const SITE_ID = "pietrynaapartments.pl";
