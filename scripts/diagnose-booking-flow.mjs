#!/usr/bin/env node
/**
 * Diagnostyka przepływu rezerwacji Pietryna:
 *   Stripe webhook → bookings (Cockpit) → SMTP (maile) → Hostify
 *
 * TYLKO ODCZYT. Skrypt:
 *   - NIE wysyła żadnego maila (SMTP: tylko połączenie + logowanie, `verify()`),
 *   - NIE tworzy rezerwacji w Hostify (tylko GET /listings),
 *   - NIE zmienia niczego w bazie (otwiera ją w trybie readonly),
 *   - NIE wypisuje sekretów (hasła i klucze tylko jako "ustawione / BRAK").
 *
 * Uruchamiać NA SERWERZE, z katalogu aplikacji, po aktywacji venv:
 *   node --env-file=.env.local scripts/diagnose-booking-flow.mjs
 */
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";

const require = createRequire(path.join(process.cwd(), "package.json"));
const env = process.env;

const line = (t) => console.log(`\n══ ${t} ${"═".repeat(Math.max(0, 66 - t.length))}`);
const secret = (v) => (v ? `ustawione (${String(v).length} znaków)` : "❌ BRAK");
const plain = (v) => (v ? String(v) : "❌ BRAK");
const ts = (ms) => (ms ? new Date(Number(ms)).toLocaleString("pl-PL", { timeZone: "Europe/Warsaw" }) : "—");

// ── 1. Konfiguracja ─────────────────────────────────────────────────────
line("1. Konfiguracja z .env.local");
const sk = env.STRIPE_SECRET_KEY || "";
console.log("Tryb Stripe            :", sk.startsWith("sk_live_") ? "LIVE" : sk.startsWith("sk_test_") ? "⚠ TEST (Hostify jest celowo POMIJANY)" : "❌ BRAK/nieznany");
console.log("STRIPE_WEBHOOK_SECRET  :", secret(env.STRIPE_WEBHOOK_SECRET));
console.log("SMTP_HOST              :", plain(env.SMTP_HOST));
console.log("SMTP_PORT              :", plain(env.SMTP_PORT));
console.log("SMTP_USER              :", plain(env.SMTP_USER));
console.log("SMTP_PASS              :", secret(env.SMTP_PASS));
console.log("EMAIL_FROM             :", plain(env.EMAIL_FROM));
console.log("EMAIL_ADMIN            :", plain(env.EMAIL_ADMIN));
console.log("HOSTIFY_API_KEY        :", secret(env.HOSTIFY_API_KEY));
console.log("DB_PATH                :", env.DB_PATH || "(domyślnie data/app.db)");

// ── 2. Baza: rezerwacje i webhooki ──────────────────────────────────────
line("2. Ostatnie rezerwacje (tabela bookings)");
let db = null;
try {
  const Database = require("better-sqlite3");
  const dbPath = env.DB_PATH || path.resolve(process.cwd(), "data/app.db");
  db = new Database(dbPath, { readonly: true, fileMustExist: true });
  const bookings = db
    .prepare(
      `SELECT booking_id, status, apartment_slug, checkin, checkout, total_gr,
              payment_intent_id, created_at, paid_at
         FROM bookings
        WHERE status != 'draft'
        ORDER BY created_at DESC LIMIT 10`
    )
    .all();
  for (const b of bookings) {
    console.log(
      `${b.booking_id.padEnd(16)} ${String(b.status).padEnd(10)} ${String(b.apartment_slug ?? "").padEnd(13)} ` +
        `${b.checkin ?? "?"}→${b.checkout ?? "?"} ${(b.total_gr / 100).toFixed(2)} PLN  ` +
        `utw.: ${ts(b.created_at)}  opłac.: ${ts(b.paid_at)}  PI=${b.payment_intent_id ?? "—"}`
    );
  }
  if (bookings.length === 0) console.log("(brak rezerwacji poza draftami)");
} catch (e) {
  console.log("❌ Nie udało się odczytać bookings:", e.message);
}

