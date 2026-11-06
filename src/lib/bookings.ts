/**
 * Bookings — repository i sekwencer bookingId.
 *
 * Modeluje pełen lifecycle rezerwacji:
 *
 *   reserveBookingId(year)
 *      ↓ (INSERT draft + sekwencja)
 *   bookings { status: 'draft', booking_id: 'PIET-2026-NNNNN' }
 *      ↓ (attachCheckoutSession po stripe.checkout.sessions.create)
 *   bookings { status: 'draft' → 'pending', checkout_session_id }
 *      ↓ (markBookingPaid w webhook handler po checkout.session.completed)
 *   bookings { status: 'paid', payment_intent_id, pełne metadata }
 *      ↓ (#48 — refund flow)
 *   bookings { status: 'refunded' lub 'partially_refunded' }
 *
 * Sekwencer:
 *   `reserveBookingId(year)` używa SQLite BEGIN IMMEDIATE — natychmiast akwiruje
 *   write lock, więc dwa równoległe wywołania nie dostaną tej samej liczby.
 *   Format zgodny z canonical schema v1.1: PIET-YYYY-NNNNN (5-cyfrowa sekwencja).
 *
 * Cleanup draftów:
 *   `listDraftBookings(olderThanHours?)` + `cleanupOldDrafts(olderThanHours)`
 *   wystawione jako API. Używane przez:
 *     - `scripts/cleanup-drafts.mjs` (CLI, manualne uruchamianie)
 *     - przyszły widok w admin panelu (#47)
 *
 * Powiązania:
 *   - `docs/metadata-schema.md` v1.1 — pola w `RawBookingMetadata` mapują 1:1
 *     na kolumny tabeli bookings
 *   - `scripts/init-db.mjs` — DDL tabeli
 */

import { getDb } from "./db";
import {
  generateBookingId,
  type RawBookingMetadata,
} from "./stripe-metadata";

/** Status rezerwacji — zgodny z CHECK constraint w schemacie tabeli. */
export type BookingStatus =
  | "draft"
  | "pending"
  | "paid"
  | "failed"
  | "cancelled"
  | "refunded"
  | "partially_refunded";

/** Pełny wiersz `bookings` (snake_case zgodnie z konwencją SQLite). */
export interface BookingRow {
  id: number;
  booking_id: string;
  year: number;
  sequence: number;

  payment_intent_id: string | null;
  checkout_session_id: string | null;

  apartment_id: string | null;
  apartment_slug: string | null;
  apartment_name: string | null;
  checkin: string | null;
  checkout: string | null;
  nights: number | null;
  guests: number | null;

  customer_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  customer_country: string | null;
  customer_language: string | null;
  customer_notes: string | null;

  currency: string;
  accommodation_gr: number;
  cleaning_fee_gr: number;
  total_gr: number;

  invoice_requested: number; // 0/1
  invoice_type: string | null;
  invoice_company_name: string | null;
  invoice_nip: string | null;
  invoice_address_line1: string | null;
  invoice_address_line2: string | null;
  invoice_postal_code: string | null;
  invoice_city: string | null;
  invoice_country: string | null;
  invoice_issued_at: string | null;

  terms_accepted_at: string | null;
  marketing_consent: number; // 0/1

  source: string;
  status: BookingStatus;

  created_at: number;
  updated_at: number;
  paid_at: number | null;
  cancelled_at: number | null;
  refunded_at: number | null;
  refund_amount_gr: number;

  /**
   * ID zalogowanego usera, który zrobił tę rezerwację (Voucher #53, Faza 4).
   * NULL = guest booking (klient bez konta) lub stara rezerwacja sprzed
   * implementacji systemu kont. Nowe rezerwacje wykonane przez zalogowanego
   * usera mają to pole wypełnione przez `create-intent` endpoint w Fazie 5.
   *
   * FK → users.id (logical, bez SQLite REFERENCES bo migracja ALTER TABLE
   * nie pozwala dodać FK constraint do istniejącej tabeli).
   */
  user_id: number | null;
}

