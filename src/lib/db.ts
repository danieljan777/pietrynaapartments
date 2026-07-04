import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";

/**
 * SQLite singleton dla pietrynaapartments-next.
 *
 * Konfiguracja przez env:
 *   DB_PATH = /home/USER/data/pietryna.db (na vh.pl)
 *           = ./data/app.db (lokalnie, default)
 *
 * Plik bazy utworzy się automatycznie przy pierwszym połączeniu, ale schemat
 * tabel MUSI być zaaplikowany wcześniej przez `node scripts/init-db.mjs`.
 *
 * WAL mode = lepsze concurrency dla web workloadu (wielu czytelników, jeden pisarz).
 * Passenger na vh.pl może spawnować kilka procesów Node.js równolegle — WAL pomaga
 * uniknąć blokad SQLITE_BUSY przy współbieżnych zapisach.
 *
 * Tabele (stan na #45):
 *   - webhook_events — idempotencja Stripe webhooków (deduplikacja po event.id)
 *
 * Tabele planowane na przyszłość:
 *   - bookings (#46+ — rezerwacje po migracji na Payment Element)
 *   - admin_actions (#48 — audyt log refundów i innych akcji adminowych)
 */

const DB_PATH =
  process.env.DB_PATH || path.resolve(process.cwd(), "data/app.db");

let _db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (_db) return _db;

  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  _db = new Database(DB_PATH);
  _db.pragma("journal_mode = WAL");
  _db.pragma("foreign_keys = ON");
  return _db;
}

// ── Typy współdzielone z całą aplikacją (Voucher system #53) ──────

/**
 * Pełen wiersz `users` z DB. Pole `password_hash` NIGDY nie powinno
 * wypłynąć poza backend (frontend dostaje `PublicUser` przez `toPublicUser`).
 */
export interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  email_verified: number; // 0/1
  created_at: string;
  updated_at: string;
}

/**
 * Voucher rabatowy — welcome (-5%) tworzony przy rejestracji lub przez admina
 * w cockpit. Status active → used / cancelled.
 *
 * Schema v2 (2026-07-04): user_id nullable (admin-created anonymous/named vouchers),
 * type ('percentage' | 'fixed'), admin fields, sequential_number, cancelled status.
 */
export interface VoucherRow {
  id: number;
  sequential_number: number;
  user_id: number | null;   // null = bez przypisania (anonymous/named admin voucher)
  code: string;
  type: "percentage" | "fixed";
  percentage: number | null; // null dla fixed-type
  amount_gr: number | null;  // null dla percentage-type, grosze dla fixed
  status: "active" | "used" | "expired" | "cancelled";
  recipient_name: string | null;
  note: string | null;
  created_by_admin: number;          // 0 = system (welcome), 1 = admin cockpit
  created_by_admin_email: string | null;
  expires_at: string | null;
  used_at: string | null;
  used_for_pi: string | null;
  used_for_booking_id: string | null;
  created_at: string;
}

/**
 * Reset hasła przez email — 32-znakowy URL-safe token w linku
 * `/reset-hasla/<token>`. Wygasa po 15 min. Rate-limited 1× / 5 min per user.
 *
 * Schema zachowuje `method` (sms/email) dla compat z chillin'a — pietryna
 * używa tylko 'email' (na razie).
 */
export interface PasswordResetRow {
  id: number;
  user_id: number;
  method: "sms" | "email";
  code_or_token: string;
  attempts: number;
  used_at: string | null;
  expires_at: string;
  created_at: string;
}

/**
 * Wersja Usera wystawiana na zewnątrz (frontend, JWT payload, API response).
 * BEZ `password_hash` — never expose. Pola w camelCase (JS convention)
 * zamiast snake_case (DB convention).
 */
export interface PublicUser {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  emailVerified: boolean;
  createdAt: string;
}

/**
 * Konwertuje UserRow z DB na PublicUser do publicznego użytku.
 * Strip password_hash + camelCase pola.
 */
export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    phone: row.phone,
    emailVerified: row.email_verified === 1,
    createdAt: row.created_at,
  };
}
