import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { SITE_ID, stripe } from "../../../../lib/stripe";
import { sendEmail } from "../../../../lib/email";
import {
  bookingConfirmationEmail,
  bookingNotificationEmail,
  bookingRefundedEmail,
  refundNotificationEmail,
  bookingCancelledEmail,
  cancellationNotificationEmail,
  type AdminEmailHostifyOpts,
} from "../../../../lib/email-templates";
import {
  fromStripeMetadata,
  type RawBookingMetadata,
} from "../../../../lib/stripe-metadata";
import { markEventReceived, markEventProcessed } from "../../../../lib/webhook-dedup";
import {
  markBookingPaid,
  markBookingRefunded,
  findBookingByPaymentIntent,
} from "../../../../lib/bookings";
import { markVoucherUsed } from "../../../../lib/voucher";
import type { Locale } from "../../../../i18n/routing";
import {
  createReservation as createHostifyReservation,
  setListingCalendarStatus,
} from "../../../../lib/hostify";
import {
  getOfferByToken,
  markOfferPaid,
} from "../../../../lib/offers";

/**
 * Helper: TEST MODE detection przez prefix klucza Stripe.
 * Hostify ma JEDNĄ produkcyjną bazę dla wszystkich brandów — gdy używamy
 * sk_test_… NIE wywołujemy POST /reservations, bo każda lokalna rezerwacja
 * testowa zatkałaby kalendarz Hostify dla prawdziwego klienta.
 *
 * UWAGA: ta funkcja czyta env var DYNAMICZNIE (nie cache'uje na top-level),
 * bo NODE_ENV / klucze są wczytywane przez @next/env przed routing'iem ale
 * w runtime aplikacji `process.env.STRIPE_SECRET_KEY` jest zawsze aktualne.
 */
function isStripeTestMode(): boolean {
  return (process.env.STRIPE_SECRET_KEY || "").startsWith("sk_test_");
}

/**
 * Mapowanie cockpit-style reservation ID dla mała admina.
 * Hostify zwraca id jako number (np. 12345678), my przepuszczamy jako-is.
 * Zwracamy null gdy createReservation zwróci null (success ale bez id).
 */
type HostifyAttemptResult =
  | { ok: true; reservationId: string | number | null }
  | { ok: false; error: string };

/**
 * Wrapper na createHostifyReservation który łapie wyjątek i normalizuje wynik.
 * Webhook handler dostaje { ok, reservationId } albo { ok: false, error } i
 * na tej podstawie wybiera wariant maila admina + decyduje o return code.
 *
 * KIEDY UŻYWAĆ: tylko w LIVE mode. W TEST MODE webhook OD RAZU wychodzi
 * z "skipped_test" bez wywoływania tego helpera.
 */
async function tryCreateHostifyReservation(
  meta: RawBookingMetadata,
  customerEmail: string
): Promise<HostifyAttemptResult> {
  if (!meta.apartmentId) {
    return {
      ok: false,
      error: "metadata.apartmentId is empty — cannot map to Hostify listing_id",
    };
  }
  try {
    const reservationId = await createHostifyReservation({
      listingId: meta.apartmentId,
      checkin: typeof meta.checkin === "string" ? meta.checkin : "",
      checkout: typeof meta.checkout === "string" ? meta.checkout : "",
      guests: meta.guests,
      name: meta.customerName || "Guest",
      email: customerEmail,
      phone: meta.customerPhone || "",
      note: meta.customerNotes || "",
      totalPricePln: meta.totalGr / 100,
    });
    return { ok: true, reservationId };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg };
  }
}

/**
 * Po Fazie 6 #46 — locale gościa wybiera szablon email.
 * `meta.customerLanguage` z canonical metadata (zapis przy create-intent z
 * `useLocale()` w RezerwacjaForm). Walidacja: tylko "pl" | "en" akceptowane,
 * fallback "pl" dla starych PI bez customerLanguage.
 */
function getCustomerLocale(meta: RawBookingMetadata): Locale {
  return meta.customerLanguage === "en" ? "en" : "pl";
}

/**
 * Webhook endpoint dla Stripe — odbiera eventy płatnicze i triggeruje
 * akcje po naszej stronie (wysyłka maili, w przyszłości tworzenie
 * rezerwacji w Hostify).
 *
 * Obsługiwane eventy (Faza 3 #46 — równolegle podczas migracji):
 *   - `payment_intent.succeeded`     — NOWY (Payment Element flow z #46)
 *   - `checkout.session.completed`   — LEGACY (Stripe Checkout, do usunięcia
 *                                       w Fazie 7 #46 razem z endpointem
 *                                       `/api/stripe/create-checkout-session`)
 *
 * Oba handlery są napisane analogicznie — przekładają canonical metadata na
 * `markBookingPaid` + wysyłkę maili. Idempotencja przez `webhook-dedup` zapewnia
 * że NIE wykonają się dwukrotnie (np. gdy zarówno checkout.session.completed
 * jak i payment_intent.succeeded przyszłyby dla tej samej rezerwacji — co
 * teoretycznie możliwe dla legacy sesji z Checkout flow).
 *
 * KLUCZOWE — DLACZEGO `runtime = "nodejs"`:
 *   Stripe wymaga zweryfikowania signature przez `crypto` (Node API).
 *   Edge runtime nie ma `crypto.createHmac`, więc webhook tam nie działa.
 *
 * KLUCZOWE — DLACZEGO `req.text()` a nie `req.json()`:
 *   `constructEvent` weryfikuje surowy buffer przeciwko nagłówkowi
 *   `stripe-signature`. Każde przetworzenie body (parse JSON, normalizacja)
 *   zmienia bajty i signature się rozjedzie. MUSIMY mieć raw payload.
 *
 * KONFIGURACJA W STRIPE DASHBOARD:
 *   Test mode → Developers → Webhooks → endpoint `pietryna-sandbox`:
 *     URL:    https://pietrynaapartments.pl/api/stripe/webhook
 *     Events:
 *       - payment_intent.succeeded     ← DODAJ przy wdrożeniu Fazy 3
 *       - checkout.session.completed   ← już aktywne (legacy)
 *   Po dodaniu eventu Stripe NIE generuje nowego `whsec_...` — to ten sam endpoint.
 *
 * IDEMPOTENCY (task #45 etap B):
 *   Deduplikacja po `event.id` przez tabelę `webhook_events` (SQLite).
 *   `markEventReceived` robi atomowy INSERT OR IGNORE i zwraca:
 *     - 'first'     — pierwsze przyjęcie, procesuj
 *     - 'retry'     — Stripe ponawia po wcześniejszej porażce, procesuj znów
 *     - 'completed' — był pomyślnie przetworzony, return 200 i wyjdź
 *   Po zakończeniu wywołujemy `markEventProcessed` z terminalnym statusem
 *   ('ok' / 'skipped' / 'error'). Patrz `@/lib/webhook-dedup`.
 *
 * RETURN STATUS (zaktualizowane w Faza 1 #46):
 *   - 400 — błędna signature (security: odrzucamy fake events)
 *   - 500 — krytyczny błąd w business logic, np. `markBookingPaid` nie udało
 *           się (transient SQLite error). Stripe retry'uje, webhook-dedup
 *           zapewnia że maile NIE zostaną wysłane dwukrotnie (markBookingPaid
 *           jest wywoływane PRZED wysyłką maili — przy retry najpierw idzie
 *           ponownie markBookingPaid, dopiero potem maile).
 *   - 200 — wszystko inne: sukces, skipped (test event, inny brand), albo
 *           email failure (fire-and-forget — nie chcemy 3 dni duplikatów
 *           eventów przez transient SMTP problem).
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Mapowanie slug → ludzka nazwa apartamentu (dla brand emaili). */
function getApartmentName(slug: string): string {
  if (slug === "apartament-1") return "Apartament 1A";
  if (slug === "apartament-2") return "Apartament 1B";
  return slug;
}