/**
 * Booking z dodatkowymi danymi vouchera użytego w tej rezerwacji.
 * Wynik JOIN `bookings ↔ vouchers ON vouchers.used_for_pi = bookings.payment_intent_id`.
 * Używane w `/konto/rezerwacje` do pokazania "zaoszczędziłeś X zł dzięki voucherowi YYY".
 *
 * `voucher_*` pola są NULL gdy rezerwacja zrobiona BEZ vouchera.
 */
export interface BookingWithVoucher extends BookingRow {
  voucher_code: string | null;
  voucher_percentage: number | null;
}

const SITE = "pietrynaapartments.pl" as const;

// ============================================================================
// 1. SEKWENCER — reserveBookingId
// ============================================================================

/**
 * Atomowo rezerwuje następny `bookingId` w sekwencji per rok i tworzy draft
 * row w `bookings`.
 *
 * Wywoływane na początku flow tworzenia rezerwacji (`POST /api/stripe/...`)
 * — PRZED stripe.checkout.sessions.create, żeby `bookingId` mógł trafić do
 * metadata Stripe Session/PaymentIntent.
 *
 * SQLite BEGIN IMMEDIATE wyklucza concurrent writes — gwarantuje że dwa
 * równoległe requesty dostaną dwa różne sequence numbers.
 *
 * @param year rok 4-cyfrowy (domyślnie bieżący UTC)
 * @throws Error gdy sequence > 99999 (overflow per rok — bardzo nieprawdopodobne
 *               przy ~700 rezerwacji/rok)
 */
export function reserveBookingId(
  year: number = new Date().getUTCFullYear()
): { bookingId: string; sequence: number } {
  const db = getDb();

  const tx = db.transaction((y: number) => {
    const row = db
      .prepare(
        `SELECT COALESCE(MAX(sequence), 0) AS max_seq FROM bookings WHERE year = ?`
      )
      .get(y) as { max_seq: number };

    const sequence = row.max_seq + 1;
    if (sequence > 99999) {
      throw new Error(
        `[bookings] sequence overflow for year ${y} (max 99999). ` +
          `Schema v2 z 6-cyfrową sekwencją jest potrzebny.`
      );
    }

    const bookingId = generateBookingId(SITE, sequence, y);
    const now = Date.now();

    db.prepare(
      `INSERT INTO bookings (booking_id, year, sequence, status, created_at, updated_at)
       VALUES (?, ?, ?, 'draft', ?, ?)`
    ).run(bookingId, y, sequence, now, now);

    return { bookingId, sequence };
  });

  return tx(year);
}

// ============================================================================
// 2. UPDATERS — attachCheckoutSession, markBookingPaid, markBookingCancelled, …
// ============================================================================

/**
 * Powiąż draft booking ze stworzoną Stripe Checkout Session.
 * Przejście status: 'draft' → 'pending'.
 */
export function attachCheckoutSession(
  bookingId: string,
  checkoutSessionId: string
): void {
  const db = getDb();
  db.prepare(
    `UPDATE bookings
        SET checkout_session_id = ?, status = 'pending', updated_at = ?
      WHERE booking_id = ? AND status = 'draft'`
  ).run(checkoutSessionId, Date.now(), bookingId);
}

/**
 * Powiąż booking z PaymentIntent (używane po migracji #46 na Payment Element,
 * gdy nie ma już Checkout Session). Przejście 'draft' → 'pending'.
 */
export function attachPaymentIntent(
  bookingId: string,
  paymentIntentId: string
): void {
  const db = getDb();
  db.prepare(
    `UPDATE bookings
        SET payment_intent_id = ?, status = 'pending', updated_at = ?
      WHERE booking_id = ? AND status = 'draft'`
  ).run(paymentIntentId, Date.now(), bookingId);
}

