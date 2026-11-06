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
  findExistingHostifyReservation,
  HostifyReservationError,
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
  // sk_test_… (pełny klucz) i rk_test_… (klucz z ograniczeniami). Produkcja
  // używa rk_live_…, więc samo "sk_test_" nie rozpoznałoby testowego rk_test_
  // i webhook z testów zakładałby prawdziwe rezerwacje w Hostify.
  return /^(sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY || "");
}

type HostifyOutcome =
  | { kind: "ok"; reservationId: string | number | null; reused: boolean }
  | { kind: "skipped_test" }
  /** transient=true → chwilowa awaria (5xx/429/timeout), Stripe ma ponowić. */
  | { kind: "failed"; error: string; transient: boolean };

/**
 * Doprowadza do sytuacji „rezerwacja jest w Hostify" — idempotentnie.
 *
 * Kolejność:
 *   1. TEST MODE (sk_test_/rk_test_) → pomijamy Hostify (jedna produkcyjna baza).
 *   2. `lookupFirst` (ponowienie webhooka) → najpierw szukamy rezerwacji,
 *      którą poprzednia próba mogła utworzyć mimo timeoutu / 504.
 *   3. POST /reservations.
 *   4. Po KAŻDYM błędzie jeszcze raz szukamy naszej rezerwacji — odpowiedź
 *      "The period is not available" bywa skutkiem tego, że termin zajęła
 *      właśnie nasza wcześniejsza próba.
 *
 * Nigdy nie rzuca. Wynik steruje mailem admina i odpowiedzią dla Stripe.
 */
async function ensureHostifyReservation(
  meta: RawBookingMetadata,
  customerEmail: string,
  opts: { lookupFirst: boolean }
): Promise<HostifyOutcome> {
  if (isStripeTestMode()) return { kind: "skipped_test" };

  if (!meta.apartmentId) {
    return {
      kind: "failed",
      error: "metadata.apartmentId is empty — cannot map to Hostify listing_id",
      transient: false,
    };
  }
  const checkin = typeof meta.checkin === "string" ? meta.checkin : "";
  const checkout = typeof meta.checkout === "string" ? meta.checkout : "";
  const lookup = () =>
    findExistingHostifyReservation({
      listingId: String(meta.apartmentId),
      checkin,
      checkout,
      email: customerEmail,
    });

  if (opts.lookupFirst) {
    const existing = await lookup();
    if (existing !== null) return { kind: "ok", reservationId: existing, reused: true };
  }

  try {
    const reservationId = await createHostifyReservation({
      listingId: meta.apartmentId,
      checkin,
      checkout,
      guests: meta.guests,
      name: meta.customerName || "Guest",
      email: customerEmail,
      phone: meta.customerPhone || "",
      // Numer rezerwacji z naszej bazy na początku notatki — ekipa od razu
      // widzi w Hostify, z której płatności pochodzi rezerwacja.
      note: [meta.bookingId, meta.customerNotes].filter(Boolean).join(" · "),
      totalPricePln: meta.totalGr / 100,
    });
    return { kind: "ok", reservationId, reused: false };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    const transient = err instanceof HostifyReservationError ? err.transient : true;
    const existing = await lookup();
    if (existing !== null) return { kind: "ok", reservationId: existing, reused: true };
    return { kind: "failed", error, transient };
  }
}

/** HostifyOutcome → dane panelu statusu w mailu admina. */
function toAdminHostifyOpts(outcome: HostifyOutcome): AdminEmailHostifyOpts {
  if (outcome.kind === "ok") {
    return { hostifyStatus: "ok", hostifyReservationId: outcome.reservationId };
  }
  if (outcome.kind === "skipped_test") return { hostifyStatus: "skipped_test" };
  return {
    hostifyStatus: "failed",
    hostifyError: outcome.transient
      ? `${outcome.error} — błąd chwilowy, system ponowi próbę automatycznie.`
      : `${outcome.error} — błąd TRWAŁY, ponowienie nic nie da. Dodaj rezerwację w Hostify ręcznie albo skontaktuj się z gościem.`,
  };
}

/** HostifyOutcome → wynik handlera (czy Stripe ma ponowić event). */
function toHandlerResult(outcome: HostifyOutcome): HandlerResult {
  if (outcome.kind !== "failed") return { status: "ok" };
  return {
    status: "error",
    reason: `Hostify reservation failed: ${outcome.error}`,
    retry: outcome.transient,
  };
}

