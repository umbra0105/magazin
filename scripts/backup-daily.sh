#!/usr/bin/env bash
# Copia zilnică: face o copie cu backup.sh și păstrează doar ultimele N din folderul ei (implicit 3). Copiile vechi se șterg
# NUMAI după ce copia nouă a reușit și numai cele din acest folder (copiile făcute de update.sh sau de mână nu se ating).
set -euo pipefail
# shellcheck source=lib/package-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/package-common.sh"

usage() {
  cat <<'TEXT'
Folosire: scripts/backup-daily.sh [opțiuni]

  --out DIR                folderul copiilor (implicit ./backups/zilnice; cheile în DIR/chei)
  --keep N                 câte copii se păstrează (implicit 3)
  --scheduled              copia programată (o pune schedule-backups.sh): rezultatul se anunță în administrare, iar
                           copia pleacă și în Google Drive, dacă e pornit (scripts/drive.sh)
  --project NUME           proiectul Compose (implicit «ecom»)
  --env-file CALE          fișierul .env (implicit docker/.env)
  --compose-file CALE      un fișier Compose în plus (probe locale); se poate repeta
  --help                   acest mesaj
TEXT
}

OUT="$ROOT/backups/zilnice"
KEEP=3
SCHEDULED=0
PASS=()
while [ $# -gt 0 ]; do
  if common_option "$@"; then
    PASS+=("${@:1:$SHIFT_BY}")
    shift "$SHIFT_BY"
    continue
  fi
  case "$1" in
    --out)
      [ $# -ge 2 ] || fail "--out cere o valoare"
      OUT="$2"
      shift 2
      ;;
    --keep)
      [ $# -ge 2 ] || fail "--keep cere o valoare"
      KEEP="$2"
      shift 2
      ;;
    --scheduled) SCHEDULED=1; shift ;;
    --help | -h)
      usage
      exit 0
      ;;
    *) unknown_option "$1" ;;
  esac
done
[[ "$KEEP" =~ ^[1-9][0-9]{0,2}$ ]] || fail "--keep cere un număr între 1 și 999."

info "== Copia zilnică, $(date -u +%Y-%m-%dT%H:%M:%SZ)"
# resturile unei copii oprite brusc (server repornit, proces omorât) nu sunt copii și ocupă loc; cele de azi pot fi în lucru
if [ -d "$OUT" ]; then find "$OUT" -maxdepth 2 -type f -name '.partial-*' -mmin +1440 -delete; fi
# doar copia programată se anunță: nu cea cerută de pe PC sau de mână
announce() {
  [ "$SCHEDULED" -eq 1 ] || return 0
  record_backup --event "$1" || info "Atenție: nu am putut anunța magazinul despre copie (rulează stiva?). Avertismentul din administrare poate fi inexact."
}

status=0
bash "$ROOT/scripts/backup.sh" --out "$OUT" --key-out "$OUT/chei" "${PASS[@]}" || status=$?
if [ "$status" -ne 0 ]; then
  announce failed
  exit "$status"
fi
announce success

# numele conțin data și ora (UTC), deci ordinea alfabetică este ordinea în timp
shopt -s nullglob
ARCHIVES=("$OUT"/ecom-backup-*.tar.gz)
shopt -u nullglob
EXTRA=$((${#ARCHIVES[@]} - KEEP))
if [ "$EXTRA" -gt 0 ]; then
  for archive in "${ARCHIVES[@]:0:$EXTRA}"; do
    stamp="$(basename "$archive" .tar.gz)"
    stamp="${stamp#ecom-backup-}"
    rm -f -- "$archive" "$archive.sha256" "$OUT/chei/app-key-$stamp.txt"
    info "Am șters copia veche $(basename "$archive") (păstrez ultimele $KEEP)."
  done
fi

# copia programată pleacă și în Google Drive, dacă e pornit (drive.sh conecteaza); un eșec acolo nu strică copia de pe server
if [ "$SCHEDULED" -eq 1 ] && drive_active && [ "${#ARCHIVES[@]}" -gt 0 ]; then
  info "Trimit copia în Google Drive..."
  bash "$ROOT/scripts/drive.sh" trimite --arhiva "${ARCHIVES[$((${#ARCHIVES[@]} - 1))]}" ${PASS[@]+"${PASS[@]}"} \
    || info "Atenție: trimiterea în Google Drive a eșuat; copia de pe server e bună. Vezi mesajul de mai sus."
fi
