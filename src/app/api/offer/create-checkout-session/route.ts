import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import {
  toStripeMetadata,
  calcNights,
  MetadataValidationError,
  type RawBookingMetadata,
} from "../../../../lib/stripe-metadata";
import { SITE_ID } from "../../../../lib/stripe";
import { getListingBySlug, isAvailable } from "../../../../lib/hostify";
import {
  getOfferByToken,
  getOfferRedeemability,
  parseOfferExtras,
  setOfferBookingIdIfNull,
  setOfferSessionId,
  type OfferRow,
} from "../../../../lib/offers";

/**
 * POST /api/offer/create-checkout-session
 *
 * Dedykowany checkout dla OFERT INDYWIDUALNYCH (moduł cockpit „Oferty").
 * Osobny od /api/stripe/create-intent, bo standardowy endpoint ma kontrolę
 * ceny (PRICE_MISMATCH), która celowo odrzuciłaby cenę promocyjną. Tutaj
 * ŹRÓDŁEM PRAWDY jest tabela `offers` — cena, daty, apartament i dane klienta
 * są czytane z bazy, nie z przeglądarki.
 *
 * Flow:
 *   1. Klient otwiera /pl/oferta/[token], klika „Przejdź do płatności".
 *   2. Endpoint czyta ofertę z DB (cena = promo_total_gr), weryfikuje
 *      dostępność (chyba że blocked=1 — termin trzymamy ręcznie).
 *   3. Buduje metadata (source=direct_admin + offerToken) i Embedded Checkout Session.
 *   4. Po płatności webhook checkout.session.completed:
 *        - (gdy blocked) zdejmuje blokadę kalendarza,
 *        - tworzy rezerwację w Hostify,
 *        - oznacza ofertę jako 'paid'.
 *
 * Body (JSON):
 *   {
 *     token: string,
 *     guest?: { firstName, lastName, email, phone, notes },
 *     terms_accepted_at?: string   // ISO timestamp
 *   }
 *
 * Returns: { clientSecret, sessionId, bookingId }
 */

const isValidEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

const trustedSiteUrl = () => {
  const raw = process.env.SITE_URL || "https://pietrynaapartments.pl";
  try {
    const url = new URL(raw);
    return `${url.protocol}//${url.host}`;
  } catch {
    return "https://pietrynaapartments.pl";
  }
};

function normalizeToE164(phone: string): string {
  const stripped = phone.replace(/[\s\-()]/g, "");
  if (stripped.startsWith("+")) return stripped;
  if (stripped.startsWith("48") && stripped.length === 11) return `+${stripped}`;
  return `+48${stripped}`;
}

/**
 * Generuje booking_id dla oferty na podstawie sequential_number.
 * Stabilny — ten sam offer zawsze produkuje ten sam ID.
 * Format: PIET-YYYY-NNNNN zgodny z RE_BOOKING_ID w stripe-metadata.
 */
function deriveOfferBookingId(offer: Pick<OfferRow, "sequential_number" | "created_at">): string {
  const year = new Date(offer.created_at + "Z").getUTCFullYear();
  return `PIET-${year}-${String(offer.sequential_number).padStart(5, "0")}`;
}

interface OfferCheckoutBody {
  token?: string;
  guest?: {
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    notes?: string;
  };
  terms_accepted_at?: string;
}