/** Krótki opis wyniku Hostify do logu podsumowania. */
function describeOutcome(outcome: HostifyOutcome): string {
  if (outcome.kind === "ok") {
    return `OK id=${outcome.reservationId}${outcome.reused ? " (już istniała)" : ""}`;
  }
  if (outcome.kind === "skipped_test") return "pominięte (TEST MODE)";
  return `FAIL ${outcome.transient ? "chwilowy" : "TRWAŁY"}: ${outcome.error}`;
}

/** Wysyła mail i zwraca opis wyniku do logu — nigdy nie rzuca. */
async function sendAndDescribe(
  enabled: boolean,
  build: () => Parameters<typeof sendEmail>[0]
): Promise<string> {
  if (!enabled) return "pominięty";
  try {
    const messageId = await sendEmail(build());
    return `wysłany ${messageId}`;
  } catch (err) {
    console.error("[stripe webhook] email FAILED:", err);
    return `FAILED ${err instanceof Error ? err.message : String(err)}`;
  }
}

/**
 * Wspólna końcówka obsługi opłaconej rezerwacji (PaymentIntent i legacy
 * Checkout Session): Hostify → maile → wynik dla Stripe.
 *
 * Incydent 2026-11 — co zmieniło się względem poprzedniej wersji:
 *   - Hostify idzie PRZED mailami (rezerwacja jest ważniejsza niż powiadomienie),
 *     a oba maile wysyłają się równolegle; awaria jednego nie blokuje drugiego.
 *   - Mail do gościa idzie tylko przy PIERWSZYM przetworzeniu płatności
 *     (`newlyPaid`) — wcześniej każde ponowienie Stripe wysyłało go od nowa.
 *   - Mail do admina idzie przy pierwszym przetworzeniu i przy każdym wyniku
 *     rozstrzygającym (sukces / trwała odmowa); ciche są tylko ponowienia po
 *     błędzie chwilowym.
 *   - Jedna linia podsumowania przez console.warn — trafia do stderr.log
 *     (console.log NIE trafia tam na LSNode, dlatego wcześniej nie było śladu
 *     wysyłki maili).
 */