/** Wynik handleCheckoutCompleted — sterowanie markEventProcessed. */
type HandlerResult =
  | { status: "ok" }
  | { status: "skipped"; reason: string }
  | { status: "error"; reason: string };

/**
 * Obsługa `checkout.session.completed` dla OFERT INDYWIDUALNYCH.
 *
 * Wywoływana gdy `session.metadata.offerToken` jest obecny — odróżnia
 * płatność za ofertę od zwykłej rezerwacji.
 *
 * Działanie:
 *   1. markOfferPaid — oferta → status 'paid'.
 *   2. Jeśli offer.blocked → setListingCalendarStatus → 'available' (zdejmuje
 *      ręczną blokadę terminu zanim Hostify dostanie rezerwację).
 *   3. tryCreateHostifyReservation — tworzy rezerwację w Hostify.
 *   4. Email do admina z wynikiem Hostify.
 *   5. NIE wysyłamy klientowi zwykłego emailu potwierdzenia rezerwacji
 *      (klient dostał paragon z Stripe; w przyszłości można dodać dedykowany mail).
 */
async function handleOfferCheckoutCompleted(
  session: Stripe.Checkout.Session,
  meta: RawBookingMetadata,
  offerToken: string,
): Promise<HandlerResult> {
  if (session.payment_status !== "paid") {
    return {
      status: "skipped",
      reason: `payment_status=${session.payment_status}`,
    };
  }

  const customerEmail =
    meta.customerEmail ||
    session.customer_email ||
    session.customer_details?.email ||
    undefined;

  if (!customerEmail) {
    console.error(`[stripe webhook] offer ${offerToken}: missing customer email`);
    return { status: "skipped", reason: "no customer email" };
  }

  const sessionId = typeof session.id === "string" ? session.id : "";
  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : (session.payment_intent as Stripe.PaymentIntent | null)?.id ?? "";

  // ── 1. Pobierz ofertę (by sprawdzić blocked) ────────────────────
  let offer: ReturnType<typeof getOfferByToken>;
  try {
    offer = getOfferByToken(offerToken);
  } catch (e) {
    console.error(`[stripe webhook] offer ${offerToken}: getOfferByToken failed:`, e);
    return { status: "error", reason: `getOfferByToken: ${(e as Error).message}` };
  }
  if (!offer) {
    console.error(`[stripe webhook] offer ${offerToken}: not found in DB`);
    // Idempotentnie — może oferta istniała ale DB się posypała. Zwróć error
    // żeby Stripe retry'ował, ale NIE brakujący rekord jest blokerem (może
    // już była opłacona w poprzednim attempt).
    return { status: "error", reason: `offer ${offerToken} not found` };
  }

  // ── 2. markOfferPaid (idempotentne) ─────────────────────────────
  try {
    markOfferPaid(
      offerToken,
      meta.bookingId ?? null,
      sessionId,
      meta.customerName ?? null,
      customerEmail,
    );
    console.log(`[stripe webhook] offer ${offerToken} marked as paid`);
  } catch (e) {
    const msg = (e as Error).message;
    console.error(`[stripe webhook] markOfferPaid failed for ${offerToken}:`, e);
    return { status: "error", reason: `markOfferPaid: ${msg}` };
  }

  // ── 3. Zdjęcie blokady kalendarza (gdy termin był blocked) ──────
  if (offer.blocked && meta.apartmentId) {
    const unblocked = await setListingCalendarStatus(
      meta.apartmentId,
      offer.checkin,
      offer.checkout,
      "available",
      "offer paid — unblocking",
    );
    if (!unblocked) {
      console.error(
        `[stripe webhook] offer ${offerToken}: calendar unblock FAILED — continuing anyway`,
      );
    } else {
      console.log(`[stripe webhook] offer ${offerToken}: calendar unblocked`);
    }
  }

  // ── 4. Rezerwacja w Hostify ──────────────────────────────────────
  let hostifyOpts: AdminEmailHostifyOpts;
  if (isStripeTestMode()) {
    hostifyOpts = { hostifyStatus: "skipped_test" };
    console.log(`[stripe webhook] TEST MODE — skipping Hostify for offer ${offerToken}`);
  } else {
    const hostifyResult = await tryCreateHostifyReservation(meta, customerEmail);
    if (hostifyResult.ok) {
      hostifyOpts = {
        hostifyStatus: "ok",
        hostifyReservationId: hostifyResult.reservationId,
      };
      console.log(
        `[stripe webhook] Hostify OK for offer ${offerToken} — id=${hostifyResult.reservationId}`,
      );
    } else {
      hostifyOpts = { hostifyStatus: "failed", hostifyError: hostifyResult.error };
      console.error(
        `[stripe webhook] Hostify FAILED for offer ${offerToken}:`,
        hostifyResult.error,
      );
    }
  }

  // ── 5. Email do admina ───────────────────────────────────────────
  const adminAddress = process.env.EMAIL_ADMIN;
  if (adminAddress) {
    try {
      const bookingData = {
        customerName: meta.customerName,
        customerEmail,
        customerPhone: meta.customerPhone ?? "",
        apartmentName: getApartmentName(meta.apartmentSlug),
        apartmentSlug: meta.apartmentSlug,
        checkin: typeof meta.checkin === "string" ? meta.checkin : "",
        checkout: typeof meta.checkout === "string" ? meta.checkout : "",
        guests: meta.guests,
        nights: meta.nights,
        total: meta.totalGr / 100,
        currency: meta.currency,
        sessionId,
      };
      const adminMail = bookingNotificationEmail(
        { ...bookingData, customerName: `[OFERTA] ${bookingData.customerName}` },
        hostifyOpts,
      );
      await sendEmail({
        to: adminAddress,
        subject: adminMail.subject,
        html: adminMail.html,
        text: adminMail.text,
      });
      console.log(
        `[stripe webhook] admin email sent for offer ${offerToken} PI=${paymentIntentId}`,
      );
    } catch (err) {
      console.error(`[stripe webhook] admin email failed for offer ${offerToken}:`, err);
    }
  }

  return { status: "ok" };
}

