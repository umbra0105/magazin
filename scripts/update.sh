#!/usr/bin/env bash
# Actualizarea pachetului de producție la o versiune nouă, dintr-o ARHIVĂ de imagini (Faza 19): oprire controlată → copie de
# siguranță → imagini noi → migrări → verificare de sănătate → REVENIRE AUTOMATĂ la orice eșec. Nu face nicio cerere în rețea
# și nu construiește nimic. `.env` și volumul `storage` NU se modifică niciodată (apar doar în copie).
#
# Codurile de ieșire: 0 = actualizat (sau --dry-run / --check reușit); 1 = refuzat sau eșuat, versiunea veche rulează din nou,
# nicio dată pierdută; 2 = opțiune greșită; 3 = eșec ȘI la revenire: e nevoie de intervenție (copia de siguranță e pe disc).
set -euo pipefail
# shellcheck source=lib/package-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/package-common.sh"
# shellcheck source=lib/semver.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/semver.sh"
export LC_ALL=C
# întreruperile (Ctrl+C, închiderea sesiunii) trec prin aceeași revenire ca un eșec; procesele-copil pot opri scriptul în teste
export ECOM_UPDATE_PID=$$

usage() {
  cat <<'TEXT'
Folosire: scripts/update.sh --archive FIȘIER [opțiuni]

  --archive FIȘIER         arhiva de versiune (ecom-release-<versiune>.tar.gz), făcută cu scripts/release-pack.sh
  --dry-run                verifică totul (arhiva, versiunile, spațiul, stiva) și arată ce s-ar face; nu modifică nimic
  --check                  doar citește arhiva și înregistrează versiunea ca «disponibilă» în ecranul «Actualizări»;
                           nu modifică stiva (nu cere nicio conexiune la internet)
  --allow-major            permite un salt de versiune majoră (prima cifră); altfel e refuzat
  --backup-dir DIR         unde se scrie copia de siguranță (implicit ./backups)
  --key-dir DIR            unde se scrie fișierul cu APP_KEY, SEPARAT de copie (implicit ./backups/chei)
  --health-timeout SEC     cât se așteaptă ca versiunea nouă să devină sănătoasă (implicit 300)
  --project NUME           proiectul Compose (implicit «ecom»)
  --env-file CALE          fișierul .env (implicit docker/.env); NU se modifică
  --compose-file CALE      un fișier Compose în plus (probe locale); se poate repeta
  --help                   acest mesaj

Cum decurge: (1) verificări (arhivă, versiune, spațiu, stiva sănătoasă); (2) oprește aplicația și worker-ul, ca între copie și
verificare să nu mai intre comenzi; (3) copie de siguranță (baza și fișierele); (4) marchează imaginile curente ca
«rollback»; (5) încarcă imaginile din arhivă și rulează migrările; (6) verifică /api/health (versiunea nouă, «ok»); (7) la orice
eșec revine la imaginile vechi și, dacă migrările au început, restaurează copia; (8) scrie istoricul și arată jurnalul de
modificări. Un jurnal complet se scrie în <backup-dir>/update-<data>.log.
TEXT
}

ARCHIVE=""
DRY_RUN=0
CHECK=0
ALLOW_MAJOR=0
BACKUP_DIR="$ROOT/backups"
KEY_DIR=""
HEALTH_TIMEOUT=300

while [ $# -gt 0 ]; do
  if common_option "$@"; then
    shift "$SHIFT_BY"
    continue
  fi
  case "$1" in
    --archive)
      [ $# -ge 2 ] || fail "--archive cere o valoare"
      ARCHIVE="$2"
      shift 2
      ;;
    --backup-dir)
      [ $# -ge 2 ] || fail "--backup-dir cere o valoare"
      BACKUP_DIR="$2"
      shift 2
      ;;
    --key-dir)
      [ $# -ge 2 ] || fail "--key-dir cere o valoare"
      KEY_DIR="$2"
      shift 2
      ;;
    --health-timeout)
      [ $# -ge 2 ] || fail "--health-timeout cere o valoare"
      HEALTH_TIMEOUT="$2"
      shift 2
      ;;
    --dry-run) DRY_RUN=1; shift ;;
    --check) CHECK=1; shift ;;
    --allow-major) ALLOW_MAJOR=1; shift ;;
    --help | -h)
      usage
      exit 0
      ;;
    *) unknown_option "$1" ;;
  esac
