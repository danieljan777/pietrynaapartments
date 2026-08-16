#!/usr/bin/env bash
#
# Deploy pietrynaapartments-next na vh.pl — GIT PULL based (od 2026-05-31).
#
# Migracja z rsync-based na git pull-based deploy (paritet do chillinlodz).
# Repo: https://github.com/danieljan777/pietrynaapartments
# Branch produkcyjny: main
#
# ============================================================================
# WORKFLOW (jak to działa)
# ============================================================================
# 1. LOKALNIE:  TypeScript check (pre-flight — łapie błędy przed deployem)
# 2. LOKALNIE:  Auto-push lokalnych commit-ów (jeśli local ahead of origin)
# 3. ZDALNIE:   Pre-flight .htaccess + .env.local check (KRYTYCZNE)
# 4. ZDALNIE:   git fetch + reset --hard origin/main (atomic update kodu)
# 5. ZDALNIE:   Conditional npm install (tylko jeśli package.json zmieniony)
# 6. ZDALNIE:   rm -rf .next + npm run build (świeży build)
# 7. ZDALNIE:   init-db (idempotentne migracje schemy SQLite) + restart Passenger
#
# .htaccess, .env.local, node_modules, .next, data/ są w .gitignore więc
# git reset --hard ich NIE tyka.
#
# ============================================================================
# ZALETY vs poprzedni rsync-based deploy
# ============================================================================
#   ✅ Atomic — jeden git reset zamiast wielu rsync
#   ✅ Audit history — każdy deploy ma git commit hash
#   ✅ Easy rollback — git reset --hard HEAD@{1} + ponowny build
#   ✅ Brak prompt hasła (alias vhpl z ~/.ssh/config + pubkey auth)
#   ✅ Szybsze — transfer tylko diff, nie cały src/
#
# ============================================================================
# KLUCZOWE UWAGI (lessons learned)
# ============================================================================
# 1. .htaccess NIE jest auto-regenerowany przez CloudLinux Restart App.
#    Patrz pamięć: feedback_vhpl_rsync_htaccess.md
# 2. `set -u` + CloudLinux activate = CL_VIRTUAL_ENV unbound → wybuch.
#    Używamy `set -eo pipefail` (bez -u) w heredocach SSH.
#    Patrz pamięć: feedback_vhpl_node_selector_activate.md
#
# Idempotent — bezpieczne do wielokrotnego uruchomienia.
#
# ============================================================================
# UŻYCIE
# ============================================================================
#   bash scripts/deploy.sh            # deploy main branch
#
# ROLLBACK:
#   ssh vhpl "cd /home/vh15563/pietrynaapartments-next && git reset --hard HEAD@{1}"
#   bash scripts/deploy.sh
#
# ============================================================================

set -euo pipefail

BRANCH="${1:-main}"
VH_SSH="vhpl"
VH_APP_PATH="/home/vh15563/pietrynaapartments-next"
VH_DB_PATH="/home/vh15563/data/pietryna.db"
VH_NODE_ACTIVATE="/home/vh15563/nodevenv/pietrynaapartments-next/24/bin/activate"

LOCAL_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "${LOCAL_DIR}"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

step() {
  echo ""
  echo -e "${CYAN}═══════════════════════════════════════════════════════════${NC}"
  echo -e "${CYAN}▶ $1${NC}"
  echo -e "${CYAN}═══════════════════════════════════════════════════════════${NC}"
}
ok()   { echo -e "${GREEN}✓ $1${NC}"; }
warn() { echo -e "${YELLOW}⚠ $1${NC}"; }
fail() { echo -e "${RED}✗ $1${NC}"; exit 1; }

# ============================================================================
# 1/6  Pre-flight LOKALNE: TypeScript + verify katalog
# ============================================================================

step "1/6  Pre-flight LOKALNE: TypeScript + verify katalog"

if [ ! -f "package.json" ] || ! grep -q '"name".*pietryna' package.json; then
  fail "Nie jesteśmy w katalogu pietryny. Uruchom z folderu pietrynaapartments-next/"
fi
ok "Katalog pietryny potwierdzony"

[ ! -f ".env.local" ] && warn ".env.local nie istnieje lokalnie"

