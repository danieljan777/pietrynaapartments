#!/usr/bin/env bash
# Diagnostyka #2 Pietryna — skąd aplikacja bierze konfigurację, co mówią logi,
# co Hostify ma w kalendarzu dla 3 nieudanych rezerwacji.
#
# TYLKO ODCZYT. Sekrety NIGDY nie są wypisywane — zamiast nich "odcisk"
# (pierwsze 8 znaków SHA-256), żeby dało się porównać, czy dwa źródła
# mają TĘ SAMĄ wartość, bez ujawniania jej.
#
# Uruchomienie (lokalnie):
#   ssh vhpl 'bash -s' < scripts/diagnose-env-logs.sh

APP=/home/vh15563/pietrynaapartments-next
cd "$APP" || exit 1
KEYS='^(STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|SMTP_HOST|SMTP_PORT|SMTP_USER|SMTP_PASS|EMAIL_FROM|EMAIL_ADMIN|HOSTIFY_API_KEY|HOSTIFY_API_URL|DB_PATH|NODE_ENV)='
PUBLIC='^(SMTP_HOST|SMTP_PORT|SMTP_USER|EMAIL_FROM|EMAIL_ADMIN|HOSTIFY_API_URL|DB_PATH|NODE_ENV)$'

show_kv() { # czyta linie KEY=VALUE ze stdin
  while IFS= read -r l; do
    k="${l%%=*}"; v="${l#*=}"; v="${v%\"}"; v="${v#\"}"; v="${v%\'}"; v="${v#\'}"
    if [[ "$k" =~ $PUBLIC ]]; then
      printf '   %-22s = %s\n' "$k" "$v"
    else
      pre=""; [[ "$k" == STRIPE_SECRET_KEY ]] && pre="${v:0:8}… "
      printf '   %-22s = %s(%d zn., odcisk %s)\n' "$k" "$pre" "${#v}" "$(printf %s "$v" | sha256sum | cut -c1-8)"
    fi
  done
}

echo; echo "══ 1. Pliki .env* w katalogu aplikacji"
ls -la .env* 2>/dev/null || echo "   (brak)"
for f in .env .env.production .env.local .env.production.local; do
  [ -f "$f" ] || continue
  echo; echo "── $f"
  grep -E "$KEYS" "$f" | show_kv
done

echo; echo "══ 2. Zmienne ustawione w cPanel → Setup Node.js App (działający proces)"
FOUND=0
for p in $(pgrep -u "$(id -u)" -f 'node|lsnode' 2>/dev/null); do
  [ -r "/proc/$p/environ" ] || continue
  cwd=$(readlink "/proc/$p/cwd" 2>/dev/null)
  [[ "$cwd" == "$APP"* ]] || continue
  FOUND=1
  echo "── PID $p  ($(tr '\0' ' ' < /proc/$p/cmdline | cut -c1-80))"
  tr '\0' '\n' < "/proc/$p/environ" | grep -E "$KEYS" | show_kv
done
[ $FOUND -eq 0 ] && echo "   Brak działającego procesu aplikacji (uśpiony). Otwórz https://pietrynaapartments.pl i uruchom skrypt ponownie."

echo; echo "══ 3. Logi aplikacji"
for f in "$APP"/stderr.log "$APP"/*.log "$APP"/logs/*.log "$HOME"/logs/*pietryna* ; do
  [ -f "$f" ] || continue
  echo; echo "── $f  ($(du -h "$f" | cut -f1), zmieniony $(date -r "$f" '+%F %T'))"
  grep -nE 'stripe webhook|email FAILED|SMTP|EAUTH|ETIMEDOUT|ECONN|ESOCKET|Hostify|hostify\]' "$f" | tail -n 80
done

echo; echo "══ 4. Hostify — kalendarz dla nieudanych rezerwacji"
source /home/vh15563/nodevenv/pietrynaapartments-next/24/bin/activate >/dev/null 2>&1
node --env-file=.env.local --input-type=module <<'JS'
const key = process.env.HOSTIFY_API_KEY, base = process.env.HOSTIFY_API_URL || "https://api-rms.hostify.com";
const cases = [
  ["PIET-2026-00018 A1", "700052613", "2026-10-15", "2026-10-16"],
  ["PIET-2026-00020 A1", "700052613", "2026-11-08", "2026-11-09"],
  ["PIET-2026-00021 A2", "700052615", "2026-11-07", "2026-11-08"],
];
for (const [label, id, from, to] of cases) {
  try {
    const u = new URL(base + "/calendar");
    u.search = new URLSearchParams({ listing_id: id, start_date: from, end_date: to });
    const r = await fetch(u, { headers: { "x-api-key": key, Accept: "application/json" }, signal: AbortSignal.timeout(20000) });
    const j = await r.json().catch(() => ({}));
    console.log(`\n── ${label}  listing ${id}  ${from}→${to}  HTTP ${r.status}`);
    for (const d of j.calendar ?? []) {
      const extra = Object.entries(d).filter(([k]) => /reserv|guest|note|min|stay|status|channel/i.test(k))
        .map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(" ");
      console.log(`   ${d.date}  ${extra}`);
    }
    if (!j.calendar) console.log("   ", JSON.stringify(j).slice(0, 300));
  } catch (e) { console.log(`\n── ${label}: ❌ ${e.name} ${e.message}`); }
}
JS
echo; echo "Koniec."
