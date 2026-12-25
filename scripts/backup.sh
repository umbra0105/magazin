#!/usr/bin/env bash
# Copie de siguranță: baza de date ȘI volumul de fișiere (imagini, documente), într-o singură arhivă verificată.
# APP_KEY se păstrează SEPARAT de arhivă, într-un fișier propriu: fără ea, credențialele criptate din bază devin ilizibile.
set -euo pipefail
# shellcheck source=lib/package-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/package-common.sh"

usage() {
  cat <<'TEXT'
Folosire: scripts/backup.sh [opțiuni]

  --out DIR                unde se scrie arhiva (implicit ./backups)
  --key-out DIR            unde se scrie fișierul cu APP_KEY, SEPARAT de arhivă (implicit ./backups/chei)
  --project NUME           proiectul Compose (implicit «ecom»)
  --env-file CALE          fișierul .env (implicit docker/.env)
  --compose-file CALE      un fișier Compose în plus (probe locale); se poate repeta
  --help                   acest mesaj

Baza de date trebuie să ruleze. Aplicația poate fi pornită sau oprită (la o actualizare, update.sh o oprește înainte de copie).
Redis (sesiuni, cozi) nu intră în copie: se reface singur.
TEXT
}

OUT="$ROOT/backups"
KEY_OUT=""
while [ $# -gt 0 ]; do
  if common_option "$@"; then
    shift "$SHIFT_BY"
    continue
  fi
  case "$1" in
    --out)
      [ $# -ge 2 ] || fail "--out cere o valoare"
      OUT="$2"
      shift 2
      ;;
    --key-out)
      [ $# -ge 2 ] || fail "--key-out cere o valoare"
      KEY_OUT="$2"
      shift 2
      ;;
    --help | -h)
      usage
      exit 0
      ;;
    *) unknown_option "$1" ;;
  esac
done
[ -n "$KEY_OUT" ] || KEY_OUT="$OUT/chei"

require_docker
[ -f "$ENV_FILE" ] || fail "Nu găsesc $ENV_FILE. Dă calea cu --env-file."
APP_KEY="$(env_value APP_KEY)"
if [ -z "$APP_KEY" ]; then
  fail "APP_KEY lipsește din $ENV_FILE."
fi
# Ieșirea se captează întâi: `compose ps | grep -q` sub pipefail e o cursă (grep iese la prima potrivire, compose primește SIGPIPE și conducta pare căzută)
SERVICES="$(compose ps --format '{{.Service}}={{.State}}' || true)"
grep -qx 'postgres=running' <<<"$SERVICES" || fail "Baza de date nu rulează. Pornește stiva înainte de copie."

umask 077
STAMP="$(date -u +%Y%m%d-%H%M%S)"
ARCHIVE="$OUT/ecom-backup-$STAMP.tar.gz"
KEY_FILE="$KEY_OUT/app-key-$STAMP.txt"
mkdir -p "$OUT" "$KEY_OUT" || fail "Nu pot crea folderul copiilor: $OUT (verifică adresa și drepturile)."
[ ! -e "$ARCHIVE" ] && [ ! -e "$ARCHIVE.sha256" ] && [ ! -e "$KEY_FILE" ] \
  || fail "Există deja o copie cu marca $STAMP (două copii pornite în aceeași secundă?). Încearcă din nou."

# Arhiva, suma și cheia se scriu întâi sub nume temporare (cu punct în față: rotația nu le numără drept copii) și primesc
# numele final doar după verificare. La orice eșec sau întrerupere se șterg numai fișierele scrise de rularea aceasta.
PART_ARCHIVE="$OUT/.partial-ecom-backup-$STAMP.tar.gz"
PART_KEY="$KEY_OUT/.partial-app-key-$STAMP.txt"
MOVED=()
DONE=0
WORK="$(mktemp -d)"
cleanup() {
  rm -rf "$WORK"
  [ "$DONE" -eq 1 ] || rm -f -- "$PART_ARCHIVE" "$PART_ARCHIVE.sha256" "$PART_KEY" ${MOVED[@]+"${MOVED[@]}"}
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

info "Copiez baza de date..."
compose exec -T postgres pg_dump -U ecom -d ecom -Fc >"$WORK/db.dump"
[ -s "$WORK/db.dump" ] || fail "Copia bazei de date e goală."
compose exec -T postgres pg_restore --list <"$WORK/db.dump" >/dev/null || fail "Copia bazei de date nu se poate citi (pg_restore --list a eșuat)."

info "Copiez fișierele (volumul /app/storage)..."
# volumul se citește prin aplicație; dacă aplicația e oprită (actualizare), prin un container de unică folosință, fără dependențe
SERVICES="$(compose ps --format '{{.Service}}={{.State}}' || true)"
if grep -qx 'app=running' <<<"$SERVICES"; then
  compose exec -T app tar -C /app/storage -cf - . >"$WORK/storage.tar"
else
  compose run --rm --no-deps -T app tar -C /app/storage -cf - . >"$WORK/storage.tar"
fi
host_tar -tf "$WORK/storage.tar" >/dev/null || fail "Copia fișierelor nu se poate citi."

# sumele se calculează în atribuiri separate: eșecul unei substituții dintr-un argument de `printf` ar trece neobservat
DB_SUM="$(sha256_of "$WORK/db.dump")"
STORAGE_SUM="$(sha256_of "$WORK/storage.tar")"
{
  printf 'copie=ecom\n'
  printf 'creata_utc=%s\n' "$STAMP"
  printf 'proiect=%s\n' "$PROJECT"
  printf 'db.dump.sha256=%s\n' "$DB_SUM"
  printf 'storage.tar.sha256=%s\n' "$STORAGE_SUM"
} >"$WORK/MANIFEST.txt"

host_tar -C "$WORK" -czf "$PART_ARCHIVE" db.dump storage.tar MANIFEST.txt
LISTING="$(host_tar -tzf "$PART_ARCHIVE" | sort | tr '\n' ' ')"
[ "$LISTING" = 'MANIFEST.txt db.dump storage.tar ' ] || fail "Arhiva nu conține exact cele trei fișiere așteptate; nu am păstrat-o."
ARCHIVE_SUM="$(sha256_of "$PART_ARCHIVE")"
printf '%s  %s\n' "$ARCHIVE_SUM" "$(basename "$ARCHIVE")" >"$PART_ARCHIVE.sha256"
printf '%s\n' "$APP_KEY" >"$PART_KEY"
chmod 600 "$PART_KEY" 2>/dev/null || true

# arhiva ultima: dacă există arhiva, există și suma, și cheia ei
mv -- "$PART_KEY" "$KEY_FILE"
MOVED+=("$KEY_FILE")
mv -- "$PART_ARCHIVE.sha256" "$ARCHIVE.sha256"
MOVED+=("$ARCHIVE.sha256")
mv -- "$PART_ARCHIVE" "$ARCHIVE"
DONE=1

info ""
info "ARHIVA=$ARCHIVE"
info "Copie gata și verificată: $ARCHIVE"
info "Suma de control:          $ARCHIVE.sha256"
info ""
info "⚠️  APP_KEY e în fișierul SEPARAT: $KEY_FILE"
info "    Fără această cheie, credențialele criptate din bază (plăți, curieri, facturare, SMTP) devin ilizibile, chiar dacă"
info "    arhiva e întreagă. Mută fișierul într-un loc DIFERIT de cel al arhivei (manager de parole, alt server) și nu le ține"
info "    împreună. O copie făcută doar pe același server nu te ajută dacă serverul se pierde: copiază arhiva în afara lui."