echo "TypeScript check..."
npx tsc --noEmit -p tsconfig.json 2>&1 | tee /tmp/tsc-pietryna-output.log >/dev/null
TSC_EXIT=${PIPESTATUS[0]}
if [ "$TSC_EXIT" -eq 0 ] && ! grep -q "error TS" /tmp/tsc-pietryna-output.log; then
  ok "TypeScript zero errors"
else
  grep "error TS" /tmp/tsc-pietryna-output.log | head -20
  fail "TypeScript ma błędy — napraw przed deploy"
fi

# ESLint — od 2026-08-14 build na serwerze ma `eslint.ignoreDuringBuilds: true`
# (OOM przy etapie lintowania), więc TA bramka jest jedynym miejscem, w którym
# lint w ogóle się wykonuje. Nie usuwaj jej bez zdjęcia flagi w next.config.ts.
echo "ESLint check..."
if npm run lint --silent > /tmp/eslint-pietryna-output.log 2>&1; then
  ok "ESLint czysty"
else
  tail -30 /tmp/eslint-pietryna-output.log
  fail "ESLint ma błędy — napraw przed deploy"
fi

if [ -n "$(git status --porcelain)" ]; then
  warn "Masz uncommitted changes lokalnie:"
  git status --short
  echo ""
  warn "⚠ Te zmiany NIE pójdą na serwer (deploy używa origin/${BRANCH})"
  read -p "Kontynuować mimo to? (yes/no): " yn
  [ "$yn" = "yes" ] || fail "Anulowane — najpierw commit lub stash"
fi

# ============================================================================
# 2/6  Auto-push lokalnych commit-ów do origin
# ============================================================================

step "2/6  Auto-push lokalnych commit-ów do origin/${BRANCH}"

git fetch origin "$BRANCH" --quiet

LOCAL_HEAD=$(git rev-parse HEAD)
REMOTE_HEAD=$(git rev-parse "origin/${BRANCH}")

if [ "$LOCAL_HEAD" = "$REMOTE_HEAD" ]; then
  ok "Lokalny == origin/$BRANCH (nic do push)"
else
  AHEAD=$(git rev-list --count "origin/${BRANCH}..HEAD" 2>/dev/null || echo "0")
  BEHIND=$(git rev-list --count "HEAD..origin/${BRANCH}" 2>/dev/null || echo "0")

  if [ "$AHEAD" -gt 0 ] && [ "$BEHIND" -eq 0 ]; then
    warn "Lokalny jest do przodu o ${AHEAD} commit(ów). Pushuję..."
    git push origin "$BRANCH"
    ok "git push origin $BRANCH"
  elif [ "$BEHIND" -gt 0 ] && [ "$AHEAD" -eq 0 ]; then
    fail "Lokalny jest za ${BEHIND} commit(ami). Pullnij: git pull origin $BRANCH"
  else
    fail "Diverged (ahead=$AHEAD, behind=$BEHIND). Rozwiąż konflikt ręcznie."
  fi
fi

# ============================================================================
# 3/6  Pre-flight VH.PL: .htaccess + .env.local check
# ============================================================================

step "3/6  Pre-flight VH.PL: .htaccess + .env.local (KRYTYCZNE)"

HTACCESS_CHECK=$(ssh "${VH_SSH}" "test -f ${VH_APP_PATH}/.htaccess && echo 'OK' || echo 'MISSING'")
if [ "$HTACCESS_CHECK" = "MISSING" ]; then
  fail "BRAK .htaccess na vh.pl: ${VH_APP_PATH}/.htaccess

Odtwórz ręcznie:
  ssh ${VH_SSH}
  cat > ${VH_APP_PATH}/.htaccess << 'HTEOF'
# DO NOT REMOVE. CLOUDLINUX PASSENGER CONFIGURATION BEGIN
PassengerAppRoot \"/home/vh15563/pietrynaapartments-next\"
PassengerBaseURI \"/\"
PassengerNodejs \"/home/vh15563/nodevenv/pietrynaapartments-next/24/bin/node\"
PassengerAppType node
PassengerStartupFile server.js
# DO NOT REMOVE. CLOUDLINUX PASSENGER CONFIGURATION END
HTEOF

Następnie uruchom deploy ponownie."
fi
ok ".htaccess istnieje na vh.pl"

