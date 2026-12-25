#!/usr/bin/env bash
# Programează (în crontab-ul utilizatorului curent) copia zilnică din backup-daily.sh. Se poate rula de oricâte ori: linia
# proiectului se înlocuiește, nu se dublează. Alte linii din crontab nu se ating.
set -euo pipefail
# shellcheck source=lib/package-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/package-common.sh"

usage() {
  cat <<'TEXT'
Folosire: scripts/schedule-backups.sh [opțiuni]

  --time HH:MM             ora copiei, după ceasul serverului (implicit 03:17)
  --remove                 scoate programarea
  --project NUME           proiectul Compose (implicit «ecom»)
  --env-file CALE          fișierul .env (implicit docker/.env)
  --compose-file CALE      un fișier Compose în plus (probe locale); se poate repeta
  --help                   acest mesaj

Copiile apar în backups/zilnice (ultimele 7); jurnalul: backups/zilnice/jurnal.log.
TEXT
}

TIME="03:17"
REMOVE=0
while [ $# -gt 0 ]; do
  if common_option "$@"; then
    shift "$SHIFT_BY"
    continue
  fi
  case "$1" in
    --time)
      [ $# -ge 2 ] || fail "--time cere o valoare"
      TIME="$2"
      shift 2
      ;;
    --remove) REMOVE=1; shift ;;
    --help | -h)
      usage
      exit 0
      ;;
    *) unknown_option "$1" ;;
  esac
done
[[ "$TIME" =~ ^([01][0-9]|2[0-3]):([0-5][0-9])$ ]] || fail "--time cere o oră de forma HH:MM (de exemplu 03:17)."
HOUR="${BASH_REMATCH[1]}"
MINUTE="${BASH_REMATCH[2]}"
command -v crontab >/dev/null 2>&1 || fail "Lipsește «crontab» (pachetul cron). Rulează întâi scripts/prepare-server.sh."

# în crontab, «%» și ghilimelele simple ar strica linia
for value in "$ROOT" "$PROJECT" "$ENV_FILE" "${COMPOSE_FILES[@]}"; do
  [[ "$value" != *"'"* && "$value" != *%* ]] || fail "Calea sau numele «$value» conține caractere nepermise (ghilimele simple sau %)."
done

MARK="# ecom-backup-zilnic $PROJECT"
CURRENT="$(crontab -l 2>/dev/null || true)"
REST="$(grep -vF -- "$MARK" <<<"$CURRENT" || true)"

if [ "$REMOVE" -eq 1 ]; then
  printf '%s\n' "$REST" | sed '/^$/d' | crontab -
  info "Am scos copia zilnică pentru proiectul «$PROJECT»."
  record_backup --event unscheduled || info "Atenție: nu am putut anunța magazinul: pornește stiva și rulează din nou comanda, ca administrarea să știe că e oprită."
  exit 0
fi

COMMAND="bash '$ROOT/scripts/backup-daily.sh' --scheduled --project '$PROJECT' --env-file '$ENV_FILE'"
for ((i = 1; i < ${#COMPOSE_FILES[@]}; i++)); do COMMAND+=" --compose-file '${COMPOSE_FILES[$i]}'"; done
mkdir -p "$ROOT/backups/zilnice"
{
  [ -z "$REST" ] || printf '%s\n' "$REST"
  printf '%s %s * * * %s >>%s 2>&1 %s\n' "$MINUTE" "$HOUR" "$COMMAND" "'$ROOT/backups/zilnice/jurnal.log'" "$MARK"
} | crontab -
info "Copia zilnică e programată la $TIME (ceasul serverului). Se păstrează ultimele 7, în $ROOT/backups/zilnice."
record_backup --event scheduled --time "$TIME" || info "Atenție: nu am putut anunța magazinul: pornește stiva și rulează din nou comanda, ca avertismentul despre copii să funcționeze."