done

[ -n "$ARCHIVE" ] || fail "Lipsește --archive. Vezi scripts/update.sh --help."
[[ "$HEALTH_TIMEOUT" =~ ^[0-9]{1,5}$ ]] || fail "--health-timeout cere un număr de secunde."
[ -n "$KEY_DIR" ] || KEY_DIR="$BACKUP_DIR/chei"
[ -f "$ARCHIVE" ] || fail "Arhiva nu există: $ARCHIVE"

STAMP="$(date -u +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUP_DIR"
LOG="$BACKUP_DIR/update-$STAMP.log"
: >"$LOG"
# tot ce afișăm se scrie și în jurnal (direct, fără proces intermediar: jurnalul rămâne întreg și la o întrerupere)
info() {
  printf '%s\n' "$*"
  printf '%s\n' "$*" >>"$LOG"
}
fail() {
  printf 'Eroare: %s\n' "$*" >&2
  printf 'Eroare: %s\n' "$*" >>"$LOG"
  exit 1
}

PREFIX="$(image_prefix)"
APP_IMAGE="$PREFIX-app"
WORKER_IMAGE="$PREFIX-worker"
WORK="$(mktemp -d)"

# ---------------------------------------------------------------------------------------------------------------------
# Starea și revenirea
# ---------------------------------------------------------------------------------------------------------------------
# Pașii, în ordine: verify → stopped (aplicația și worker-ul oprite) → backed_up → tagged (imaginile vechi marcate «rollback»)
# → loaded («current» arată spre imaginile noi) → migrating (migrările au început) → started → done.
PHASE="verify"
OLD_VERSION=""
NEW_VERSION=""
BACKUP_ARCHIVE=""
UPDATE_STARTED=""
FINISHED=0

# Comanda de înregistrare a istoricului, rulată în containerul `migrate` al versiunii care rulează acum.
record_history() {
  local result="$1" note="$2"
  [ -n "$OLD_VERSION" ] && [ -n "$NEW_VERSION" ] || return 0
  compose run --rm --no-deps migrate node /app/dist/cli/system-record.mjs update \
    --from "$OLD_VERSION" --to "$NEW_VERSION" --result "$result" --note "$note" >/dev/null 2>&1 \
    || info "Atenție: nu am putut scrie intrarea în istoricul din administrare (rezultat: $result)."
}

# după oprirea magazinului (reușită sau revenire), fereastra copiei zilnice pornește din nou: fără avertisment fals
record_after_update() {
  [ -n "$UPDATE_STARTED" ] || return 0
  record_backup --event after-update --started "$UPDATE_STARTED" || true
}

health_json() {
  compose exec -T app node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then((r) => r.text()).then((t) => process.stdout.write(t), () => process.exit(1))" 2>/dev/null || true
}

health_version() {
  local json
  json="$(health_json)"
  case "$json" in *'"status":"ok"'*) ;; *) return 1 ;; esac
  printf '%s' "$json" | sed -n 's/.*"version":"\([^"]*\)".*/\1/p'
}

# Așteaptă ca aplicația să raporteze versiunea dorită și «ok» (cel mult $2 secunde)
wait_for_version() {
  local want="$1" limit="$2" waited=0 got=""
  while true; do
    got="$(health_version || true)"
    if [ "$got" = "$want" ]; then return 0; fi
    [ "$waited" -lt "$limit" ] || return 1
    sleep "${ECOM_UPDATE_POLL:-3}"
    waited=$((waited + ${ECOM_UPDATE_POLL:-3}))
  done
}