/**
 * Oznacz booking jako opłacony i wypełnij wszystkie pola z canonical
 * `RawBookingMetadata` (snapshot z webhook).
 *
 * Zwraca `true`, gdy status zmienił się na 'paid' w tym wywołaniu.
 *
 * Idempotentne — jeśli `status` już `'paid'`, nie nadpisuje. Webhook może
 * dostać event 2× przez Stripe retry; webhook-dedup łapie większość przypadków,
 * ale to dodatkowa warstwa bezpieczeństwa.
 */
export function markBookingPaid(
  bookingId: string,
  paymentIntentId: string,
  meta: RawBookingMetadata
): boolean {
  const db = getDb();
  const now = Date.now();

  // Daty z metadata mogą być Date lub string — schema wymaga ISO string YYYY-MM-DD.
  const checkin =
    typeof meta.checkin === "string"
      ? meta.checkin
      : meta.checkin.toISOString().slice(0, 10);
  const checkout =
    typeof meta.checkout === "string"
      ? meta.checkout
      : meta.checkout.toISOString().slice(0, 10);
  const termsAcceptedAt =
    typeof meta.termsAcceptedAt === "string"
      ? meta.termsAcceptedAt
      : meta.termsAcceptedAt.toISOString();

  const info = db.prepare(
    `UPDATE bookings SET
        payment_intent_id      = COALESCE(payment_intent_id, ?),
        apartment_id           = ?,
        apartment_slug         = ?,
        apartment_name         = ?,
        checkin                = ?,
        checkout               = ?,
        nights                 = ?,
        guests                 = ?,
        customer_name          = ?,
        customer_email         = ?,
        customer_phone         = ?,
        customer_country       = ?,
        customer_language      = ?,
        customer_notes         = ?,
        currency               = ?,
        accommodation_gr       = ?,
        cleaning_fee_gr        = ?,
        total_gr               = ?,
        invoice_requested      = ?,
        invoice_type           = ?,
        invoice_company_name   = ?,
        invoice_nip            = ?,
        invoice_address_line1  = ?,
        invoice_address_line2  = ?,
        invoice_postal_code    = ?,
        invoice_city           = ?,
        invoice_country        = ?,
        terms_accepted_at      = ?,
        marketing_consent      = ?,
        source                 = ?,
        status                 = 'paid',
        paid_at                = COALESCE(paid_at, ?),
        updated_at             = ?
      WHERE booking_id = ? AND status != 'paid'`
  ).run(
    paymentIntentId,
    meta.apartmentId,
    meta.apartmentSlug,
    meta.apartmentName,
    checkin,
    checkout,
    meta.nights,
    meta.guests,
    meta.customerName,
    meta.customerEmail,
    meta.customerPhone ?? null,
    meta.customerCountry ?? null,
    meta.customerLanguage ?? null,
    meta.customerNotes ?? null,
    meta.currency,
    meta.accommodationPriceGr,
    meta.cleaningFeeGr ?? 0,
    meta.totalGr,
    meta.invoiceRequested ? 1 : 0,
    meta.invoiceType ?? null,
    meta.invoiceCompanyName ?? null,
    meta.invoiceNip ?? null,
    meta.invoiceAddressLine1 ?? null,
    meta.invoiceAddressLine2 ?? null,
    meta.invoicePostalCode ?? null,
    meta.invoiceCity ?? null,
    meta.invoiceCountry ?? null,
    termsAcceptedAt,
    meta.marketingConsent ? 1 : 0,
    meta.source,
    now,
    now,
    bookingId
  );
  // true = rezerwacja przeszła na 'paid' W TYM wywołaniu (pierwsze przetworzenie
  // płatności). false = była już opłacona (ponowienie webhooka) albo nie istnieje.
  // Webhook używa tego, żeby mail potwierdzenia do gościa poszedł tylko raz.
  return info.changes > 0;
}

