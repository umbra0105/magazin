#!/usr/bin/env bash
# Copie de siguranță: baza de date, volumul de fișiere (imagini, documente) ȘI folderul extensiilor, într-o singură arhivă verificată.
# APP_KEY se păstrează SEPARAT de arhivă, într-un fișier propriu: fără ea, credențialele criptate din bază devin ilizibile.
set -euo pipefail
# shellcheck source=lib/package-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/package-common.sh"

usage() {
  cat <<'TEXT'
Folosire: scripts/backup.sh [opțiuni]

  --out DIR                unde se scrie arhiva (implicit ./backups)
  --key-out DIR            unde se scrie fișierul cu APP_KEY, SEPARAT de arhivă (implicit ./backups/chei)
  --extensions-dir DIR     folderul extensiilor clientului (implicit ./extensions)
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
EXT_DIR=""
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
    --extensions-dir)
      [ $# -ge 2 ] || fail "--extensions-dir cere o valoare"
      EXT_DIR="$2"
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
[ -n "$EXT_DIR" ] || EXT_DIR="$(extensions_dir)"

require_docker
[ -f "$ENV_FILE" ] || fail "Nu găsesc $ENV_FILE. Dă calea cu --env-file."
APP_KEY="$(env_value APP_KEY)"
if [ -z "$APP_KEY" ]; then
  fail "APP_KEY lipsește din $ENV_FILE."
fi
compose ps --format '{{.Service}}={{.State}}' | grep -qx 'postgres=running' || fail "Baza de date nu rulează. Pornește stiva înainte de copie."

umask 077
STAMP="$(date -u +%Y%m%d-%H%M%S)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$OUT" "$KEY_OUT"

info "Copiez baza de date..."
compose exec -T postgres pg_dump -U ecom -d ecom -Fc >"$WORK/db.dump"
[ -s "$WORK/db.dump" ] || fail "Copia bazei de date e goală."
compose exec -T postgres pg_restore --list <"$WORK/db.dump" >/dev/null || fail "Copia bazei de date nu se poate citi (pg_restore --list a eșuat)."

info "Copiez fișierele (volumul /app/storage)..."
# volumul se citește prin aplicație; dacă aplicația e oprită (actualizare), prin un container de unică folosință, fără dependențe
if compose ps --format '{{.Service}}={{.State}}' | grep -qx 'app=running'; then
  compose exec -T app tar -C /app/storage -cf - . >"$WORK/storage.tar"
else
  compose run --rm --no-deps -T app tar -C /app/storage -cf - . >"$WORK/storage.tar"
fi
host_tar -tf "$WORK/storage.tar" >/dev/null || fail "Copia fișierelor nu se poate citi."

info "Copiez folderul extensiilor ($EXT_DIR)..."
if [ -d "$EXT_DIR" ]; then
  host_tar -C "$EXT_DIR" -cf "$WORK/extensions.tar" .
else
  host_tar -cf "$WORK/extensions.tar" --files-from /dev/null
fi
host_tar -tf "$WORK/extensions.tar" >/dev/null || fail "Copia extensiilor nu se poate citi."

{
  printf 'copie=ecom\n'
  printf 'creata_utc=%s\n' "$STAMP"
  printf 'proiect=%s\n' "$PROJECT"
  printf 'db.dump.sha256=%s\n' "$(sha256_of "$WORK/db.dump")"
  printf 'extensions.tar.sha256=%s\n' "$(sha256_of "$WORK/extensions.tar")"
  printf 'storage.tar.sha256=%s\n' "$(sha256_of "$WORK/storage.tar")"
} >"$WORK/MANIFEST.txt"

ARCHIVE="$OUT/ecom-backup-$STAMP.tar.gz"
host_tar -C "$WORK" -czf "$ARCHIVE" db.dump extensions.tar storage.tar MANIFEST.txt
host_tar -tzf "$ARCHIVE" | sort | tr '\n' ' ' | grep -qx 'MANIFEST.txt db.dump extensions.tar storage.tar ' || fail "Arhiva $ARCHIVE nu conține exact cele patru fișiere așteptate."
printf '%s  %s\n' "$(sha256_of "$ARCHIVE")" "$(basename "$ARCHIVE")" >"$ARCHIVE.sha256"

KEY_FILE="$KEY_OUT/app-key-$STAMP.txt"
printf '%s\n' "$APP_KEY" >"$KEY_FILE"
chmod 600 "$KEY_FILE" 2>/dev/null || true

info ""
info "ARHIVA=$ARCHIVE"
info "Copie gata și verificată: $ARCHIVE"
info "Suma de control:          $ARCHIVE.sha256"
info ""
info "⚠️  APP_KEY e în fișierul SEPARAT: $KEY_FILE"
info "    Fără această cheie, credențialele criptate din bază (plăți, curieri, facturare, SMTP) devin ilizibile, chiar dacă"
info "    arhiva e întreagă. Mută fișierul într-un loc DIFERIT de cel al arhivei (manager de parole, alt server) și nu le ține"
info "    împreună. O copie făcută doar pe același server nu te ajută dacă serverul se pierde: copiază arhiva în afara lui."