line("3. Ostatnie webhooki Stripe (tabela webhook_events)");
try {
  if (db) {
    const events = db
      .prepare(
        `SELECT event_id, event_type, status, received_at, processed_at, error_msg
           FROM webhook_events ORDER BY received_at DESC LIMIT 15`
      )
      .all();
    for (const e of events) {
      const flag = e.status === "received" ? "  ⚠ ZAWIESZONY (nigdy nie dokończony)" : e.status === "error" ? "  ❌" : "";
      console.log(
        `${ts(e.received_at).padEnd(20)} ${e.event_type.padEnd(28)} ${e.status.padEnd(8)} ` +
          `koniec: ${ts(e.processed_at)}${flag}${e.error_msg ? `\n      └─ ${e.error_msg.slice(0, 300)}` : ""}`
      );
    }
    if (events.length === 0) console.log("⚠ BRAK jakichkolwiek webhooków — Stripe nie dociera do serwera.");
    const stats = db
      .prepare(
        `SELECT status, COUNT(*) AS n FROM webhook_events
          WHERE received_at >= ? GROUP BY status`
      )
      .all(Date.now() - 30 * 864e5);
    console.log("\nOstatnie 30 dni:", stats.map((s) => `${s.status}=${s.n}`).join(", ") || "brak");
  }
} catch (e) {
  console.log("❌ Nie udało się odczytać webhook_events:", e.message);
}

// ── 4. SMTP ─────────────────────────────────────────────────────────────
line("4. SMTP — połączenie TCP");
const smtpHost = env.SMTP_HOST;
const smtpPort = Number(env.SMTP_PORT);
if (smtpHost && smtpPort) {
  await new Promise((resolve) => {
    const t0 = Date.now();
    const sock = net.connect({ host: smtpHost, port: smtpPort });
    sock.setTimeout(10_000);
    sock.on("connect", () => { console.log(`✅ TCP ${smtpHost}:${smtpPort} otwarte w ${Date.now() - t0} ms`); sock.destroy(); resolve(); });
    sock.on("timeout", () => { console.log(`❌ TCP ${smtpHost}:${smtpPort} — TIMEOUT po 10 s (port zablokowany/serwer nie odpowiada)`); sock.destroy(); resolve(); });
    sock.on("error", (e) => { console.log(`❌ TCP ${smtpHost}:${smtpPort} — ${e.code || e.message}`); resolve(); });
  });

  line("5. SMTP — handshake TLS + logowanie (verify, BEZ wysyłki)");
  try {
    const nodemailer = require("nodemailer");
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      requireTLS: smtpPort !== 465,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 20_000,
    });
    const t0 = Date.now();
    await transporter.verify();
    console.log(`✅ SMTP OK — zalogowano jako ${env.SMTP_USER} w ${Date.now() - t0} ms`);
  } catch (e) {
    console.log(`❌ SMTP BŁĄD: code=${e.code ?? "—"} responseCode=${e.responseCode ?? "—"}`);
    console.log(`   ${String(e.response || e.message).slice(0, 300)}`);
  }
} else {
  console.log("❌ Pomijam — brak SMTP_HOST/SMTP_PORT");
}

// ── 6. Hostify ──────────────────────────────────────────────────────────
line("6. Hostify — GET /listings (tylko odczyt)");
if (env.HOSTIFY_API_KEY) {
  try {
    const t0 = Date.now();
    const res = await fetch(`${env.HOSTIFY_API_URL || "https://api-rms.hostify.com"}/listings?per_page=1`, {
      headers: { "x-api-key": env.HOSTIFY_API_KEY, Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
    const body = await res.text();
    console.log(`${res.ok ? "✅" : "❌"} HTTP ${res.status} w ${Date.now() - t0} ms — ${body.slice(0, 160)}`);
  } catch (e) {
    console.log("❌ Hostify niedostępne:", e.name, e.message);
  }
} else {
  console.log("❌ Pomijam — brak HOSTIFY_API_KEY");
}

db?.close();
console.log("\nKoniec diagnostyki.\n");
