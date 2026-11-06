#!/usr/bin/env bash
# Diagnostyka #3 Pietryna — ślad webhooka w logach, czyje są rezerwacje w Hostify,
# zwrotki (bounce) w skrzynce rezerwacje@.
#
# TYLKO ODCZYT. Nic nie wysyła, nic nie tworzy, nic nie zmienia.
#
# Uruchomienie (lokalnie):
#   ssh vhpl 'bash -s' < scripts/diagnose-webhook-trace.sh

APP=/home/vh15563/pietrynaapartments-next
cd "$APP" || exit 1
LOG="$APP/stderr.log"

echo; echo "══ 1. Webhook Stripe w logach (bez szumu 429)"
# Wszystko, co webhook zalogował: start eventu, maile (sent/FAILED), Hostify.
grep -nE '\[stripe webhook\]|client email|admin email|Hostify reservation|Hostify [0-9]{3}' "$LOG" \
  | grep -v 'rate_limited' | tail -n 120

echo; echo "══ 2. Szczegóły błędów maili (stack po 'email FAILED')"
grep -nA6 'email FAILED' "$LOG" | grep -v 'rate_limited' | tail -n 60

echo; echo "══ 3. Rezerwacje w Hostify zajmujące terminy vs dane z naszej bazy"
source /home/vh15563/nodevenv/pietrynaapartments-next/24/bin/activate >/dev/null 2>&1
node --env-file=.env.local --input-type=module <<'JS'
import { createRequire } from "node:module";
const require = createRequire(process.cwd() + "/package.json");
const Database = require("better-sqlite3");
const db = new Database(process.env.DB_PATH, { readonly: true, fileMustExist: true });
const key = process.env.HOSTIFY_API_KEY, base = process.env.HOSTIFY_API_URL || "https://api-rms.hostify.com";
const cases = [
  ["PIET-2026-00018", 702062475],
  ["PIET-2026-00020", 702170410],
  ["PIET-2026-00021", 702171821],
];
const pick = /^(id|listing_id|status|source|channel|channel_name|integration|guest_name|name|first_name|last_name|email|phone|check_?in|check_?out|start_date|end_date|confirmation_code|total_price|payout_price|created|created_at|updated_at|notes?)$/i;
for (const [bookingId, resId] of cases) {
  const b = db.prepare(
    `SELECT customer_name, customer_email, checkin, checkout, total_gr FROM bookings WHERE booking_id = ?`
  ).get(bookingId);
  console.log(`\n── ${bookingId} (nasza baza): ${b?.customer_name} <${b?.customer_email}> ${b?.checkin}→${b?.checkout} ${(b?.total_gr ?? 0) / 100} PLN`);
  try {
    const r = await fetch(`${base}/reservations/${resId}`, {
      headers: { "x-api-key": key, Accept: "application/json" },
      signal: AbortSignal.timeout(20000),
    });
    const j = await r.json().catch(() => ({}));
    const res = j.reservation ?? j;
    console.log(`   Hostify #${resId}  HTTP ${r.status}`);
    const walk = (o, prefix = "") => {
      for (const [k, v] of Object.entries(o ?? {})) {
        if (v && typeof v === "object" && !Array.isArray(v) && /guest|customer|channel|source/i.test(k)) walk(v, `${k}.`);
        else if (pick.test(k)) console.log(`   ${(prefix + k).padEnd(24)} ${JSON.stringify(v)}`);
      }
    };
    walk(res);
    if (!j.reservation && !j.id) console.log("   ", JSON.stringify(j).slice(0, 400));
  } catch (e) { console.log(`   ❌ ${e.name} ${e.message}`); }
}
JS

echo; echo "══ 4. Zwrotki (bounce) w skrzynce rezerwacje@ od 1.10.2026"
MB="$HOME/mail/pietrynaapartments.pl/rezerwacje"
if [ -d "$MB" ]; then
  find "$MB" -type f -newermt 2026-10-01 \( -path '*/new/*' -o -path '*/cur/*' \) 2>/dev/null \
    | xargs -r grep -liE '^Subject:.*(Undeliver|Delivery Status|failure notice|Mail delivery failed|Returned mail)' 2>/dev/null \
    | while read -r f; do
        echo "── $(date -r "$f" '+%F %T')  $(grep -m1 -i '^Subject:' "$f" | cut -c1-120)"
        grep -m3 -iE '^(Final-Recipient|Diagnostic-Code|Status):' "$f" | sed 's/^/   /'
      done
  echo "(koniec listy zwrotek)"
else
  echo "   Nie znaleziono skrzynki pod $MB"
fi

echo; echo "Koniec."
