#!/usr/bin/env bash
# Restaurarea unei copii făcute cu backup.sh pe o instalare NOUĂ (făcută cu install.sh --skip-owner): înlocuiește baza de
# date și fișierele cu cele din arhivă și pune APP_KEY-ul din fișierul păstrat separat. ÎNLOCUIEȘTE ce există în instalarea țintă.
set -euo pipefail
# shellcheck source=lib/package-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/package-common.sh"

usage() {
  cat <<'TEXT'
Folosire: scripts/restore.sh --archive FIȘIER --app-key-file FIȘIER [--yes] [opțiuni]

  --archive FIȘIER         arhiva făcută de backup.sh (ecom-backup-….tar.gz)
  --app-key-file FIȘIER    fișierul cu APP_KEY păstrat separat (app-key-….txt)
  --keep-env               nu atinge .env (nici APP_KEY): folosit de update.sh la revenire; --app-key-file devine opțional
  --yes                    confirmă înlocuirea bazei și a fișierelor din instalarea țintă (altfel ți se cere să scrii «da»)
  --project NUME           proiectul Compose al instalării țintă (implicit «ecom»)
  --env-file CALE          fișierul .env al instalării țintă (implicit docker/.env)
  --compose-file CALE      un fișier Compose în plus (probe locale); se poate repeta
  --help                   acest mesaj

Instalarea țintă trebuie să existe deja (scripts/install.sh --skip-owner). Sesiunile existente se pierd (utilizatorii se
autentifică din nou); contul Owner din copie funcționează cu parola lui.
TEXT
}

ARCHIVE=""
KEY_FILE=""
YES=0
KEEP_ENV=0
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
    --app-key-file)
      [ $# -ge 2 ] || fail "--app-key-file cere o valoare"
      KEY_FILE="$2"
      shift 2
      ;;
    --keep-env) KEEP_ENV=1; shift ;;
    --yes) YES=1; shift ;;
    --help | -h)
      usage
      exit 0
      ;;
    *) unknown_option "$1" ;;
  esac
done

[ -n "$ARCHIVE" ] || fail "Lipsește --archive. Vezi scripts/restore.sh --help."
[ "$KEEP_ENV" -eq 1 ] || [ -n "$KEY_FILE" ] || fail "Lipsește --app-key-file (fără APP_KEY credențialele criptate nu se pot citi)."
[ -f "$ARCHIVE" ] || fail "Arhiva nu există: $ARCHIVE"
[ "$KEEP_ENV" -eq 1 ] || [ -f "$KEY_FILE" ] || fail "Fișierul cu APP_KEY nu există: $KEY_FILE"
[ -f "$ENV_FILE" ] || fail "Nu găsesc $ENV_FILE. Instalează întâi instanța țintă: scripts/install.sh --skip-owner."

if [ -f "$ARCHIVE.sha256" ]; then
  EXPECTED="$(cut -d ' ' -f 1 <"$ARCHIVE.sha256")"
  [ "$(sha256_of "$ARCHIVE")" = "$EXPECTED" ] || fail "Suma de control a arhivei nu se potrivește: arhiva e alterată sau incompletă."
else
  info "Atenție: nu există $ARCHIVE.sha256; sar peste verificarea sumei de control."
fi
host_tar -tzf "$ARCHIVE" | sort | tr '\n' ' ' | grep -qx 'MANIFEST.txt db.dump storage.tar ' || fail "Arhiva nu conține exact db.dump, storage.tar și MANIFEST.txt."

APP_KEY=""
if [ "$KEEP_ENV" -ne 1 ]; then
  [ "$(head -n 1 "$KEY_FILE" | tr -d '\r\n' | base64 -d 2>/dev/null | wc -c | tr -d ' ')" = "32" ] || fail "Fișierul cu cheie nu conține o cheie APP_KEY validă (32 de octeți, base64)."
  APP_KEY="$(head -n 1 "$KEY_FILE" | tr -d '\r\n')"
fi

if [ "$YES" -ne 1 ]; then
  [ -t 0 ] || fail "Restaurarea înlocuiește baza de date și fișierele instanței «$PROJECT». Rulează cu --yes pentru a confirma."
  info "Restaurarea ÎNLOCUIEȘTE baza de date și fișierele instanței «$PROJECT»."
  printf 'Scrie «da» ca să continui: '
  read -r answer
  [ "$answer" = "da" ] || fail "Anulat."