/** Oznacz booking jako anulowany (admin lub klient przed paid). */
export function markBookingCancelled(bookingId: string): void {
  const db = getDb();
  const now = Date.now();
  db.prepare(
    `UPDATE bookings
        SET status = 'cancelled', cancelled_at = ?, updated_at = ?
      WHERE booking_id = ? AND status IN ('draft', 'pending')`
  ).run(now, now, bookingId);
}

/**
 * Oznacz booking jako (częściowo) zwrócony — #48.
 * @param refundAmountGr łączna suma zwróconych groszy (kumulatywnie, nie delta).
 * @param opts.asCancellation Sub-faza 48I-1 #48 — gdy true, status idzie
 *   na `cancelled` zamiast `refunded` (anulacja pełna z refundem, nie sam
 *   zwrot). Wymaga `refundAmountGr >= booking.total_gr` — partial refund
 *   nie może być anulacją (logicznie sprzeczne). Defensywnie ignore
 *   asCancellation gdy partial — w takim wypadku zachowujemy się jak
 *   standard refund (`partially_refunded`). Cancellation_at też populated
 *   (analogicznie do `markBookingCancelled` dla nie-paid).
 */
export function markBookingRefunded(
  bookingId: string,
  refundAmountGr: number,
  opts?: { asCancellation?: boolean }
): void {
  const db = getDb();
  const now = Date.now();
  const booking = getBookingByBookingId(bookingId);
  if (!booking) return;

  const isFullRefund = refundAmountGr >= booking.total_gr;

  // Status logic:
  //   - asCancellation=true + full refund → 'cancelled' (anulacja)
  //   - full refund (no cancellation) → 'refunded' (standardowy refund)
  //   - partial refund → 'partially_refunded' (zawsze, niezależnie od asCancellation)
  const status: BookingStatus =
    opts?.asCancellation && isFullRefund
      ? "cancelled"
      : isFullRefund
        ? "refunded"
        : "partially_refunded";

  // cancelled_at populated TYLKO gdy faktycznie anulacja.
  // refunded_at populated zawsze (każdy refund triggeruje).
  if (status === "cancelled") {
    db.prepare(
      `UPDATE bookings
          SET status = ?,
              refund_amount_gr = ?,
              refunded_at = COALESCE(refunded_at, ?),
              cancelled_at = COALESCE(cancelled_at, ?),
              updated_at = ?
        WHERE booking_id = ?`
    ).run(status, refundAmountGr, now, now, now, bookingId);
  } else {
    db.prepare(
      `UPDATE bookings
          SET status = ?, refund_amount_gr = ?, refunded_at = COALESCE(refunded_at, ?), updated_at = ?
        WHERE booking_id = ?`
    ).run(status, refundAmountGr, now, now, bookingId);
  }
}

/**
 * Oznacz booking jako wystawiony (faktura ręczna w panelu adminowym #47).
 * Snapshot D2: faktury są wystawiane poza Stripe, ta funkcja tylko ustawia
 * flagę audytową `invoice_issued_at`.
 */
export function markBookingInvoiceIssued(bookingId: string): void {
  const db = getDb();
  const now = Date.now();
  const iso = new Date(now).toISOString();
  db.prepare(
    `UPDATE bookings
        SET invoice_issued_at = ?, updated_at = ?
      WHERE booking_id = ?`
  ).run(iso, now, bookingId);
}

// ============================================================================
// 3. LOOKUPS
// ============================================================================

export function getBookingByBookingId(bookingId: string): BookingRow | null {
  const db = getDb();
  return (
    (db
      .prepare(`SELECT * FROM bookings WHERE booking_id = ?`)
      .get(bookingId) as BookingRow | undefined) ?? null
  );
}

export function findBookingByPaymentIntent(
  paymentIntentId: string
): BookingRow | null {
  const db = getDb();
  return (
    (db
      .prepare(`SELECT * FROM bookings WHERE payment_intent_id = ?`)
      .get(paymentIntentId) as BookingRow | undefined) ?? null
  );
}