ENV_CHECK=$(ssh "${VH_SSH}" "test -f ${VH_APP_PATH}/.env.local && echo 'OK' || echo 'MISSING'")
if [ "$ENV_CHECK" = "MISSING" ]; then
  fail "BRAK .env.local na vh.pl: ${VH_APP_PATH}/.env.local — odtwórz przed deployem."
fi
ok ".env.local istnieje na vh.pl"

# ============================================================================
# 4/6  Remote: git fetch + reset --hard origin/BRANCH
# ============================================================================

step "4/6  Remote: git fetch + reset --hard origin/$BRANCH"

ssh "${VH_SSH}" bash <<EOF
set -euo pipefail
cd ${VH_APP_PATH}
echo "Aktualny commit:"
git log -1 --oneline
echo ""
echo "git fetch..."
git fetch origin
echo "git reset --hard origin/${BRANCH}..."
git reset --hard origin/${BRANCH}
echo ""
echo "Po pull:"
git log -1 --oneline
EOF

ok "Remote git pull zakończony"

# ============================================================================
# 5/6  Remote: npm install (warunkowy) + npm run build
# ============================================================================

step "5/6  Remote: npm install (warunkowy) + npm run build"

# set -eo pipefail BEZ -u — CloudLinux activate używa CL_VIRTUAL_ENV
# przed jej deklaracją, -u by wywaliło "unbound variable"
ssh "${VH_SSH}" bash <<EOF
set -eo pipefail
source ${VH_NODE_ACTIVATE}
cd ${VH_APP_PATH}
unset NODE_ENV

if git diff 'HEAD@{1}' HEAD --name-only 2>/dev/null | grep -qE '^package(-lock)?\.json\$'; then
  echo "📦 package.json/lock zmienił się — npm install..."
  npm install --omit=dev --no-audit --no-fund 2>&1 | tail -10
else
  echo "📦 package.json bez zmian, pomijam npm install"
fi

echo ""
echo "🔨 rm -rf .next/ + npm run build..."
rm -rf .next/
# Twardy limit sterty V8. Bez niego Node rosnie az OOM killer ubije proces
# (objaw: "Killed" bez stack trace). 2048 MB miesci sie w limicie LVE vh.pl.
# Jesli build nadal pada — obniz do 1536, a gdy hosting ma wiecej RAM, podnies.
export NODE_OPTIONS="--max-old-space-size=1536"
npm run build 2>&1 | tail -15
EOF

ok "Remote build zakończony"

# ============================================================================
# 6/6  init-db + restart Passenger
# ============================================================================

step "6/6  init-db + restart Passenger"

ssh "${VH_SSH}" "
  set -e
  source ${VH_NODE_ACTIVATE}
  cd ${VH_APP_PATH}
  DB_PATH='${VH_DB_PATH}' node scripts/init-db.mjs && echo '✓ init-db OK'
  mkdir -p tmp && touch tmp/restart.txt && echo '✓ Passenger restart triggered'
"

# ============================================================================
# SUKCES
# ============================================================================

COMMIT_HASH=$(git log -1 --pretty=format:'%h')
COMMIT_MSG=$(git log -1 --pretty=format:'%s')

echo ""
echo -e "${GREEN}═══════════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}  ✓ DEPLOY SUCCESS — git pull based                         ${NC}"
echo -e "${GREEN}═══════════════════════════════════════════════════════════${NC}"
echo ""
echo "Deployed commit: ${COMMIT_HASH} — ${COMMIT_MSG}"
echo ""
echo "Sprawdź na żywo:"
echo "  → https://pietrynaapartments.pl/"
echo "  → https://pietrynaapartments.pl/logowanie"
echo "  → https://pietrynaapartments.pl/konto  (po zalogowaniu)"
echo "  → https://pietrynaapartments.pl/rezerwacja"
echo ""
echo "ROLLBACK:"
echo "  ssh ${VH_SSH} 'cd ${VH_APP_PATH} && git reset --hard HEAD@{1}'"
echo "  bash scripts/deploy.sh"
echo ""
echo "Historia deploys:"
echo "  ssh ${VH_SSH} 'cd ${VH_APP_PATH} && git log --oneline -10'"
echo ""
echo "Logi Passenger:"
echo "  ssh ${VH_SSH} 'tail -50 ${VH_APP_PATH}/stderr.log 2>/dev/null'"
echo ""
