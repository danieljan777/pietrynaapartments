#!/usr/bin/env node
/**
 * Inicjalizacja bazy SQLite dla pietrynaapartments-next.
 *
 * Uruchamiane:
 *   - lokalnie:  node scripts/init-db.mjs
 *   - na vh.pl:  node /home/USER/public_html/scripts/init-db.mjs
 *
 * Idempotentne — tworzy tabele tylko gdy nie istnieją (`CREATE TABLE IF NOT EXISTS`).
 * Bezpieczne do uruchamiania wielokrotnie — np. po każdym deploy.
 *
 * Wymagana zmienna środowiskowa:
 *   DB_PATH = ścieżka do pliku .db (np. /home/USER/data/pietryna.db).
 *   Default: ./data/app.db (lokalnie).
 *
 * WAŻNE: katalog wskazany w DB_PATH MUSI istnieć i być zapisywalny dla
 * usera, pod którym chodzi Node.js (CloudLinux LVE na vh.pl). Plik .db
 * zostanie utworzony automatycznie przy pierwszym uruchomieniu.
 *
 * Stan tabel (#46 Faza 1):
 *   - webhook_events — idempotencja Stripe webhooków
 *   - bookings — rezerwacje (sekwencer bookingId, status lifecycle, historia)
 *
 * Następne tabele dodawane będą w kolejnych taskach:
 *   - admin_actions (#48 — audyt akcji adminowych: refundy, capture, off-session)
 */

import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";

const DB_PATH = process.env.DB_PATH || path.resolve(process.cwd(), "data/app.db");

// Upewnij się, że katalog rodzica istnieje.
const dir = path.dirname(DB_PATH);
if (!fs.existsSync(dir)) {
  fs.mkdirSync(dir, { recursive: true });
  console.log(`[init-db] Created directory: ${dir}`);
}

console.log(`[init-db] Opening database at: ${DB_PATH}`);
const db = new Database(DB_PATH);

// WAL mode = lepsze concurrency dla web workloadu (wielu czytelników, jeden pisarz).
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// ── Tabela: webhook_events ────────────────────────────────────────
//
// Idempotencja webhooków Stripe. Stripe gwarantuje at-least-once delivery —
// ten sam event może przyjść kilka razy (retry po naszym 5xx, ręczny replay
// z Dashboardu, race condition po restart procesu Passenger).
//
// Logika w `src/lib/webhook-dedup.ts`:
//   - INSERT OR IGNORE z status='received' przed business logic
//   - Po zakończeniu UPDATE na 'ok' | 'error' | 'skipped'
//   - 'ok'/'skipped' = terminalny sukces → kolejne wywołania pomijane
//   - 'received'/'error' = w trakcie lub porażka → kolejne wywołanie procesuje ponownie
//     (poprawna obsługa retry po naszym 500)
//
// `payload` przechowuje JSON event.data (do debugowania, max ~100KB).
// `error_msg` non-null gdy status='error'.
db.exec(`
  CREATE TABLE IF NOT EXISTS webhook_events (
    event_id       TEXT PRIMARY KEY,
    event_type     TEXT NOT NULL,
    received_at    INTEGER NOT NULL,
    processed_at   INTEGER,
    status         TEXT NOT NULL DEFAULT 'received'
                   CHECK (status IN ('received', 'ok', 'error', 'skipped')),
    payload        TEXT,
    error_msg      TEXT
  );
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_webhook_events_received_at ON webhook_events(received_at);
  CREATE INDEX IF NOT EXISTS idx_webhook_events_status ON webhook_events(status);
  CREATE INDEX IF NOT EXISTS idx_webhook_events_type ON webhook_events(event_type);
`);