fi

require_docker
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
host_tar -C "$WORK" -xzf "$ARCHIVE"
for part in db.dump storage.tar; do
  grep -q "^$part.sha256=$(sha256_of "$WORK/$part")$" "$WORK/MANIFEST.txt" || fail "$part din arhivă nu se potrivește cu MANIFEST."
done

if [ "$KEEP_ENV" -eq 1 ]; then
  info "Nu ating $ENV_FILE (--keep-env)."
else
  info "Pun APP_KEY-ul din copie în $ENV_FILE (păstrez vechiul fișier ca $ENV_FILE.inainte-de-restaurare)..."
  umask 077
  cp "$ENV_FILE" "$ENV_FILE.inainte-de-restaurare"
  NEW_ENV="$WORK/env.nou"
  : >"$NEW_ENV"
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      APP_KEY=*)
        printf 'APP_KEY=%s\n' "$APP_KEY" >>"$NEW_ENV"
        ;;
      *)
        printf '%s\n' "$line" >>"$NEW_ENV"
        ;;
    esac
  done <"$ENV_FILE"
  cp "$NEW_ENV" "$ENV_FILE"
  chmod 600 "$ENV_FILE" 2>/dev/null || true
fi

info "Opresc aplicația și worker-ul..."
compose stop app worker >/dev/null
compose stop caddy >/dev/null 2>&1 || true
compose up -d postgres redis >/dev/null
wait_healthy postgres redis || fail "Postgres sau Redis nu au devenit «healthy»."

info "Refac baza de date din copie (se creează o bază nouă, nu se modifică constrângerile existente)..."
compose exec -T postgres psql -U ecom -d postgres -v ON_ERROR_STOP=1 -q -c 'DROP DATABASE IF EXISTS ecom WITH (FORCE)'
compose exec -T postgres psql -U ecom -d postgres -v ON_ERROR_STOP=1 -q -c 'CREATE DATABASE ecom OWNER ecom'
compose exec -T postgres pg_restore -U ecom -d ecom --no-owner --no-privileges --exit-on-error <"$WORK/db.dump"

info "Refac fișierele (volumul /app/storage)..."
compose run --rm --no-deps -T app sh -c 'find /app/storage -mindepth 1 -delete && tar -C /app/storage -xf -' <"$WORK/storage.tar"

info "Pornesc stiva (migrările și seed-ul rulează o dată; Redis începe curat)..."
compose up -d
wait_healthy app worker postgres redis || fail "Serviciile nu au devenit «healthy» după restaurare. Vezi jurnalele."

# datele din copie sunt ale momentului ei: spunem aplicației dacă ACEST server are copia programată, altfel ar rămâne programarea
# din copie și ar apărea un avertisment fals. La revenirea din update.sh (--keep-env) anunță update.sh.
if [ "$KEEP_ENV" -ne 1 ]; then
  CRONTAB_NOW="$(crontab -l 2>/dev/null || true)"
  LINE="$(grep -E -- "^[0-9]{1,2} [0-9]{1,2} .* --scheduled .*# ecom-backup-zilnic $PROJECT\$" <<<"$CRONTAB_NOW" | head -n 1 || true)"
  WARNING="Atenție: nu am putut anunța magazinul despre copia zilnică; rulează ./scripts/schedule-backups.sh."
  if [[ "$LINE" =~ ^([0-9]{1,2})\ ([0-9]{1,2})\  ]]; then
    AT="$(printf '%02d:%02d' "$((10#${BASH_REMATCH[2]}))" "$((10#${BASH_REMATCH[1]}))")"
    record_backup --event restored --scheduled yes --time "$AT" || info "$WARNING"
  else
    record_backup --event restored --scheduled no || info "$WARNING"
    info "Pe acest server copia zilnică nu e programată: rulează ./scripts/schedule-backups.sh."
  fi
  # la fel pentru Google Drive: autorizarea e a serverului, nu a copiei
  DRIVE=no
  if drive_active; then DRIVE=yes; fi
  record_drive --event restored --configured "$DRIVE" || info "Atenție: nu am putut anunța magazinul despre copiile din Google Drive."
fi

info ""
info "Restaurare încheiată. Autentifică-te cu conturile din copie. Verifică produsele, imaginile și comenzile."