export async function POST(req: NextRequest) {
  let body: OfferCheckoutBody;
  try {
    body = (await req.json()) as OfferCheckoutBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    const token = body.token?.trim();
    if (!token) {
      return NextResponse.json(
        { error: "Brak tokenu oferty.", code: "MISSING_TOKEN" },
        { status: 400 },
      );
    }

    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey) {
      return NextResponse.json(
        { error: "Server misconfiguration — missing STRIPE_SECRET_KEY" },
        { status: 500 },
      );
    }

    // ── Wczytanie oferty (źródło prawdy) ─────────────────────────────
    let offer: OfferRow | null;
    try {
      offer = getOfferByToken(token);
    } catch (e) {
      console.error("[offer-checkout] getOfferByToken failed:", e);
      return NextResponse.json(
        { error: "Błąd odczytu oferty. Spróbuj ponownie." },
        { status: 503 },
      );
    }
    if (!offer) {
      return NextResponse.json(
        { error: "Oferta nie istnieje lub link jest nieprawidłowy.", code: "OFFER_NOT_FOUND" },
        { status: 404 },
      );
    }

    // ── Czy ofertę można jeszcze opłacić ─────────────────────────────
    const redeem = getOfferRedeemability(offer);
    if (!redeem.ok) {
      return NextResponse.json(
        { error: redeem.message, code: `OFFER_${redeem.reason.toUpperCase()}` },
        { status: 409 },
      );
    }

    // ── Apartament + zgodność slug ↔ id ──────────────────────────────
    let apartment: Awaited<ReturnType<typeof getListingBySlug>>;
    try {
      apartment = await getListingBySlug(offer.apartment_slug);
    } catch (e) {
      console.error("[offer-checkout] getListingBySlug failed:", e);
      return NextResponse.json(
        { error: "Błąd komunikacji z Hostify. Spróbuj ponownie." },
        { status: 503 },
      );
    }
    if (!apartment || String(apartment.id) !== String(offer.apartment_id)) {
      console.warn(
        `[offer-checkout] apartment mismatch: slug=${offer.apartment_slug} ` +
          `offer.apartment_id=${offer.apartment_id} apartment.id=${apartment?.id}`,
      );
      return NextResponse.json(
        { error: "Apartament z oferty jest niedostępny. Skontaktuj się z nami.", code: "APARTMENT_MISMATCH" },
        { status: 409 },
      );
    }

    const nights = calcNights(offer.checkin, offer.checkout);
    if (nights !== offer.nights) {
      console.warn(
        `[offer-checkout] nights mismatch offer=${offer.nights} calc=${nights} token=${token}`,
      );
    }

    // ── Dostępność terminu ───────────────────────────────────────────
    // Gdy blocked=1, kalendarz pokazuje 'unavailable' — my trzymamy ten
    // termin dla klienta, webhook zdejmie blokadę przed rezerwacją.
    if (!offer.blocked) {
      let avail = false;
      try {
        avail = await isAvailable(String(apartment.id), offer.checkin, offer.checkout);
      } catch (e) {
        console.error("[offer-checkout] availability check failed:", e);
        return NextResponse.json(
          { error: "Tymczasowy problem z weryfikacją dostępności. Spróbuj ponownie." },
          { status: 503 },
        );
      }
      if (!avail) {
        return NextResponse.json(
          {
            error:
              "Wybrany termin nie jest już dostępny. Skontaktuj się z nami, aby ustalić nowy termin.",
            code: "NOT_AVAILABLE",
          },
          { status: 409 },
        );
      }
    }

    // ── Dane klienta (oferta jako baza, dozwolone nadpisanie z formularza) ──
    const firstName = (body.guest?.firstName?.trim() || offer.customer_first_name).trim();
    const lastName = (body.guest?.lastName?.trim() || offer.customer_last_name).trim();
    const email = (body.guest?.email?.trim() || offer.customer_email).trim().toLowerCase();
    const phoneRaw = body.guest?.phone?.trim() || offer.customer_phone || "";
    const notes = body.guest?.notes?.trim() || offer.note || "";

    if (!firstName || !lastName) {
      return NextResponse.json(
        { error: "Imię i nazwisko są wymagane.", code: "MISSING_NAME" },
        { status: 400 },
      );
    }
    if (!isValidEmail(email)) {
      return NextResponse.json(
        { error: "Podaj prawidłowy adres email.", code: "INVALID_EMAIL" },
        { status: 400 },
      );
    }

    const termsAcceptedAt =
      body.terms_accepted_at && !Number.isNaN(Date.parse(body.terms_accepted_at))
        ? body.terms_accepted_at
        : new Date().toISOString();

    // ── Kwoty (grosze) — wyłącznie z oferty ──────────────────────────
    const extras = parseOfferExtras(offer);
    const cleaningFeeGr = offer.cleaning_fee_gr;
    const extrasTotalGr = offer.extras_total_gr;
    const accommodationPriceGr = offer.promo_accommodation_gr + extrasTotalGr;
    const totalGr = offer.promo_total_gr;

    const recomputedTotal = offer.promo_accommodation_gr + cleaningFeeGr + extrasTotalGr;
    if (recomputedTotal !== totalGr) {
      console.error(
        `[offer-checkout] total mismatch token=${token}: stored=${totalGr} recomputed=${recomputedTotal}`,
      );
      return NextResponse.json(
        { error: "Błąd kalkulacji ceny oferty. Skontaktuj się z nami." },
        { status: 500 },
      );
    }

    // ── Stabilny booking_id (Stripe idempotency key) ─────────────────
    // Derywowany z sequential_number oferty — unikalny i stabilny.
    // NIE tworzy draft row w tabeli bookings (oferty mają własny lifecycle).
    let bookingId = offer.booking_id;
    if (!bookingId) {
      const derived = deriveOfferBookingId(offer);
      bookingId = setOfferBookingIdIfNull(token, derived) ?? derived;
    }

    // ── Metadata (schema v1.2) + source=direct_admin ─────────────────
    const invoiceRequested = offer.invoice_requested === 1;
    const raw: RawBookingMetadata = {
      site: SITE_ID,
      bookingId,
      source: "direct_admin",
      apartmentId: String(offer.apartment_id),
      apartmentSlug: offer.apartment_slug,
      apartmentName: offer.apartment_name,
      checkin: offer.checkin,
      checkout: offer.checkout,
      nights: offer.nights,
      guests: offer.guests,
      customerName: `${firstName} ${lastName}`.trim(),
      customerEmail: email,
      customerPhone: phoneRaw ? normalizeToE164(phoneRaw) : undefined,
      customerCountry: "PL",
      customerLanguage: "pl",
      customerNotes: notes || undefined,
      currency: "PLN",
      accommodationPriceGr,
      cleaningFeeGr: cleaningFeeGr > 0 ? cleaningFeeGr : undefined,
      totalGr,
      invoiceRequested,
      invoiceType: invoiceRequested ? "company" : undefined,
      invoiceCompanyName: invoiceRequested ? offer.company_name ?? undefined : undefined,
      invoiceNip: invoiceRequested ? offer.nip ?? undefined : undefined,
      invoiceAddressLine1: invoiceRequested ? offer.address_line1 ?? undefined : undefined,
      invoiceAddressLine2: invoiceRequested ? offer.address_line2 ?? undefined : undefined,
      invoicePostalCode: invoiceRequested ? offer.postal_code ?? undefined : undefined,
      invoiceCity: invoiceRequested ? offer.city ?? undefined : undefined,
      invoiceCountry: invoiceRequested ? offer.country ?? "PL" : undefined,
      termsAcceptedAt,
    };

    let metadata: Record<string, string>;
    try {
      metadata = toStripeMetadata(raw);
    } catch (e) {
      if (e instanceof MetadataValidationError) {
        console.warn(
          `[offer-checkout] metadata validation failed: [${e.code}] ${e.field}: ${e.message}`,
        );
        return NextResponse.json(
          { error: `Błąd danych oferty: ${e.message}`, field: e.field, code: e.code },
          { status: 400 },
        );
      }
      throw e;
    }
    // Klucz rozpoznawany przez webhook — odróżnia ofertę od zwykłej rezerwacji.
    metadata.offerToken = token;

    // ── Line items ───────────────────────────────────────────────────
    const nightsLabel = offer.nights === 1 ? "noc" : offer.nights < 5 ? "noce" : "nocy";
    // Stripe SDK v22 (API 2026-04-22.dahlia): LineItem sub-namespace nie jest
    // re-exportowany przez `export type`, dlatego używamy indeksowania po typie.
    type OfferLineItem = NonNullable<Stripe.Checkout.SessionCreateParams["line_items"]>[number];
    const lineItems: OfferLineItem[] = [];

    lineItems.push({
      price_data: {
        currency: "pln",
        product_data: {
          name: `${offer.apartment_name} — oferta indywidualna`,
          description: `${offer.checkin} → ${offer.checkout} · ${offer.nights} ${nightsLabel} · ${offer.guests} gości`,
        },
        unit_amount: offer.promo_nightly_gr,
      },
      quantity: offer.nights,
    });

    if (cleaningFeeGr > 0) {
      lineItems.push({
        price_data: {
          currency: "pln",
          product_data: { name: "Sprzątanie końcowe" },
          unit_amount: cleaningFeeGr,
        },
        quantity: 1,
      });
    }

    for (const extra of extras) {
      lineItems.push({
        price_data: {
          currency: "pln",
          product_data: { name: extra.name },
          unit_amount: extra.amountGr,
        },
        quantity: 1,
      });
    }

    const lineItemsTotalGr = lineItems.reduce(
      (acc, li) => acc + (li.price_data?.unit_amount ?? 0) * (li.quantity ?? 1),
      0,
    );
    if (lineItemsTotalGr !== totalGr) {
      console.error(
        `[offer-checkout] line items mismatch token=${token}: sum=${lineItemsTotalGr} total=${totalGr}`,
      );
      return NextResponse.json(
        { error: "Wewnętrzny błąd kalkulacji ceny oferty." },
        { status: 500 },
      );
    }

    // ── Return URL (po sukcesie płatności) ───────────────────────────
    // ?success=1 → strona oferty pokazuje komunikat bez czekania na webhook.
    // session_id jest wymagane przez Stripe Embedded Checkout.
    const origin = trustedSiteUrl();
    const returnUrl =
      `${origin}/pl/oferta/${encodeURIComponent(token)}` +
      `?success=1&session_id={CHECKOUT_SESSION_ID}`;

    const stripe = new Stripe(secretKey);

    try {
      const session = await stripe.checkout.sessions.create(
        {
          ui_mode: "embedded_page",
          mode: "payment",
          line_items: lineItems,
          payment_method_types: ["card", "blik"],
          customer_email: email,
          locale: "pl",
          metadata,
          payment_intent_data: {
            metadata,
            receipt_email: email,
            description: `${offer.apartment_name} — oferta (${offer.checkin} → ${offer.checkout})`,
            statement_descriptor_suffix: "PIETRYNA",
          },
          return_url: returnUrl,
          expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
        },
        {
          idempotencyKey: `piet-offer-${token}-create-session`,
        },
      );

      if (!session.client_secret) {
        return NextResponse.json(
          { error: "Stripe nie zwrócił client_secret. Spróbuj ponownie." },
          { status: 502 },
        );
      }

      try {
        setOfferSessionId(token, session.id);
      } catch (e) {
        console.error("[offer-checkout] setOfferSessionId failed:", e);
      }

      console.log(
        `[offer-checkout] session created: ${session.id} offer=${token} ` +
          `booking=${bookingId} total=${totalGr / 100} PLN items=${lineItems.length}`,
      );

      return NextResponse.json({
        clientSecret: session.client_secret,
        sessionId: session.id,
        bookingId,
      });
    } catch (e) {
      const msg = (e as Error).message;
      console.error("[offer-checkout] Stripe create session failed:", msg);
      return NextResponse.json({ error: `Stripe error: ${msg}` }, { status: 502 });
    }
  } catch (fatal) {
    console.error("[offer-checkout] FATAL:", fatal);
    return NextResponse.json(
      { error: `Wewnętrzny błąd serwera: ${(fatal as Error).message}` },
      { status: 500 },
    );
  }
}