// ── Tabela: bookings ──────────────────────────────────────────────
//
// Rezerwacje — full lifecycle: draft (rezerwacja numeru przed płatnością) →
// pending (sesja Stripe utworzona) → paid (webhook po sukcesie) → opcjonalnie
// refunded / cancelled.
//
// SEKWENCER bookingId:
//   `reserveBookingId(year)` w `src/lib/bookings.ts` robi atomowy INSERT
//   z status='draft' i SELECT MAX(sequence)+1 w transakcji BEGIN IMMEDIATE.
//   Gwarantuje unikalne kolejne numery per portal per rok (PIET-2026-00001,
//   PIET-2026-00002, …). Format zgodny z canonical schema v1.1.
//
// CYKL STATUSÓW:
//   draft       — numer zarezerwowany, klient otworzył formularz/Stripe Session
//   pending     — Stripe Session utworzona, czekamy na płatność (obecny etap
//                  Stripe Checkout; w Payment Element status pomija ten stan)
//   paid        — webhook payment_intent.succeeded / checkout.session.completed
//                  potwierdził płatność. Wszystkie pola wypełnione z metadata.
//   failed      — płatność odrzucona przez Stripe (last_payment_error.code)
//   cancelled   — admin lub klient anulował przed paid
//   refunded    — refund pełny (po #48)
//   partially_refunded — refund częściowy (po #48)
//
// CLEANUP DRAFTÓW:
//   Decyzja Daniela (2026-05-15): manualne czyszczenie przez
//   `scripts/cleanup-drafts.mjs` + przyszły admin panel widok (#47).
//   Drafty nie są usuwane automatycznie — pozwalają zobaczyć kto się rozmyślił.
//
// POLA WYMAGANE (NOT NULL):
//   Minimum żeby `reserveBookingId` mógł stworzyć draft row: booking_id, year,
//   sequence, status, created_at, updated_at. Reszta jest nullable — wypełniana
//   w `markBookingPaid` po webhook payment_intent.succeeded.
db.exec(`
  CREATE TABLE IF NOT EXISTS bookings (
    id                    INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_id            TEXT UNIQUE NOT NULL,
    year                  INTEGER NOT NULL,
    sequence              INTEGER NOT NULL,

    payment_intent_id     TEXT UNIQUE,
    checkout_session_id   TEXT UNIQUE,

    apartment_id          TEXT,
    apartment_slug        TEXT,
    apartment_name        TEXT,
    checkin               TEXT,
    checkout              TEXT,
    nights                INTEGER,
    guests                INTEGER,

    customer_name         TEXT,
    customer_email        TEXT,
    customer_phone        TEXT,
    customer_country      TEXT,
    customer_language     TEXT,
    customer_notes        TEXT,

    currency              TEXT DEFAULT 'PLN',
    accommodation_gr      INTEGER DEFAULT 0,
    cleaning_fee_gr       INTEGER DEFAULT 0,
    total_gr              INTEGER DEFAULT 0,

    invoice_requested     INTEGER DEFAULT 0,
    invoice_type          TEXT,
    invoice_company_name  TEXT,
    invoice_nip           TEXT,
    invoice_address_line1 TEXT,
    invoice_address_line2 TEXT,
    invoice_postal_code   TEXT,
    invoice_city          TEXT,
    invoice_country       TEXT,
    invoice_issued_at     TEXT,

    terms_accepted_at     TEXT,
    marketing_consent     INTEGER DEFAULT 0,

    source                TEXT DEFAULT 'website',
    status                TEXT NOT NULL DEFAULT 'draft'
                          CHECK (status IN (
                            'draft', 'pending', 'paid', 'failed',
                            'cancelled', 'refunded', 'partially_refunded'
                          )),

    created_at            INTEGER NOT NULL,
    updated_at            INTEGER NOT NULL,
    paid_at               INTEGER,
    cancelled_at          INTEGER,
    refunded_at           INTEGER,
    refund_amount_gr      INTEGER DEFAULT 0,

    UNIQUE (year, sequence)
  );
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
  CREATE INDEX IF NOT EXISTS idx_bookings_checkin ON bookings(checkin);
  CREATE INDEX IF NOT EXISTS idx_bookings_customer_email ON bookings(customer_email);
  CREATE INDEX IF NOT EXISTS idx_bookings_payment_intent_id ON bookings(payment_intent_id);
  CREATE INDEX IF NOT EXISTS idx_bookings_year_sequence ON bookings(year, sequence);
  CREATE INDEX IF NOT EXISTS idx_bookings_invoice_requested ON bookings(invoice_requested);
  CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings(created_at);
`);

