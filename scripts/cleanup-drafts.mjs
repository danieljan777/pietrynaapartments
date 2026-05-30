#!/usr/bin/env node
/**
 * Cleanup draftów rezerwacji — manualny skrypt CLI.
 *
 * Drafty to wiersze w `bookings` ze status='draft' — rezerwacje numeru
 * `bookingId` które klient otworzył (formularz/Stripe Session) ale nigdy
 * nie zakończył płatności. Stripe Session wygasa po 30 minutach, więc
 * po godzinie draft jest praktycznie martwy.
 *
 * UŻYCIE:
 *
 *   # Pokaż listę draftów (bez usuwania)
 *   node scripts/cleanup-drafts.mjs
 *
 *   # Pokaż drafty starsze niż 24h
 *   node scripts/cleanup-drafts.mjs --older-than 24
 *
 *   # Usuń drafty starsze niż 24h (potwierdzenie wymagane)
 *   node scripts/cleanup-drafts.mjs --older-than 24 --delete
 *
 *   # Wymuś usunięcie bez potwierdzenia (do skryptów/cron-a)
 *   node scripts/cleanup-drafts.mjs --older-than 24 --delete --yes
 *
 * Wymagana zmienna środowiskowa: DB_PATH (lub default ./data/app.db).
 *
 * UWAGA: ten skrypt usuwa rekordy. Webhook idempotencja (#45) NIE chroni —
 * jeśli kasujemy draft a w międzyczasie nadejdzie webhook z paid statusem,
 * markBookingPaid nie znajdzie rekordu (booking_id już nie istnieje).
 * Dlatego default 24h jest bezpieczny — Stripe Session jest dawno wygasłe.
 */

import Database from "better-sqlite3";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

// ── Parse args ────────────────────────────────────────────────────
const args = process.argv.slice(2);
const flags = {
  olderThanHours: null,
  delete: false,
  yes: false,
};

for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--older-than" || a === "-t") {
    flags.olderThanHours = parseInt(args[++i], 10);
    if (!Number.isFinite(flags.olderThanHours) || flags.olderThanHours < 0) {
      console.error("[cleanup] --older-than wymaga liczby całkowitej >= 0");
      process.exit(2);
    }
  } else if (a === "--delete" || a === "-d") {
    flags.delete = true;
  } else if (a === "--yes" || a === "-y") {
    flags.yes = true;
  } else if (a === "--help" || a === "-h") {
    printHelp();
    process.exit(0);
  } else {
    console.error(`[cleanup] nieznana flaga: ${a}`);
    printHelp();
    process.exit(2);
  }
}

function printHelp() {
  console.log(`
Cleanup draftów rezerwacji.

Użycie:
  node scripts/cleanup-drafts.mjs [opcje]

Opcje:
  -t, --older-than <h>   Tylko drafty starsze niż N godzin (default: wszystkie)
  -d, --delete           Usuń (bez tej flagi tylko listing)
  -y, --yes              Bez potwierdzenia przed delete
  -h, --help             Pomoc
`);
}

// ── Connect to DB ─────────────────────────────────────────────────
const DB_PATH = process.env.DB_PATH || path.resolve(process.cwd(), "data/app.db");
console.log(`[cleanup] Database: ${DB_PATH}`);

const db = new Database(DB_PATH, { readonly: !flags.delete });
db.pragma("journal_mode = WAL");

// ── Find drafts ───────────────────────────────────────────────────
let query = `SELECT booking_id, year, sequence, customer_email, customer_name,
                    apartment_slug, created_at
               FROM bookings
              WHERE status = 'draft'`;
const params = [];

if (flags.olderThanHours !== null) {
  const cutoff = Date.now() - flags.olderThanHours * 60 * 60 * 1000;
  query += ` AND created_at < ?`;
  params.push(cutoff);
}

query += ` ORDER BY created_at ASC`;

const drafts = db.prepare(query).all(...params);

console.log(
  `[cleanup] Znaleziono ${drafts.length} draftów` +
    (flags.olderThanHours !== null
      ? ` starszych niż ${flags.olderThanHours}h`
      : "")
);

if (drafts.length === 0) {
  db.close();
  process.exit(0);
}

// ── List drafts ───────────────────────────────────────────────────
console.log("");
console.log(
  "  booking_id          year  seq  created                customer / apartment"
);
console.log(
  "  ------------------- ----  ---  ---------------------  ----------------------"
);
for (const d of drafts) {
  const date = new Date(d.created_at).toISOString().replace("T", " ").slice(0, 19);
  const who = [d.customer_name, d.customer_email].filter(Boolean).join(" / ") || "(brak danych)";
  const where = d.apartment_slug || "—";
  console.log(
    `  ${d.booking_id.padEnd(19)} ${String(d.year).padEnd(4)}  ${String(d.sequence).padStart(3)}  ${date}  ${who.slice(0, 30)} / ${where}`
  );
}
console.log("");

// ── If not --delete, exit ─────────────────────────────────────────
if (!flags.delete) {
  console.log("[cleanup] Tryb listingu. Dodaj --delete żeby usunąć.");
  db.close();
  process.exit(0);
}

// ── Confirm delete ────────────────────────────────────────────────
if (!flags.yes) {
  const rl = readline.createInterface({ input, output });
  const answer = await rl.question(
    `Usunąć ${drafts.length} draftów? [y/N] `
  );
  rl.close();
  if (answer.trim().toLowerCase() !== "y") {
    console.log("[cleanup] Anulowano.");
    db.close();
    process.exit(0);
  }
}

// ── Delete ────────────────────────────────────────────────────────
let deleteQuery = `DELETE FROM bookings WHERE status = 'draft'`;
const deleteParams = [];
if (flags.olderThanHours !== null) {
  const cutoff = Date.now() - flags.olderThanHours * 60 * 60 * 1000;
  deleteQuery += ` AND created_at < ?`;
  deleteParams.push(cutoff);
}

const result = db.prepare(deleteQuery).run(...deleteParams);
console.log(`[cleanup] Usunięto ${result.changes} draftów.`);

db.close();