async function finishPaidBooking(args: {
  ref: string;
  meta: RawBookingMetadata;
  customerEmail: string;
  bookingData: Parameters<typeof bookingConfirmationEmail>[0];
  newlyPaid: boolean;
}): Promise<HandlerResult> {
  const { ref, meta, customerEmail, bookingData, newlyPaid } = args;

  const outcome = await ensureHostifyReservation(meta, customerEmail, {
    lookupFirst: !newlyPaid,
  });
  const hostifyOpts = toAdminHostifyOpts(outcome);

  const adminAddress = process.env.EMAIL_ADMIN;
  if (!adminAddress) {
    console.warn("[stripe webhook] EMAIL_ADMIN not configured, skipping admin notification");
  }
  const sendAdmin =
    Boolean(adminAddress) &&
    (newlyPaid || !(outcome.kind === "failed" && outcome.transient));

  const [clientEmail, adminEmail] = await Promise.all([
    sendAndDescribe(newlyPaid, () => {
      const m = bookingConfirmationEmail(bookingData, getCustomerLocale(meta));
      return { to: customerEmail, subject: m.subject, html: m.html, text: m.text };
    }),
    sendAndDescribe(sendAdmin, () => {
      const m = bookingNotificationEmail(bookingData, hostifyOpts);
      return {
        to: adminAddress as string,
        subject: m.subject,
        html: m.html,
        text: m.text,
        replyTo: customerEmail, // żeby reply szło wprost do klienta
      };
    }),
  ]);

  console.warn(
    `[stripe webhook] PODSUMOWANIE ${meta.bookingId} (${ref}): ` +
      `nowa_płatność=${newlyPaid ? "tak" : "nie (ponowienie)"} | ` +
      `Hostify: ${describeOutcome(outcome)} | ` +
      `mail gość: ${clientEmail} | mail admin: ${adminEmail}`
  );

  return toHandlerResult(outcome);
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
 *   - 500 — błąd CHWILOWY, który ponowienie może naprawić: `markBookingPaid`
 *           nie udało się (przejściowy SQLite) albo Hostify 5xx/429/timeout.
 *           Stripe retry'uje. Mail do gościa nie pójdzie drugi raz —
 *           `markBookingPaid` zwraca `newlyPaid=false` przy ponowieniu.
 *           (Od incydentu 2026-11; wcześniej KAŻDA odmowa Hostify dawała 500
 *           i 3 dni ponowień.)
 *   - 200 + status 'error' — błąd TRWAŁY (Hostify 4xx, np. termin zajęty):
 *           ponawianie nic nie da, admin dostaje czerwony alert mailem.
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
  /**
   * `retry: false` — błąd trwały (np. Hostify odmówił, bo termin zajęty):
   * zapisujemy 'error', ale odpowiadamy Stripe 200, żeby NIE ponawiał przez
   * kolejne dni. Brak pola = domyślnie ponawiamy (500).
   */
  | { status: "error"; reason: string; retry?: boolean };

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
 *   3. ensureHostifyReservation — tworzy (idempotentnie) rezerwację w Hostify.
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
  // Ta sama idempotentna ścieżka co dla zwykłych rezerwacji (timeout,
  // wyszukanie już istniejącej rezerwacji, podział błędów chwilowe/trwałe).
  // Oferty jak dotąd NIE są ponawiane przez Stripe — admin dostaje mail
  // z wynikiem i w razie FAIL obsługuje rezerwację ręcznie.
  const hostifyOutcome = await ensureHostifyReservation(meta, customerEmail, {
    lookupFirst: false,
  });
  const hostifyOpts = toAdminHostifyOpts(hostifyOutcome);
  console.warn(
    `[stripe webhook] PODSUMOWANIE oferta ${offerToken} (${sessionId}): Hostify: ${describeOutcome(hostifyOutcome)}`
  );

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

  let newlyPaid: boolean;
  try {
    newlyPaid = markBookingPaid(meta.bookingId, paymentIntentId, meta);
    console.log(
      `[stripe webhook] booking ${meta.bookingId} marked as paid (PI=${paymentIntentId}, newlyPaid=${newlyPaid})`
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

  // Hostify → maile → wynik dla Stripe (wspólne z payment_intent.succeeded).
  return finishPaidBooking({
    ref: session.id,
    meta,
    customerEmail,
    bookingData,
    newlyPaid,
  });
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

  let newlyPaid: boolean;
  try {
    newlyPaid = markBookingPaid(meta.bookingId, paymentIntent.id, meta);
    console.log(
      `[stripe webhook] booking ${meta.bookingId} marked as paid (PI=${paymentIntent.id}, newlyPaid=${newlyPaid})`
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

  // Hostify → maile → wynik dla Stripe. Szczegóły w `finishPaidBooking`.
  // (Przy okazji naprawione: mail do gościa szedł tu zawsze po polsku —
  // brakowało przekazania locale; teraz `finishPaidBooking` bierze je z metadata.)
  return finishPaidBooking({
    ref: paymentIntent.id,
    meta,
    customerEmail,
    bookingData,
    newlyPaid,
  });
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

/**
 * Odpowiedź dla Stripe, gdy handler zwrócił status 'error'.
 *
 *   - retry !== false → 500: Stripe ponowi event (5 min, 30 min, 1 h, … do ~3 dni).
 *     Dla błędów chwilowych: Hostify 5xx/429/timeout, przejściowy błąd SQLite.
 *   - retry === false → 200 + status 'error' w webhook_events: błąd trwały
 *     (np. Hostify: "The period is not available"). Incydent 2026-11 pokazał,
 *     że ponawianie takich odmów przez 3 dni nic nie daje — a mail do admina
 *     z czerwonym alertem już wyszedł. Ręczny "Resend" z Dashboardu Stripe
 *     nadal zadziała (dedup traktuje 'error' jako 'retry').
 */
function respondToHandlerError(
  eventId: string,
  result: { status: "error"; reason: string; retry?: boolean }
) {
  markEventProcessed(eventId, "error", result.reason);
  if (result.retry === false) {
    console.error(
      `[stripe webhook] event ${eventId}: błąd TRWAŁY, Stripe NIE będzie ponawiał — ${result.reason}`
    );
    return NextResponse.json({ received: true, warning: result.reason }, { status: 200 });
  }
  return NextResponse.json({ received: false, error: result.reason }, { status: 500 });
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
        // status='error' → zapisujemy w webhook_events. Ponowienie przez
        // Stripe (500) tylko gdy ma sens — patrz `respondToHandlerError`.
        return respondToHandlerError(event.id, result);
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
        // status='error' → zapisujemy w webhook_events. Ponowienie przez
        // Stripe (500) tylko gdy ma sens — patrz `respondToHandlerError`.
        return respondToHandlerError(event.id, result);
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