/**
 * Obsługa `checkout.session.completed` — wysyła maile potwierdzające.
 *
 * Metadata została już sparsowana przez `fromStripeMetadata` w POST,
 * tu otrzymujemy gotowy `RawBookingMetadata`.
 *
 * Zwraca `HandlerResult` — pozwala caller'owi (POST) zaktualizować
 * `webhook_events.status` precyzyjnie (ok / skipped / error z reasonem).
 */
async function handleCheckoutCompleted(
  session: Stripe.Checkout.Session,
  meta: RawBookingMetadata
): Promise<HandlerResult> {
  // Bezpiecznie: tylko paid sessions (Stripe może wysłać event dla
  // session.completed gdy klient np. wypełnił dane ale nie zapłacił —
  // chociaż przy mode=payment to rzadkie).
  if (session.payment_status !== "paid") {
    console.log(
      "[stripe webhook] session not paid, skipping:",
      session.id,
      session.payment_status
    );
    return { status: "skipped", reason: `payment_status=${session.payment_status}` };
  }

  // customerEmail może być w canonical metadata (preferowane) albo jako
  // fallback z natywnych pól Stripe Checkout Session (gdy starszy
  // PaymentIntent sprzed sync canonical schema). Bierzemy pierwszy dostępny.
  const customerEmail =
    meta.customerEmail ||
    session.customer_email ||
    session.customer_details?.email ||
    undefined;

  if (!customerEmail) {
    console.error(
      "[stripe webhook] missing customer email, skipping:",
      session.id
    );
    return { status: "skipped", reason: "no customer email" };
  }

  // totalGr to integer w groszach (canonical), konwertujemy na PLN dla emaili.
  const totalPln = meta.totalGr / 100;

  const bookingData = {
    customerName: meta.customerName,
    customerEmail,
    customerPhone: meta.customerPhone ?? "",
    apartmentName: getApartmentName(meta.apartmentSlug),
    apartmentSlug: meta.apartmentSlug,
    checkin: typeof meta.checkin === "string" ? meta.checkin : "",
    checkout: typeof meta.checkout === "string" ? meta.checkout : "",
    guests: meta.guests,
    nights: meta.nights,
    total: totalPln,
    currency: meta.currency,
    sessionId: session.id,
  };

  // ── Aktualizacja rezerwacji w bazie (Faza 1 #46) ─────────────────
  // 'pending' → 'paid' + pełen snapshot z metadata. Idempotentne
  // (UPDATE … WHERE status != 'paid', więc drugi raz nie nadpisuje).
  // Jeśli zawiedzie — zwracamy 'error' żeby Stripe retry'ował event.
  // Webhook-dedup ('retry' path) ponowi tę próbę, a maile NIE zostaną
  // wysłane dwukrotnie bo handler zwraca przed nimi.
  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id ?? "";

  if (!meta.bookingId) {
    console.error(
      `[stripe webhook] session ${session.id} ma metadata bez bookingId — nie mogę zaktualizować bookings`
    );
    return {
      status: "error",
      reason: "missing bookingId in metadata",
    };
  }

  if (!paymentIntentId) {
    console.error(
      `[stripe webhook] session ${session.id} bez payment_intent — nie mogę zaktualizować bookings`
    );
    return {
      status: "error",
      reason: "missing payment_intent in session",
    };
  }

  try {
    markBookingPaid(meta.bookingId, paymentIntentId, meta);
    console.log(
      `[stripe webhook] booking ${meta.bookingId} marked as paid (PI=${paymentIntentId})`
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(
      `[stripe webhook] markBookingPaid failed for ${meta.bookingId}:`,
      err
    );
    return { status: "error", reason: `markBookingPaid: ${msg}` };
  }

  // ── Voucher #53 Sub-faza 5D — markVoucherUsed (legacy Checkout Session) ──
  // Legacy flow z #45 (przed Payment Element) nigdy nie ma voucherCode bo
  // voucher system był dodany w #53 razem z Payment Element. Mimo to defensive
  // — gdyby kiedyś manualnie zarejestrować voucherCode w Checkout Session
  // metadata, to też mark as used. Zero kosztu gdy meta.voucherCode undefined.
  if (meta.voucherCode) {
    try {
      markVoucherUsed(meta.voucherCode, paymentIntentId);
      console.log(
        `[stripe webhook] voucher ${meta.voucherCode} marked as used (PI=${paymentIntentId})`
      );
    } catch (err) {
      console.error(
        `[stripe webhook] markVoucherUsed failed for ${meta.voucherCode}:`,
        err
      );
    }
  }

  // Email do klienta — w jego języku (locale z canonical metadata)
  try {
    const clientMail = bookingConfirmationEmail(
      bookingData,
      getCustomerLocale(meta)
    );
    const messageId = await sendEmail({
      to: customerEmail,
      subject: clientMail.subject,
      html: clientMail.html,
      text: clientMail.text,
    });
    console.log("[stripe webhook] client email sent:", messageId);
  } catch (err) {
    console.error("[stripe webhook] client email FAILED:", err);
    // Nie throw — kontynuujemy z adminem
  }

  // ── Auto-tworzenie rezerwacji w Hostify (NOWE — analog chillina) ──
  //
  // TEST MODE → skip (Hostify ma jedną prod bazę, nie zatykamy kalendarza).
  // LIVE → tryCreateHostifyReservation; sukces zwraca reservationId,
  // fail zwraca treść błędu (NIE rzuca wyjątku poza wrapper).
  //
  // Wynik (hostifyOpts) idzie do bookingNotificationEmail żeby admin
  // od razu zobaczył 3-kolorowy panel statusu w mailu (zielony OK /
  // niebieski TEST / czerwony FAIL).
  let hostifyOpts: AdminEmailHostifyOpts;
  if (isStripeTestMode()) {
    hostifyOpts = { hostifyStatus: "skipped_test" };
    console.log(
      `[stripe webhook] TEST MODE — skipping Hostify reservation for booking ${meta.bookingId}`
    );
  } else {
    const hostifyResult = await tryCreateHostifyReservation(meta, customerEmail);
    if (hostifyResult.ok) {
      hostifyOpts = {
        hostifyStatus: "ok",
        hostifyReservationId: hostifyResult.reservationId,
      };
      console.log(
        `[stripe webhook] Hostify reservation OK — id=${hostifyResult.reservationId} for booking ${meta.bookingId}`
      );
    } else {
      hostifyOpts = {
        hostifyStatus: "failed",
        hostifyError: hostifyResult.error,
      };
      console.error(
        `[stripe webhook] Hostify reservation FAILED for booking ${meta.bookingId}:`,
        hostifyResult.error
      );
    }
  }

  // Email do admina — Z hostifyOpts (3-warianty info panelu).
  const adminAddress = process.env.EMAIL_ADMIN;
  if (adminAddress) {
    try {
      const adminMail = bookingNotificationEmail(bookingData, hostifyOpts);
      const messageId = await sendEmail({
        to: adminAddress,
        subject: adminMail.subject,
        html: adminMail.html,
        text: adminMail.text,
        replyTo: customerEmail, // żeby reply szło wprost do klienta
      });
      console.log("[stripe webhook] admin email sent:", messageId);
    } catch (err) {
      console.error("[stripe webhook] admin email FAILED:", err);
    }
  } else {
    console.warn(
      "[stripe webhook] EMAIL_ADMIN not configured, skipping admin notification"
    );
  }

  // ── Status zwrotny — gdy Hostify FAIL w LIVE, zwracamy "error" →
  // Stripe retry'uje webhook (5min, 30min, 1h, 4h...). Druga próba może
  // się udać (przejściowy 5xx Hostify, rate-limit). Mail admina został
  // już wysłany WYŻEJ z czerwonym warningiem, więc Daniel wie żeby
  // sprawdzić Hostify ręcznie — nie czeka biernie na retry.
  if (hostifyOpts.hostifyStatus === "failed") {
    return {
      status: "error",
      reason: `Hostify reservation failed: ${hostifyOpts.hostifyError}`,
    };
  }

  return { status: "ok" };
}

/**
 * Obsługa `payment_intent.succeeded` — flow Payment Element (Faza 3 #46).
 *
 * Analog `handleCheckoutCompleted`, ale dane czerpiemy bezpośrednio z
 * `paymentIntent` (a nie z `session`). Główne różnice:
 *   - `paymentIntent.metadata` zawiera canonical schema bezpośrednio
 *     (w Checkout Session metadata była zduplikowana na session + PI;
 *     tutaj jest tylko jedna kopia, na PI).
 *   - `paymentIntentId = paymentIntent.id` (nie wyciągamy z session.payment_intent).
 *   - customer email: meta.customerEmail (canonical) > paymentIntent.receipt_email
 *     (fallback dla starszych PI sprzed sync schematu — choć w Pietrynie zawsze
 *     ustawiamy receipt_email, więc fallback raczej teoretyczny).
 *
 * Webhook dla PI przychodzi DOKŁADNIE RAZ przy pomyślnej płatności. Stripe
 * NIE wysyła go dla `payment_intent.requires_action` ani innych statusów —
 * konfiguracja webhook w Dashboard subskrybuje tylko `*.succeeded`.
 *
 * Idempotencja po naszej stronie (webhook-dedup) chroni przed retry's
 * przez Stripe (np. gdy nasz handler zwrócił 500 albo timeout).
 */
async function handlePaymentIntentSucceeded(
  paymentIntent: Stripe.PaymentIntent,
  meta: RawBookingMetadata
): Promise<HandlerResult> {
  // Sanity: tylko PI ze statusem 'succeeded'. Webhook subskrybuje
  // payment_intent.succeeded więc to ZAWSZE powinno być true, ale defensywnie.
  if (paymentIntent.status !== "succeeded") {
    console.log(
      "[stripe webhook] PI not succeeded, skipping:",
      paymentIntent.id,
      paymentIntent.status
    );
    return {
      status: "skipped",
      reason: `payment_intent.status=${paymentIntent.status}`,
    };
  }

  // customerEmail: canonical metadata > receipt_email (fallback)
  const customerEmail =
    meta.customerEmail || paymentIntent.receipt_email || undefined;

  if (!customerEmail) {
    console.error(
      "[stripe webhook] missing customer email, skipping:",
      paymentIntent.id
    );
    return { status: "skipped", reason: "no customer email" };
  }

  // totalGr to integer w groszach (canonical), konwertujemy na PLN dla emaili.
  const totalPln = meta.totalGr / 100;

  const bookingData = {
    customerName: meta.customerName,
    customerEmail,
    customerPhone: meta.customerPhone ?? "",
    apartmentName: getApartmentName(meta.apartmentSlug),
    apartmentSlug: meta.apartmentSlug,
    checkin: typeof meta.checkin === "string" ? meta.checkin : "",
    checkout: typeof meta.checkout === "string" ? meta.checkout : "",
    guests: meta.guests,
    nights: meta.nights,
    total: totalPln,
    currency: meta.currency,
    // Pole `sessionId` w `bookingData` historycznie nazywa się od Checkout Session,
    // ale email-templates jest agnostyczne — używa tego jako "stripe reference"
    // w treści maila. Przekazujemy PI id, to też jest unikalny identyfikator.
    sessionId: paymentIntent.id,
  };

  // ── Aktualizacja rezerwacji w bazie ──────────────────────────────
  // 'pending' → 'paid'. Idempotentne (UPDATE WHERE status != 'paid').
  // Jeśli zawiedzie — return 'error' → Stripe retry → webhook-dedup 'retry' path.
  if (!meta.bookingId) {
    console.error(
      `[stripe webhook] PI ${paymentIntent.id} ma metadata bez bookingId`
    );
    return { status: "error", reason: "missing bookingId in metadata" };
  }

  try {
    markBookingPaid(meta.bookingId, paymentIntent.id, meta);
    console.log(
      `[stripe webhook] booking ${meta.bookingId} marked as paid (PI=${paymentIntent.id})`
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(
      `[stripe webhook] markBookingPaid failed for ${meta.bookingId}:`,
      err
    );
    return { status: "error", reason: `markBookingPaid: ${msg}` };
  }

  // ── Voucher #53 Sub-faza 5D: oznacz voucher jako wykorzystany ───
  //
  // Gdy metadata zawiera `voucherCode` (zastosowany przy create-intent),
  // oznaczamy voucher w tabeli `vouchers` jako 'used' + zapisujemy PI id
  // do `used_for_pi` (audit trail).
  //
  // `markVoucherUsed` jest **idempotent** — używa UPDATE z WHERE status='active'
  // i WHERE used_for_pi IS NULL. Drugi call (Stripe retry, replay z Dashboard)
  // jest no-op. Bezpieczne.
  //
  // Try/catch defensywny — gdyby voucher gdzieś po drodze zniknął (admin
  // ręcznie usunął, race condition z innym webhook), NIE blokujemy
  // emaila confirmation ani nie rzucamy 500 do Stripe. Booking jest zapłacony,
  // user dostaje confirmation, my mamy log do investigation.
  if (meta.voucherCode) {
    try {
      markVoucherUsed(meta.voucherCode, paymentIntent.id);
      console.log(
        `[stripe webhook] voucher ${meta.voucherCode} marked as used (PI=${paymentIntent.id})`
      );
    } catch (err) {
      console.error(
        `[stripe webhook] markVoucherUsed failed for ${meta.voucherCode}:`,
        err
      );
      // NIE return error — webhook idzie dalej, email się wysyła.
    }
  }

  // Email do klienta — fire-and-forget. Failure NIE wpływa na status webhook
  // (chcemy uniknąć 3 dni retry przez Stripe gdy SMTP przejściowo padnie).
  try {
    const clientMail = bookingConfirmationEmail(bookingData);
    const messageId = await sendEmail({
      to: customerEmail,
      subject: clientMail.subject,
      html: clientMail.html,
      text: clientMail.text,
    });
    console.log("[stripe webhook] client email sent:", messageId);
  } catch (err) {
    console.error("[stripe webhook] client email FAILED:", err);
  }

  // ── Auto-tworzenie rezerwacji w Hostify (NOWE — analog chillina) ──
  //
  // Identyczny pattern jak w handleCheckoutCompleted (legacy). Patrz tam dla
  // pełnego rationale. TL;DR:
  //   - TEST MODE → skip (Hostify ma jedną prod bazę)
  //   - LIVE OK → mail "ok" + reservationId, return status:"ok"
  //   - LIVE FAIL → mail "failed" + error, return status:"error" (Stripe retry)
  let hostifyOpts: AdminEmailHostifyOpts;
  if (isStripeTestMode()) {
    hostifyOpts = { hostifyStatus: "skipped_test" };
    console.log(
      `[stripe webhook] TEST MODE — skipping Hostify reservation for booking ${meta.bookingId}`
    );
  } else {
    const hostifyResult = await tryCreateHostifyReservation(meta, customerEmail);
    if (hostifyResult.ok) {
      hostifyOpts = {
        hostifyStatus: "ok",
        hostifyReservationId: hostifyResult.reservationId,
      };
      console.log(
        `[stripe webhook] Hostify reservation OK — id=${hostifyResult.reservationId} for booking ${meta.bookingId}`
      );
    } else {
      hostifyOpts = {
        hostifyStatus: "failed",
        hostifyError: hostifyResult.error,
      };
      console.error(
        `[stripe webhook] Hostify reservation FAILED for booking ${meta.bookingId}:`,
        hostifyResult.error
      );
    }
  }

  // Email do admina — Z hostifyOpts (3-warianty info panelu).
  const adminAddress = process.env.EMAIL_ADMIN;
  if (adminAddress) {
    try {
      const adminMail = bookingNotificationEmail(bookingData, hostifyOpts);
      const messageId = await sendEmail({
        to: adminAddress,
        subject: adminMail.subject,
        html: adminMail.html,
        text: adminMail.text,
        replyTo: customerEmail,
      });
      console.log("[stripe webhook] admin email sent:", messageId);
    } catch (err) {
      console.error("[stripe webhook] admin email FAILED:", err);
    }
  } else {
    console.warn(
      "[stripe webhook] EMAIL_ADMIN not configured, skipping admin notification"
    );
  }

  // Gdy Hostify FAIL w LIVE — zwróć "error" → Stripe retry'uje webhook.
  // Druga próba może się udać (przejściowy 5xx Hostify, rate-limit).
  if (hostifyOpts.hostifyStatus === "failed") {
    return {
      status: "error",
      reason: `Hostify reservation failed: ${hostifyOpts.hostifyError}`,
    };
  }

  return { status: "ok" };
}

/**
 * Mapowanie cockpit `RefundReason` (z metadata.cockpit_reason) → label dla emaila.
 * Default 'requested_by_customer' gdy metadata.cockpit_reason puste / nieznane
 * (np. refund stworzony bezpośrednio w Stripe Dashboard z pominięciem cockpita).
 */
function getCockpitReason(
  refundMetadata: Stripe.Metadata | null | undefined
): "duplicate" | "fraudulent" | "requested_by_customer" | "other" {
  const raw = refundMetadata?.cockpit_reason;
  if (
    raw === "duplicate" ||
    raw === "fraudulent" ||
    raw === "requested_by_customer" ||
    raw === "other"
  ) {
    return raw;
  }
  return "requested_by_customer";
}

/**
 * Obsługa `charge.refunded` (Sub-faza 48C #48).
 *
 * Flow:
 *   1. Wyciągnij payment_intent_id z Charge → znajdź booking lokalnie
 *   2. Wyciągnij metadata z PaymentIntent (a NIE z Charge — Charge nie ma
 *      metadata canonical, PI je ma)
 *   3. Wybierz aktualny refund: charge.refunds.data[0] (Stripe sortuje
 *      najnowszymi pierwszymi — to jest TEN refund który wywołał event)
 *   4. Update lokalnej DB: markBookingRefunded(bookingId, totalRefundedGr)
 *      (status → 'refunded' lub 'partially_refunded' wg amounts)
 *   5. Email do klienta — `bookingRefundedEmail` w locale klienta (PL/EN)
 *   6. Email do admina — `refundNotificationEmail` (PL only)
 *
 * IDEMPOTENCY: zapewniona przez webhook-dedup po event.id. Każdy `charge.refunded`
 * event ma unikalny id — nawet jeśli klient dostaje 2 refundy w 5 sekund, to
 * 2 osobne eventy z 2 różnymi id, każdy procesowany niezależnie.
 *
 * EMAIL FAILURE: fire-and-forget. Mail failures NIE zwracają 'error' bo
 * markBookingRefunded JUŻ się wykonało — Stripe retry'owałby cały event,
 * a maile zostały by wysłane drugi raz. Ten sam pattern co w
 * `handlePaymentIntentSucceeded`.
 */
async function handleChargeRefunded(
  charge: Stripe.Charge,
  meta: RawBookingMetadata
): Promise<HandlerResult> {
  // Pobierz PI id z Charge (typeof string albo expanded object — bierzemy oba)
  const paymentIntentId =
    typeof charge.payment_intent === "string"
      ? charge.payment_intent
      : charge.payment_intent?.id ?? null;

  if (!paymentIntentId) {
    console.error(
      `[stripe webhook] charge ${charge.id} has no payment_intent — cannot process refund`
    );
    return {
      status: "error",
      reason: "charge.payment_intent missing",
    };
  }

  if (!meta.bookingId) {
    console.error(
      `[stripe webhook] charge ${charge.id} (PI ${paymentIntentId}) metadata bez bookingId`
    );
    return { status: "error", reason: "missing bookingId in metadata" };
  }

  // Sanity: czy ten booking faktycznie istnieje w naszej DB? Jeśli refund
  // przyszedł dla rezerwacji której nie znamy (np. usunięta z lokalnej DB,
  // alboz innego konta) — logujemy ale nie zwracamy 'error', bo retry nic nie da.
  const booking = findBookingByPaymentIntent(paymentIntentId);
  if (!booking) {
    console.warn(
      `[stripe webhook] no local booking for PI ${paymentIntentId} — refund email still sent from metadata, but bookings table not updated`
    );
    // Nie return — kontynuuj wysyłkę emaila (klient ma prawo wiedzieć)
  }

  // ── Wyciągnij "TEN" refund z charge.refunds.data ─────────────────
  // Stripe sortuje najnowszymi pierwszymi w API search/list, ale dla
  // bezpieczeństwa sortujemy explicite po created desc.
  // Uwaga: charge.refunds może być null jeśli expand nie był requestowany,
  // ale dla `charge.refunded` event Stripe ZAWSZE wysyła pełen obiekt
  // z .refunds wbudowanym.
  const refunds = charge.refunds?.data ?? [];
  const currentRefund =
    refunds.length > 0
      ? [...refunds].sort((a, b) => b.created - a.created)[0]
      : null;

  if (!currentRefund) {
    console.error(
      `[stripe webhook] charge ${charge.id} fired charge.refunded but no refunds found`
    );
    return {
      status: "error",
      reason: "charge.refunds empty despite charge.refunded event",
    };
  }

  // ── Oblicz kwoty (PLN) ───────────────────────────────────────────
  const originalTotalGr = charge.amount;
  const totalRefundedGr = charge.amount_refunded;
  const refundedNowGr = currentRefund.amount;
  const isFullRefund = charge.refunded === true || totalRefundedGr >= originalTotalGr;

  const originalTotal = originalTotalGr / 100;
  const totalRefunded = totalRefundedGr / 100;
  const refundedNow = refundedNowGr / 100;

  // ── Sub-faza 48I-1 #48 — czy cockpit oznaczył to jako anulację? ──
  // Flaga z `refund.metadata.cockpit_cancel_reservation` — gdy 'true' +
  // full refund → traktuj jako anulację (inny status DB + inny email).
  // Defensywnie: anulacja tylko sensowna przy full refund. Backend cockpit
  // już to sprawdza, tu redundantnie ale bezpiecznie.
  const isCancellation =
    currentRefund.metadata?.cockpit_cancel_reservation === "true" &&
    isFullRefund;

  // ── Update lokalnej DB (jeśli booking istnieje) ──────────────────
  if (booking) {
    try {
      markBookingRefunded(meta.bookingId, totalRefundedGr, {
        asCancellation: isCancellation,
      });
      const finalStatus = isCancellation
        ? "cancelled"
        : isFullRefund
          ? "refunded"
          : "partially_refunded";
      console.log(
        `[stripe webhook] booking ${meta.bookingId} marked as ${finalStatus} (${totalRefunded} ${charge.currency.toUpperCase()})`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(
        `[stripe webhook] markBookingRefunded failed for ${meta.bookingId}:`,
        err
      );
      return { status: "error", reason: `markBookingRefunded: ${msg}` };
    }
  }

  // ── Email do klienta — fire-and-forget ───────────────────────────
  const customerEmail = meta.customerEmail || charge.receipt_email || null;
  if (!customerEmail) {
    console.warn(
      `[stripe webhook] no customer email for refund ${currentRefund.id} — skipping client email`
    );
  } else {
    const customerLocale = getCustomerLocale(meta);
    const refundData = {
      customerName: meta.customerName,
      customerEmail,
      customerPhone: meta.customerPhone ?? "",
      apartmentName: getApartmentName(meta.apartmentSlug),
      apartmentSlug: meta.apartmentSlug,
      checkin: typeof meta.checkin === "string" ? meta.checkin : "",
      checkout: typeof meta.checkout === "string" ? meta.checkout : "",
      originalTotal,
      refundedNow,
      totalRefunded,
      currency: meta.currency,
      isFullRefund,
      reason: getCockpitReason(currentRefund.metadata),
      adminNote: currentRefund.metadata?.cockpit_note || undefined,
      adminEmail: currentRefund.metadata?.cockpit_admin || undefined,
      stripeRefundId: currentRefund.id,
      paymentIntentId,
    };

    // Sub-faza 48I-1 #48 — wybierz template: anulacja vs zwrot
    try {
      const clientMail = isCancellation
        ? bookingCancelledEmail(refundData, customerLocale)
        : bookingRefundedEmail(refundData, customerLocale);
      const messageId = await sendEmail({
        to: customerEmail,
        subject: clientMail.subject,
        html: clientMail.html,
        text: clientMail.text,
      });
      console.log(
        `[stripe webhook] ${isCancellation ? "cancellation" : "refund"} client email sent: ${messageId} (locale=${customerLocale})`
      );
    } catch (err) {
      console.error(
        `[stripe webhook] ${isCancellation ? "cancellation" : "refund"} client email FAILED:`,
        err
      );
    }

    // ── Email do admina (PL only) — fire-and-forget ───────────────
    const adminAddress = process.env.EMAIL_ADMIN;
    if (adminAddress) {
      try {
        // Sub-faza 48I-1 #48 — anulacja używa innego template z wyraźnym
        // warningiem "ANULUJ TEŻ W HOSTIFY" (priorytet button Hostify)
        const adminMail = isCancellation
          ? cancellationNotificationEmail(refundData)
          : refundNotificationEmail(refundData);
        const messageId = await sendEmail({
          to: adminAddress,
          subject: adminMail.subject,
          html: adminMail.html,
          text: adminMail.text,
          replyTo: customerEmail,
        });
        console.log(
          `[stripe webhook] ${isCancellation ? "cancellation" : "refund"} admin email sent: ${messageId}`
        );
      } catch (err) {
        console.error(
          `[stripe webhook] ${isCancellation ? "cancellation" : "refund"} admin email FAILED:`,
          err
        );
      }
    } else {
      console.warn(
        `[stripe webhook] EMAIL_ADMIN not configured, skipping admin ${isCancellation ? "cancellation" : "refund"} notification`
      );
    }
  }

  return { status: "ok" };
}

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[stripe webhook] STRIPE_WEBHOOK_SECRET not configured");
    return NextResponse.json(
      { error: "Webhook not configured" },
      { status: 500 }
    );
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json(
      { error: "Missing stripe-signature header" },
      { status: 400 }
    );
  }

  // Surowy body — bez parsowania JSON (signature weryfikuje bajty)
  const rawBody = await req.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, secret);
  } catch (err) {
    console.error(
      "[stripe webhook] signature verification failed:",
      err instanceof Error ? err.message : err
    );
    return NextResponse.json(
      { error: "Invalid signature" },
      { status: 400 }
    );
  }

  // Logowanie eventu — pomocne przy debugowaniu w cPanel logs
  console.log("[stripe webhook] received:", event.type, event.id);

  // ── Idempotencja (task #45 etap B) ───────────────────────────────
  // Stripe gwarantuje at-least-once delivery — ten sam event może przyjść
  // wielokrotnie (retry, replay z Dashboardu, restart procesu Passenger).
  // INSERT OR IGNORE w `webhook_events` zapewnia że wykonujemy pracę raz.
  const dedup = markEventReceived(event.id, event.type, event.data);
  if (dedup === "completed") {
    console.log(
      `[stripe webhook] event ${event.id} already processed — skipping (deduplicated)`
    );
    return NextResponse.json({ received: true, deduplicated: true });
  }
  if (dedup === "retry") {
    console.log(
      `[stripe webhook] event ${event.id} retry path (previous attempt failed or unfinished)`
    );
  }

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;

      // Parse canonical metadata (schema v1.1). Tolerancyjny parser zwraca
      // RawBookingMetadata z brakującymi polami jako undefined — nie crashuje.
      let meta: RawBookingMetadata;
      try {
        meta = fromStripeMetadata(
          (session.metadata ?? {}) as Record<string, string>
        );
      } catch {
        console.warn(
          `[stripe webhook] session ${session.id} metadata not parseable — skipping`
        );
        markEventProcessed(event.id, "skipped", "metadata schema parse error");
        return NextResponse.json({ received: true, skipped: "bad_metadata" });
      }

      // Multi-brand filter — to samo konto Stripe obsługuje również
      // chillinlodz. Skipujemy eventy "obcej" marki.
      if (meta.site && meta.site !== SITE_ID) {
        console.log(
          `[stripe webhook] event for different site=${meta.site}, skipping ${session.id}`
        );
        markEventProcessed(
          event.id,
          "skipped",
          `different brand: ${meta.site}`
        );
        return NextResponse.json({
          received: true,
          skipped: "different brand",
          site: meta.site,
        });
      }

      // Sanity: brak apartmentId/bookingId zwykle znaczy że event przyszedł
      // z testu w Dashboard albo z PI stworzonego poza naszym flow.
      if (!meta.apartmentId || !meta.bookingId) {
        console.log(
          `[stripe webhook] session ${session.id} has no apartmentId/bookingId — skipping (likely test/dashboard event)`
        );
        markEventProcessed(
          event.id,
          "skipped",
          "no apartmentId/bookingId metadata"
        );
        return NextResponse.json({ received: true, skipped: "no metadata" });
      }

      // ── Routing: oferta indywidualna vs zwykła rezerwacja ──────────
      // `offerToken` jest dodawany do session.metadata poza kanonicznym
      // schematem w /api/offer/create-checkout-session. Jego obecność
      // decyduje o ścieżce handlera.
      const offerToken =
        typeof session.metadata?.offerToken === "string"
          ? session.metadata.offerToken
          : null;

      const result = offerToken
        ? await handleOfferCheckoutCompleted(session, meta, offerToken)
        : await handleCheckoutCompleted(session, meta);

      if (result.status === "ok") {
        markEventProcessed(event.id, "ok");
      } else if (result.status === "skipped") {
        markEventProcessed(event.id, "skipped", result.reason);
      } else {
        // status='error' → krytyczny problem (np. markBookingPaid pad).
        // Zwracamy 500 żeby Stripe ponowił event. Idempotencja po naszej
        // stronie zapewnia że żaden side-effect nie wykona się 2× (mail
        // jeszcze nie poszedł, bo markBookingPaid jest PRZED mailami).
        markEventProcessed(event.id, "error", result.reason);
        return NextResponse.json(
          { received: false, error: result.reason },
          { status: 500 }
        );
      }
    } else if (event.type === "payment_intent.succeeded") {
      // ── Nowy flow Payment Element (Faza 3 #46) ─────────────────
      const paymentIntent = event.data.object as Stripe.PaymentIntent;

      // Parse canonical metadata z `paymentIntent.metadata` (NIE z session).
      let meta: RawBookingMetadata;
      try {
        meta = fromStripeMetadata(
          (paymentIntent.metadata ?? {}) as Record<string, string>
        );
      } catch {
        console.warn(
          `[stripe webhook] PI ${paymentIntent.id} metadata not parseable — skipping`
        );
        markEventProcessed(event.id, "skipped", "metadata schema parse error");
        return NextResponse.json({ received: true, skipped: "bad_metadata" });
      }

      // Multi-brand filter — to samo konto Stripe obsługuje też chillinlodz.
      if (meta.site && meta.site !== SITE_ID) {
        console.log(
          `[stripe webhook] PI ${paymentIntent.id} for different site=${meta.site}, skipping`
        );
        markEventProcessed(
          event.id,
          "skipped",
          `different brand: ${meta.site}`
        );
        return NextResponse.json({
          received: true,
          skipped: "different brand",
          site: meta.site,
        });
      }

      // Sanity: brak apartmentId/bookingId = event z Dashboard testu lub
      // PI stworzonego poza naszym flow (np. ręcznie w Stripe Dashboard).
      if (!meta.apartmentId || !meta.bookingId) {
        console.log(
          `[stripe webhook] PI ${paymentIntent.id} has no apartmentId/bookingId — skipping`
        );
        markEventProcessed(
          event.id,
          "skipped",
          "no apartmentId/bookingId metadata"
        );
        return NextResponse.json({ received: true, skipped: "no metadata" });
      }

      const result = await handlePaymentIntentSucceeded(paymentIntent, meta);
      if (result.status === "ok") {
        markEventProcessed(event.id, "ok");
      } else if (result.status === "skipped") {
        markEventProcessed(event.id, "skipped", result.reason);
      } else {
        // status='error' → 500 dla Stripe retry. Idempotencja w webhook-dedup
        // zapewnia że side-effects (maile) nie wykonają się 2× przy retry
        // (markBookingPaid jest PRZED mailami, więc retry najpierw idzie
        // markBookingPaid, dopiero potem maile — jeśli to maile padły,
        // markBookingPaid jest idempotentne i nie zmieni stanu).
        markEventProcessed(event.id, "error", result.reason);
        return NextResponse.json(
          { received: false, error: result.reason },
          { status: 500 }
        );
      }
    } else if (event.type === "charge.refunded") {
      // ── Sub-faza 48C #48 — refund handler ──────────────────────
      // Stripe wysyła `charge.refunded` za każdym razem gdy refund zostanie
      // utworzony (pełen lub częściowy). event.data.object jest Charge object
      // z wbudowanym charge.refunds.data (zawiera dokładnie te refundy które
      // zostały utworzone — w tym TEN nowy który wywołał event).
      //
      // Metadata canonical jest na PaymentIntent (nie na Charge!), więc
      // musimy ją pobrać z PI przez Stripe API. To 1 dodatkowe wywołanie
      // ale niezbędne — Charge.metadata jest pusta dla nas (canonical
      // zapisuje tylko do PI.metadata przy create-intent).
      const charge = event.data.object as Stripe.Charge;

      // Pobierz PI żeby uzyskać canonical metadata
      const paymentIntentId =
        typeof charge.payment_intent === "string"
          ? charge.payment_intent
          : charge.payment_intent?.id ?? null;

      if (!paymentIntentId) {
        console.warn(
          `[stripe webhook] charge.refunded for ${charge.id} bez payment_intent — skipping`
        );
        markEventProcessed(event.id, "skipped", "charge.payment_intent missing");
        return NextResponse.json({ received: true, skipped: "no PI" });
      }

      let pi: Stripe.PaymentIntent;
      try {
        pi = await stripe.paymentIntents.retrieve(paymentIntentId);
      } catch (err) {
        console.error(
          `[stripe webhook] cannot retrieve PI ${paymentIntentId} for refund:`,
          err
        );
        const msg = err instanceof Error ? err.message : String(err);
        markEventProcessed(event.id, "error", `PI retrieve failed: ${msg}`);
        return NextResponse.json(
          { received: false, error: msg },
          { status: 500 }
        );
      }

      let meta: RawBookingMetadata;
      try {
        meta = fromStripeMetadata(
          (pi.metadata ?? {}) as Record<string, string>
        );
      } catch {
        console.warn(
          `[stripe webhook] PI ${pi.id} metadata not parseable for refund — skipping`
        );
        markEventProcessed(event.id, "skipped", "metadata schema parse error");
        return NextResponse.json({ received: true, skipped: "bad_metadata" });
      }

      // Multi-brand filter — to samo konto Stripe obsługuje też chillinlodz.
      if (meta.site && meta.site !== SITE_ID) {
        console.log(
          `[stripe webhook] refund event for different site=${meta.site}, skipping`
        );
        markEventProcessed(
          event.id,
          "skipped",
          `different brand: ${meta.site}`
        );
        return NextResponse.json({
          received: true,
          skipped: "different brand",
          site: meta.site,
        });
      }

      if (!meta.apartmentId || !meta.bookingId) {
        console.log(
          `[stripe webhook] charge ${charge.id} (PI ${pi.id}) has no apartmentId/bookingId — skipping refund`
        );
        markEventProcessed(
          event.id,
          "skipped",
          "no apartmentId/bookingId metadata"
        );
        return NextResponse.json({ received: true, skipped: "no metadata" });
      }

      const result = await handleChargeRefunded(charge, meta);
      if (result.status === "ok") {
        markEventProcessed(event.id, "ok");
      } else if (result.status === "skipped") {
        markEventProcessed(event.id, "skipped", result.reason);
      } else {
        markEventProcessed(event.id, "error", result.reason);
        return NextResponse.json(
          { received: false, error: result.reason },
          { status: 500 }
        );
      }
    } else {
      // Eventy spoza zarejestrowanych handlerów (np. payment_intent.payment_failed
      // jako future enhancement). Zapisujemy jako 'skipped', żeby retry
      // tego samego eventu nie generował zbędnej pracy.
      console.log("[stripe webhook] unhandled event type:", event.type);
      markEventProcessed(
        event.id,
        "skipped",
        `event type '${event.type}' not handled in current version`
      );
    }
  } catch (err) {
    // Krytyczny błąd w handlerze — logujemy, oznaczamy 'error' (Stripe
    // retry zobaczy 'retry' path), ale ZAWSZE zwracamy 200 zgodnie z
    // polityką "nie blokuj wysyłki maila przez retry". Patrz komentarz
    // na górze pliku — RETURN STATUS.
    const msg = err instanceof Error ? err.message : String(err);
    console.error(
      "[stripe webhook] handler crashed for",
      event.type,
      event.id,
      err
    );
    markEventProcessed(event.id, "error", msg);
  }

  // ZAWSZE 200 OK gdy signature OK
  return NextResponse.json({ received: true }, { status: 200 });
}