// ── MIGRACJA: bookings.user_id (Voucher system #53, Faza 4) ─────
//
// SQLite NIE ma `ALTER TABLE ADD COLUMN IF NOT EXISTS` — musimy
// najpierw sprawdzić `PRAGMA table_info` czy kolumna już istnieje,
// inaczej drugi run init-db rzuci "duplicate column name".
//
// Strategia: dla każdej nowej kolumny (`user_id`) sprawdzamy
// existence + dodajemy z NULL default (nie blokujemy istniejących
// rezerwacji bez konta — 6 starych bookingów zostaje z user_id=NULL).
//
// Decyzja Daniela (2026-05-21): NIE retroaktywujemy starych bookingów
// na nowych userów — czystsze, brak ryzyka błędnego dopasowania po
// emailu (jeden email ↔ wielu userów teoretycznie możliwe gdyby kiedyś
// rozdzielić konto firmowe od prywatnego pod tym samym mailem).
function migrateBookingsAddUserId() {
  const cols = db.prepare("PRAGMA table_info(bookings)").all();
  const hasUserId = cols.some((c) => c.name === "user_id");
  if (!hasUserId) {
    db.exec(`ALTER TABLE bookings ADD COLUMN user_id INTEGER`);
    console.log("[init-db] Migration: added bookings.user_id");
  }
  // Index zawsze CREATE IF NOT EXISTS — bezpieczne.
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON bookings(user_id)`
  );
}
migrateBookingsAddUserId();

// ── Tabela: users (Voucher system #53 — port z chillinlodz.pl) ───
//
// Konta klienta — opcjonalne podczas rezerwacji (klient może być guest
// lub utworzyć konto z checkboxem "Utwórz konto + odbierz -5% od razu").
// Welcome voucher -5% tworzony automatycznie przy rejestracji.
//
// `email` jest UNIQUE i COLLATE NOCASE (case-insensitive — "Daniel@x.pl"
// = "daniel@x.pl"). Email walidowany regex w API endpointach.
// `password_hash` to bcrypt $2a$10$... (60 znaków). NIGDY plaintext.
// `email_verified` — flaga (0/1), na razie zawsze 0 (verification flow
// to przyszły task, nie blokujący dla welcome voucher / login).
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    email           TEXT UNIQUE NOT NULL COLLATE NOCASE,
    password_hash   TEXT NOT NULL,
    first_name      TEXT NOT NULL,
    last_name       TEXT NOT NULL,
    phone           TEXT,
    email_verified  INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
`);

// ── Tabela: vouchers (Voucher system #53 — port z chillinlodz.pl) ─
//
// Każdy user dostaje WELCOME voucher -5% przy rejestracji. Voucher jest
// jednorazowy (status: active → used) i przypisany na sztywno do user_id.
// `used_for_pi` przechowuje ID Stripe PaymentIntenta, w którym voucher
// został wykorzystany — pozwala prześledzić w księgowości.
//
// `percentage` ograniczone 1-50% (CHECK constraint) — defence in depth
// przed bugiem w aplikacji (np. zapisanie 100% omyłkowo).
// `expires_at` opcjonalny — welcome voucher domyślnie NIE wygasa.
db.exec(`
  CREATE TABLE IF NOT EXISTS vouchers (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id         INTEGER NOT NULL,
    code            TEXT UNIQUE NOT NULL COLLATE NOCASE,
    percentage      INTEGER NOT NULL CHECK (percentage > 0 AND percentage <= 50),
    status          TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active', 'used', 'expired')),
    expires_at      TEXT,
    used_at         TEXT,
    used_for_pi     TEXT,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_vouchers_user_id ON vouchers(user_id);
  CREATE INDEX IF NOT EXISTS idx_vouchers_code ON vouchers(code);
  CREATE INDEX IF NOT EXISTS idx_vouchers_status ON vouchers(status);
`);