export function findBookingByCheckoutSession(
  checkoutSessionId: string
): BookingRow | null {
  const db = getDb();
  return (
    (db
      .prepare(`SELECT * FROM bookings WHERE checkout_session_id = ?`)
      .get(checkoutSessionId) as BookingRow | undefined) ?? null
  );
}

// ============================================================================
// 4. DRAFT HELPERS — listowanie + cleanup (CLI + admin panel #47)
// ============================================================================

/**
 * Lista draftów (potencjalnie z filtrem wieku).
 *
 * @param olderThanHours opcjonalnie: tylko drafty starsze niż N godzin.
 *                        Bez parametru — wszystkie drafty.
 */
export function listDraftBookings(olderThanHours?: number): BookingRow[] {
  const db = getDb();
  if (olderThanHours === undefined) {
    return db
      .prepare(
        `SELECT * FROM bookings WHERE status = 'draft' ORDER BY created_at DESC`
      )
      .all() as BookingRow[];
  }
  const cutoff = Date.now() - olderThanHours * 60 * 60 * 1000;
  return db
    .prepare(
      `SELECT * FROM bookings WHERE status = 'draft' AND created_at < ? ORDER BY created_at ASC`
    )
    .all(cutoff) as BookingRow[];
}

/**
 * Usuń drafty starsze niż N godzin (Stripe Session wygasa po 30 min,
 * więc default 24h jest bezpieczny — żaden żywy flow nie zostanie zerwany).
 *
 * Zwraca liczbę usuniętych wierszy.
 */
export function cleanupOldDrafts(olderThanHours: number = 24): number {
  const db = getDb();
  const cutoff = Date.now() - olderThanHours * 60 * 60 * 1000;
  const result = db
    .prepare(
      `DELETE FROM bookings WHERE status = 'draft' AND created_at < ?`
    )
    .run(cutoff);
  return result.changes;
}

// ============================================================================
// 5. STATS — do admin panelu / monitoringu
// ============================================================================