restore_old_tags() {
  docker tag "$APP_IMAGE:rollback" "$APP_IMAGE:current" || return 1
  docker tag "$WORKER_IMAGE:rollback" "$WORKER_IMAGE:current" || return 1
}

# Revenirea: apelată la orice eșec sau întrerupere după ce am început să schimbăm ceva. Nu iese ea însăși din script.
recover() {
  local why="$1" restored=0
  trap '' INT TERM
  info ""
  info "⚠️  Actualizarea s-a oprit la pasul «$PHASE»: $why"
  case "$PHASE" in
    stopped | backed_up)
      info "Nicio modificare: imaginile și datele sunt cele vechi. Repornesc versiunea $OLD_VERSION..."
      compose up -d >/dev/null || return 1
      ;;
    tagged | loaded)
      info "Migrările nu au început: baza de date nu s-a schimbat. Revin la imaginile vechi și repornesc..."
      [ "$PHASE" = "tagged" ] || restore_old_tags || return 1
      compose up -d >/dev/null || return 1
      ;;
    migrating | migrated | started)
      info "Migrările au început: revin la imaginile vechi și RESTAUREZ copia de siguranță (baza și fișierele)..."
      restore_old_tags || return 1
      bash "$ROOT/scripts/restore.sh" --archive "$BACKUP_ARCHIVE" --keep-env --yes \
        --project "$PROJECT" --env-file "$ENV_FILE" "${EXTRA_COMPOSE[@]}" 2>&1 | tee -a "$LOG" || { info "Restaurarea a eșuat."; return 1; }
      restored=1
      ;;
    *) return 0 ;;
  esac
  if wait_for_version "$OLD_VERSION" "$HEALTH_TIMEOUT"; then
    info "Versiunea $OLD_VERSION rulează din nou și e sănătoasă."
    [ "$restored" -eq 1 ] && info "Baza de date și fișierele au fost refăcute din copia: $BACKUP_ARCHIVE"
    NEW_VERSION="${NEW_VERSION:-$OLD_VERSION}"
    record_history rolled_back "revenit la $OLD_VERSION la pasul $PHASE: $(printf '%s' "$why" | tr '\n' ' ' | cut -c1-120)"
    record_after_update
    return 0
  fi
  info "Versiunea $OLD_VERSION nu a devenit sănătoasă după revenire."
  return 1
}

on_exit() {
  local code=$?
  rm -rf "$WORK"
  if [ "$FINISHED" -eq 1 ]; then return 0; fi
  case "$PHASE" in
    verify | done) return 0 ;;
  esac
  if [ "$code" -eq 0 ]; then code=1; fi
  if recover "cod de ieșire $code"; then
    info ""
    info "Rezultat: ACTUALIZAREA NU S-A FĂCUT. Rulează versiunea $OLD_VERSION, ca înainte; nicio comandă și nicio dată nu s-au pierdut."
    info "Jurnal: $LOG"
    exit 1
  fi
  info ""
  info "🛑 REVENIREA AUTOMATĂ A EȘUAT. Magazinul poate fi oprit. NU șterge nimic."
  [ -n "$BACKUP_ARCHIVE" ] && info "Copia de siguranță de dinainte: $BACKUP_ARCHIVE"
  info "Pași: instrucțiunile magazinului, capitolul 15, «Revenirea automată a eșuat» (sau docs/package/ACTUALIZARE.md). Jurnal: $LOG"
  exit 3
}
trap on_exit EXIT
trap 'info "Întrerupt."; exit 130' INT
trap 'info "Oprit."; exit 143' TERM