// ── MIGRACJA: vouchers → v2 schema (admin vouchers cockpit, 2026-07-04) ─
//
// Dodaje kolumny: sequential_number, type, amount_gr, recipient_name, note,
// created_by_admin, created_by_admin_email, used_for_booking_id.
// Zmienia: user_id NOT NULL → nullable (admin vouchery bez przypisania),
//          status dodaje 'cancelled', percentage → nullable (fixed vouchers).
//
// SQLite NIE obsługuje ALTER COLUMN ani DROP CONSTRAINT — jedyna opcja to
// rename + recreate + copy + drop.
// Istniejące dane zostają skopiowane: type='percentage', amount_gr=NULL,
// sequential_number=0 (placeholder), recipient/note/admin = NULL.
{
  const cols = db.prepare("PRAGMA table_info(vouchers)").all();
  const hasSeqNum = cols.some((c) => c.name === "sequential_number");
  if (!hasSeqNum) {
    console.log("[init-db] Migration: vouchers → v2 schema...");
    db.exec(`ALTER TABLE vouchers RENAME TO vouchers_legacy_v1;`);
    db.exec(`
      CREATE TABLE vouchers (
        id                    INTEGER PRIMARY KEY AUTOINCREMENT,
        sequential_number     INTEGER NOT NULL DEFAULT 0,
        user_id               INTEGER,
        code                  TEXT UNIQUE NOT NULL COLLATE NOCASE,
        type                  TEXT NOT NULL DEFAULT 'percentage'
                              CHECK (type IN ('percentage', 'fixed')),
        percentage            INTEGER
                              CHECK (percentage IS NULL OR (percentage > 0 AND percentage <= 100)),
        amount_gr             INTEGER
                              CHECK (amount_gr IS NULL OR amount_gr >= 100),
        status                TEXT NOT NULL DEFAULT 'active'
                              CHECK (status IN ('active', 'used', 'expired', 'cancelled')),
        recipient_name        TEXT,
        note                  TEXT,
        created_by_admin      INTEGER NOT NULL DEFAULT 0,
        created_by_admin_email TEXT,
        expires_at            TEXT,
        used_at               TEXT,
        used_for_pi           TEXT,
        used_for_booking_id   TEXT,
        created_at            TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      );
    `);
    db.exec(`
      INSERT INTO vouchers (
        id, sequential_number, user_id, code, type, percentage, amount_gr,
        status, recipient_name, note, created_by_admin, created_by_admin_email,
        expires_at, used_at, used_for_pi, used_for_booking_id, created_at
      )
      SELECT
        id, 0, user_id, code, 'percentage', percentage, NULL,
        status, NULL, NULL, 0, NULL,
        expires_at, used_at, used_for_pi, NULL, created_at
      FROM vouchers_legacy_v1;
    `);
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_vouchers_user_id ON vouchers(user_id);
      CREATE INDEX IF NOT EXISTS idx_vouchers_code ON vouchers(code);
      CREATE INDEX IF NOT EXISTS idx_vouchers_status ON vouchers(status);
      DROP TABLE vouchers_legacy_v1;
    `);
    console.log("[init-db] Migration: vouchers v2 done.");
  }
}

// ── Tabela: voucher_sequence (sekwencer numerów dla admin voucherów) ──
db.exec(`
  CREATE TABLE IF NOT EXISTS voucher_sequence (
    year     INTEGER PRIMARY KEY,
    last_seq INTEGER NOT NULL DEFAULT 0
  );
`);

// ── Tabela: password_resets (Voucher system #53 — port z chillin) ─
//
// Reset hasła przez email (32-znakowy URL-safe token). W URL:
// /reset-hasla/<token>. Klient klika link → wpisuje nowe hasło → consume.
//
// `attempts` rośnie przy każdej nieudanej próbie (np. wpisanie złego
// hasła — rzadkie, ale defence). >5 → invalidate reset.
// `used_at` non-null po pomyślnej zmianie hasła — record jednorazowy.
// `expires_at` = created_at + 15 min (ustawiane przez aplikację).
//
// Uwaga: chillin wspiera też SMS (method='sms', 6-cyfrowy kod). Pietryna
// na razie tylko 'email'. Schema zachowuje method dla compat i przyszłej
// ewentualnej rozbudowy.
db.exec(`
  CREATE TABLE IF NOT EXISTS password_resets (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id         INTEGER NOT NULL,
    method          TEXT NOT NULL CHECK (method IN ('sms', 'email')),
    code_or_token   TEXT UNIQUE NOT NULL,
    attempts        INTEGER NOT NULL DEFAULT 0,
    used_at         TEXT,
    expires_at      TEXT NOT NULL,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);
  CREATE INDEX IF NOT EXISTS idx_password_resets_token ON password_resets(code_or_token);
  CREATE INDEX IF NOT EXISTS idx_password_resets_expires ON password_resets(expires_at);
`);

// Re-create indexes for vouchers (idempotentne — IF NOT EXISTS)
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_vouchers_user_id ON vouchers(user_id);
  CREATE INDEX IF NOT EXISTS idx_vouchers_code ON vouchers(code);
  CREATE INDEX IF NOT EXISTS idx_vouchers_status ON vouchers(status);
`);

// ── Tabela: offers ─────────────────────────────────────────────────────────
//
// Oferty indywidualne tworzone przez cockpit. Cockpit ZAPISUJE, pietryna
// tylko CZYTA (lib/offers.ts). Cena, daty i apartament są źródłem prawdy —
// webhook Stripe tylko oznacza status='paid' i tworzy rezerwację w Hostify.
//
// Wszystkie kwoty w groszach (integer). Status lifecycle:
//   active → paid (po płatności), cancelled (admin), expired (po expires_at).
db.exec(`
  CREATE TABLE IF NOT EXISTS offers (
    id                       INTEGER PRIMARY KEY AUTOINCREMENT,
    token                    TEXT UNIQUE NOT NULL,
    sequential_number        INTEGER NOT NULL,
    status                   TEXT NOT NULL DEFAULT 'active'
                             CHECK (status IN ('active','paid','expired','cancelled')),
    apartment_id             TEXT NOT NULL,
    apartment_slug           TEXT NOT NULL,
    apartment_name           TEXT NOT NULL,
    checkin                  TEXT NOT NULL,
    checkout                 TEXT NOT NULL,
    nights                   INTEGER NOT NULL,
    guests                   INTEGER NOT NULL,
    regular_nightly_avg_gr   INTEGER NOT NULL DEFAULT 0,
    regular_accommodation_gr INTEGER NOT NULL DEFAULT 0,
    promo_nightly_gr         INTEGER NOT NULL DEFAULT 0,
    promo_accommodation_gr   INTEGER NOT NULL DEFAULT 0,
    cleaning_fee_gr          INTEGER NOT NULL DEFAULT 0,
    extras_json              TEXT,
    extras_total_gr          INTEGER NOT NULL DEFAULT 0,
    regular_total_gr         INTEGER NOT NULL DEFAULT 0,
    promo_total_gr           INTEGER NOT NULL,
    currency                 TEXT NOT NULL DEFAULT 'PLN',
    customer_first_name      TEXT NOT NULL DEFAULT '',
    customer_last_name       TEXT NOT NULL DEFAULT '',
    customer_email           TEXT NOT NULL DEFAULT '',
    customer_phone           TEXT,
    company_name             TEXT,
    nip                      TEXT,
    address_line1            TEXT,
    address_line2            TEXT,
    postal_code              TEXT,
    city                     TEXT,
    country                  TEXT DEFAULT 'PL',
    invoice_requested        INTEGER NOT NULL DEFAULT 0,
    note                     TEXT,
    blocked                  INTEGER NOT NULL DEFAULT 0,
    expires_at               TEXT,
    booking_id               TEXT,
    stripe_session_id        TEXT,
    paid_at                  TEXT,
    paid_by_name             TEXT,
    paid_by_email            TEXT,
    created_by_admin_email   TEXT,
    created_at               TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at               TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_offers_token ON offers(token);
  CREATE INDEX IF NOT EXISTS idx_offers_status ON offers(status);
  CREATE INDEX IF NOT EXISTS idx_offers_created ON offers(created_at);
  CREATE INDEX IF NOT EXISTS idx_offers_booking ON offers(booking_id);
`);

// ── Tabela: offer_sequence ─────────────────────────────────────────────────
//
// Sekwencyjny numer oferty per rok (OFF-YYYY-NNN). Osobna tabela zamiast
// MAX(id)+1 — odporna na anulowania i luki.
db.exec(`
  CREATE TABLE IF NOT EXISTS offer_sequence (
    year     INTEGER PRIMARY KEY,
    last_seq INTEGER NOT NULL DEFAULT 0
  );
`);

console.log("[init-db] Schema verified. Tables:");
const tables = db
  .prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  )
  .all();