export function getBookingStats(): {
  total: number;
  draft: number;
  pending: number;
  paid: number;
  failed: number;
  cancelled: number;
  refunded: number;
  partially_refunded: number;
} {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT status, COUNT(*) as count FROM bookings GROUP BY status`
    )
    .all() as Array<{ status: BookingStatus; count: number }>;

  const stats = {
    total: 0,
    draft: 0,
    pending: 0,
    paid: 0,
    failed: 0,
    cancelled: 0,
    refunded: 0,
    partially_refunded: 0,
  };
  for (const r of rows) {
    stats[r.status] = r.count;
    stats.total += r.count;
  }
  return stats;
}

// ============================================================================
// 6. USER HELPERS (Voucher system #53, Faza 4 — panel klienta /konto)
// ============================================================================

/**
 * Powiąż booking z user'em (Faza 5 — wywoływane w `create-intent` gdy
 * klient jest zalogowany).
 *
 * Idempotentne — UPDATE z WHERE booking_id, jeśli `user_id` już ustawione
 * NIE nadpisuje (defence). Dla pełnej bezpieczeństwa filtrujemy też po
 * status='draft' — nie chcemy zmieniać assignmentu po zapłacie.
 */
export function attachUserToBooking(
  bookingId: string,
  userId: number
): void {
  const db = getDb();
  db.prepare(
    `UPDATE bookings
        SET user_id = ?, updated_at = ?
      WHERE booking_id = ?
        AND user_id IS NULL
        AND status IN ('draft', 'pending')`
  ).run(userId, Date.now(), bookingId);
}

/**
 * Lista wszystkich rezerwacji danego usera (z statusem 'paid' lub późniejszym
 * — drafty/pending są ignorowane, klient nie powinien widzieć "porzuconych"
 * formularzy w panelu).
 *
 * JOIN z `vouchers` po `used_for_pi = bookings.payment_intent_id` — pozwala
 * pokazać kod vouchera użytego w danej rezerwacji + zaoszczędzony procent.
 *
 * Sortowanie po `checkin DESC` — najbliższe/najnowsze pobyty na górze.
 *
 * @param userId ID zalogowanego usera (z getCurrentUser().id)
 * @returns Lista rezerwacji z opcjonalnymi danymi vouchera (LEFT JOIN —
 *          rezerwacje bez vouchera mają `voucher_code = null`)
 */
export function listBookingsForUser(userId: number): BookingWithVoucher[] {
  const db = getDb();
  return db
    .prepare(
      `SELECT b.*, v.code AS voucher_code, v.percentage AS voucher_percentage
         FROM bookings b
         LEFT JOIN vouchers v ON v.used_for_pi = b.payment_intent_id
        WHERE b.user_id = ?
          AND b.status IN ('paid', 'refunded', 'partially_refunded', 'cancelled')
        ORDER BY b.checkin DESC`
    )
    .all(userId) as BookingWithVoucher[];
}

/**
 * Lista NADCHODZĄCYCH rezerwacji (paid + checkout w przyszłości).
 *
 * Używane w dashboardzie `/konto` żeby pokazać "Najbliższy pobyt".
 * Tylko `status='paid'` (anulowane/refundowane wypadają z listy nadchodzących
 * — klient nie powinien widzieć anulowanej rezerwacji jako "Twój kolejny pobyt").
 *
 * Porównanie dat: `checkout >= date('now')` — checkout to ostatni dzień pobytu,
 * więc rezerwacja jest "nadchodząca" do dnia checkoutu włącznie. Po checkoucie
 * rezerwacja staje się "historią" (widoczna w /konto/rezerwacje, nie w dashboardzie).
 *
 * @param userId ID zalogowanego usera
 * @returns Rezerwacje sortowane po checkin ASC (najbliższe pierwsze)
 */
export function listActiveBookingsForUser(
  userId: number
): BookingWithVoucher[] {
  const db = getDb();
  return db
    .prepare(
      `SELECT b.*, v.code AS voucher_code, v.percentage AS voucher_percentage
         FROM bookings b
         LEFT JOIN vouchers v ON v.used_for_pi = b.payment_intent_id
        WHERE b.user_id = ?
          AND b.status = 'paid'
          AND b.checkout >= date('now')
        ORDER BY b.checkin ASC`
    )
    .all(userId) as BookingWithVoucher[];
}

/**
 * Statystyki rezerwacji danego usera — do panelu "Moja lojalność".
 *
 * Liczy paid + refunded + partially_refunded (anulacje pomijamy bo
 * faktycznie się nie odbyły).
 */
export function getUserBookingStats(userId: number): {
  totalStays: number;
  totalNights: number;
  totalSpentGr: number;
  totalSavedGr: number;
} {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT
         COUNT(*) AS stays,
         COALESCE(SUM(nights), 0) AS nights,
         COALESCE(SUM(total_gr), 0) AS spent
       FROM bookings
       WHERE user_id = ?
         AND status IN ('paid', 'partially_refunded')`
    )
    .get(userId) as { stays: number; nights: number; spent: number };

  // Oszczędności = SUM(percentage% * (accommodation_gr + cleaning_fee_gr))
  // dla bookingów z użytym voucherem. Procent vouchera może się różnić
  // (gdyby w przyszłości pojawiły się np. -10% lub -15% promocje), więc
  // liczymy per row z JOIN.
  const savedRow = db
    .prepare(
      `SELECT COALESCE(
         SUM(
           CAST(
             (b.accommodation_gr + b.cleaning_fee_gr) * v.percentage / 100.0
             AS INTEGER
           )
         ),
         0
       ) AS saved
       FROM bookings b
       INNER JOIN vouchers v ON v.used_for_pi = b.payment_intent_id
       WHERE b.user_id = ?
         AND b.status IN ('paid', 'partially_refunded')`
    )
    .get(userId) as { saved: number };

  return {
    totalStays: row.stays,
    totalNights: row.nights,
    totalSpentGr: row.spent,
    totalSavedGr: savedRow.saved,
  };
}