# Fișierele Compose suplimentare, pentru scripturile copil (backup.sh, restore.sh)
EXTRA_COMPOSE=()
for ((i = 1; i < ${#COMPOSE_FILES[@]}; i++)); do EXTRA_COMPOSE+=(--compose-file "${COMPOSE_FILES[$i]}"); done

# ---------------------------------------------------------------------------------------------------------------------
# 1. Arhiva
# ---------------------------------------------------------------------------------------------------------------------
info "Verific arhiva $ARCHIVE..."
if [ -f "$ARCHIVE.sha256" ]; then
  EXPECTED="$(cut -d ' ' -f 1 <"$ARCHIVE.sha256")"
  [ "$(sha256_of "$ARCHIVE")" = "$EXPECTED" ] || fail "Suma de control a arhivei nu se potrivește: arhiva e alterată sau incompletă. Nu s-a modificat nimic."
else
  info "Atenție: nu există $ARCHIVE.sha256; sar peste verificarea sumei de control a arhivei."
fi
LISTING="$(host_tar -tf "$ARCHIVE" 2>/dev/null | sort | tr '\n' ' ')" || LISTING=""
case "$LISTING" in
  'CHANGELOG.md SHA256SUMS images.tar release.json ' | 'SHA256SUMS images.tar release.json ') ;;
  *) fail "Arhiva nu e o arhivă de versiune validă (aștept release.json, images.tar, SHA256SUMS și, opțional, CHANGELOG.md). Nu s-a modificat nimic." ;;
esac
host_tar -C "$WORK" -xf "$ARCHIVE" || fail "Arhiva nu se poate citi (coruptă?). Nu s-a modificat nimic."

json_field() { sed -n "s/^ *\"$1\": *\"\\([^\"]*\\)\",\\{0,1\\} *\$/\\1/p" "$WORK/release.json" | head -n 1; }
[ "$(sed -n 's/^ *"format": *\([0-9]*\),\{0,1\} *$/\1/p' "$WORK/release.json" | head -n 1)" = "1" ] || fail "release.json: format necunoscut (aștept 1)."
NEW_VERSION="$(json_field version)"
semver_valid "$NEW_VERSION" || fail "release.json: versiunea «${NEW_VERSION:0:40}» nu e o versiune semantică validă."
[ "$(json_field appImage)" = "ecom-app:$NEW_VERSION" ] || fail "release.json: imaginea aplicației nu corespunde versiunii."
[ "$(json_field workerImage)" = "ecom-worker:$NEW_VERSION" ] || fail "release.json: imaginea worker-ului nu corespunde versiunii."
IMAGES_SHA="$(json_field imagesSha256)"
[[ "$IMAGES_SHA" =~ ^[0-9a-f]{64}$ ]] || fail "release.json: suma imaginilor lipsește sau nu e validă."
[ "$(sha256_of "$WORK/images.tar")" = "$IMAGES_SHA" ] || fail "images.tar nu se potrivește cu release.json (arhivă coruptă sau incompletă). Nu s-a modificat nimic."
grep -q "^$IMAGES_SHA  images.tar\$" "$WORK/SHA256SUMS" || fail "SHA256SUMS nu confirmă images.tar. Nu s-a modificat nimic."
info "Arhivă validă: versiunea $NEW_VERSION."

# ---------------------------------------------------------------------------------------------------------------------
# 2. --check: doar înregistrează versiunea disponibilă
# ---------------------------------------------------------------------------------------------------------------------
require_docker
[ -f "$ENV_FILE" ] || fail "Nu găsesc $ENV_FILE. Dă calea cu --env-file."
# ieșirea se captează întâi și se caută cu «<<<», nu printr-o conductă: `producător | grep -q` sub pipefail e o cursă (SIGPIPE)
app_state="$(compose ps --format '{{.Service}}={{.State}}' 2>/dev/null || true)"
grep -qx 'postgres=running' <<<"$app_state" || fail "Baza de date nu rulează. Pornește stiva (docker compose up -d) înainte de a verifica sau actualiza."
if [ "$CHECK" -eq 1 ]; then
  NOTES="$(sed -n 's/^ *"notes": *"\([^"]*\)",\{0,1\} *$/\1/p' "$WORK/release.json" | head -n 1)"
  compose run --rm --no-deps migrate node /app/dist/cli/system-record.mjs available \
    --version "$NEW_VERSION" --notes "$NOTES" || fail "Nu am putut înregistra versiunea disponibilă."
  FINISHED=1
  info "Versiunea $NEW_VERSION e înregistrată ca disponibilă (se vede în «Sistem» → «Actualizări»). Nimic altceva nu s-a schimbat."
  exit 0
fi

# ---------------------------------------------------------------------------------------------------------------------
# 3. Verificări înainte de orice modificare
# ---------------------------------------------------------------------------------------------------------------------
grep -qx 'app=running' <<<"$app_state" || fail "Aplicația nu rulează: nu pot citi versiunea curentă. Pornește stiva înainte de actualizare. Nu s-a modificat nimic."
OLD_VERSION="$(health_version || true)"
[ -n "$OLD_VERSION" ] || fail "Aplicația curentă nu raportează «ok» la /api/health: nu actualizez o instalare bolnavă. Repar-o întâi. Nu s-a modificat nimic."
semver_valid "$OLD_VERSION" || fail "Versiunea curentă raportată de aplicație nu e validă: «${OLD_VERSION:0:40}». Nu s-a modificat nimic."
info "Versiunea instalată: $OLD_VERSION. Versiunea din arhivă: $NEW_VERSION."

ORDER="$(semver_cmp "$OLD_VERSION" "$NEW_VERSION")"
if [ "$ORDER" = "0" ]; then
  fail "Versiunea $NEW_VERSION e deja instalată. Nu s-a modificat nimic."
elif [ "$ORDER" = "1" ]; then
  fail "Arhiva are o versiune MAI VECHE ($NEW_VERSION) decât cea instalată ($OLD_VERSION): retrogradarea nu e permisă (migrările bazei nu se pot da înapoi). Nu s-a modificat nimic."
fi
if [ "$(semver_major "$OLD_VERSION")" != "$(semver_major "$NEW_VERSION")" ] && [ "$ALLOW_MAJOR" -ne 1 ]; then
  fail "Salt de versiune majoră ($OLD_VERSION → $NEW_VERSION): poate cere pași în plus. Citește jurnalul de modificări din arhivă și rulează din nou cu --allow-major. Nu s-a modificat nimic."
fi

ARCHIVE_KB=$(($(wc -c <"$ARCHIVE") / 1024 + 1))
NEEDED_KB=$((ARCHIVE_KB * 3 + 1048576))
FREE_KB="$(df -Pk "$ROOT" | awk 'NR==2 {print $4}')"
[[ "$FREE_KB" =~ ^[0-9]+$ ]] || fail "Nu pot afla spațiul liber pe disc. Nu s-a modificat nimic."
if [ "$FREE_KB" -lt "$NEEDED_KB" ]; then
  fail "Spațiu pe disc insuficient: $((FREE_KB / 1024)) MB liberi, am nevoie de cel puțin $((NEEDED_KB / 1024)) MB (arhiva încărcată, imaginile și copia de siguranță). Eliberează spațiu. Nu s-a modificat nimic."
fi
for image in "$APP_IMAGE:current" "$WORKER_IMAGE:current"; do
  docker image inspect "$image" >/dev/null 2>&1 || fail "Imaginea $image nu există local: instalarea nu a fost făcută cu acest script. Nu s-a modificat nimic."
done

if [ "$DRY_RUN" -eq 1 ]; then
  FINISHED=1
  info ""
  info "--dry-run: totul e în regulă. Aș face, în ordine:"
  info "  1. opresc aplicația și worker-ul (magazinul nu răspunde pe durata actualizării)"
  info "  2. copie de siguranță în $BACKUP_DIR (baza și fișierele) + cheia APP_KEY în $KEY_DIR"
  info "  3. marchez imaginile $OLD_VERSION ca «rollback» și încarc imaginile $NEW_VERSION din arhivă"
  info "  4. rulez migrările, pornesc stiva și verific /api/health (timp limită ${HEALTH_TIMEOUT}s)"
  info "  5. la orice eșec: revin la $OLD_VERSION și, dacă migrările au început, restaurez copia"
  info "Nu am modificat nimic."
  exit 0
fi

# ---------------------------------------------------------------------------------------------------------------------
# 4. Actualizarea propriu-zisă
# ---------------------------------------------------------------------------------------------------------------------
info ""
info "Opresc aplicația și worker-ul (de acum magazinul nu răspunde până la sfârșit)..."
PHASE="stopped"
UPDATE_STARTED="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
compose stop app worker >/dev/null

info "Copie de siguranță (baza și fișierele)..."
BACKUP_OUT="$WORK/backup.out"
bash "$ROOT/scripts/backup.sh" --out "$BACKUP_DIR" --key-out "$KEY_DIR" --project "$PROJECT" --env-file "$ENV_FILE" "${EXTRA_COMPOSE[@]}" 2>&1 | tee -a "$LOG" "$BACKUP_OUT"
BACKUP_ARCHIVE="$(sed -n 's/^ARHIVA=//p' "$BACKUP_OUT" | tail -n 1)"
[ -n "$BACKUP_ARCHIVE" ] && [ -f "$BACKUP_ARCHIVE" ] || fail "Copia de siguranță nu s-a încheiat."
PHASE="backed_up"

info "Marchez imaginile $OLD_VERSION ca «rollback»..."
docker tag "$APP_IMAGE:current" "$APP_IMAGE:rollback"
docker tag "$WORKER_IMAGE:current" "$WORKER_IMAGE:rollback"
PHASE="tagged"

info "Încarc imaginile $NEW_VERSION din arhivă (poate dura)..."
docker load <"$WORK/images.tar" >/dev/null
for image in "ecom-app:$NEW_VERSION" "ecom-worker:$NEW_VERSION"; do
  docker image inspect "$image" >/dev/null 2>&1 || fail "După încărcare lipsește imaginea $image."
done
docker tag "ecom-app:$NEW_VERSION" "$APP_IMAGE:current"
docker tag "ecom-worker:$NEW_VERSION" "$WORKER_IMAGE:current"
PHASE="loaded"

info "Rulez migrările bazei de date..."
PHASE="migrating"
compose run --rm --no-deps migrate
PHASE="migrated"

info "Pornesc aplicația și worker-ul pe versiunea $NEW_VERSION..."
compose up -d --no-deps --force-recreate app worker >/dev/null
PHASE="started"

info "Aștept verificarea de sănătate (cel mult ${HEALTH_TIMEOUT}s)..."
wait_for_version "$NEW_VERSION" "$HEALTH_TIMEOUT" || fail "Aplicația nu raportează versiunea $NEW_VERSION cu starea «ok» în ${HEALTH_TIMEOUT}s."
compose up -d >/dev/null

PHASE="done"
FINISHED=1
record_history success "actualizare reușită; copia: $(basename "$BACKUP_ARCHIVE")"
record_after_update
info ""
info "✅ Actualizare reușită: $OLD_VERSION → $NEW_VERSION."
info "Copia de siguranță de dinainte: $BACKUP_ARCHIVE (păstreaz-o cel puțin până verifici magazinul)."
info "Imaginile vechi sunt marcate «rollback» (nu se șterg)."
if [ -f "$WORK/CHANGELOG.md" ]; then
  info ""
  info "Jurnalul de modificări din arhivă:"
  sed -n "/^## \\[\\{0,1\\}$NEW_VERSION\\]\\{0,1\\}/,/^## /p" "$WORK/CHANGELOG.md" | sed '$ { /^## /d }' || true
fi
info "Jurnal: $LOG"