tables.forEach((t) => console.log("  -", t.name));

const webhookCount = db.prepare("SELECT COUNT(*) AS n FROM webhook_events").get().n;
const bookingsCount = db.prepare("SELECT COUNT(*) AS n FROM bookings").get().n;
const draftCount = db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE status = 'draft'").get().n;
const paidCount = db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE status = 'paid'").get().n;
const userCount = db.prepare("SELECT COUNT(*) AS n FROM users").get().n;
const voucherCount = db.prepare("SELECT COUNT(*) AS n FROM vouchers").get().n;
const resetCount = db.prepare("SELECT COUNT(*) AS n FROM password_resets").get().n;
const offerCount = db.prepare("SELECT COUNT(*) AS n FROM offers").get().n;
const offerActiveCount = db.prepare("SELECT COUNT(*) AS n FROM offers WHERE status = 'active'").get().n;
console.log(
  `[init-db] Current state: ${webhookCount} webhook events, ${bookingsCount} bookings ` +
    `(${draftCount} draft, ${paidCount} paid)`
);
console.log(
  `[init-db]                ${userCount} users, ${voucherCount} vouchers, ${resetCount} active resets`
);
console.log(
  `[init-db]                ${offerCount} offers (${offerActiveCount} active)`
);

db.close();
console.log("[init-db] Done.");
