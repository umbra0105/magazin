#!/usr/bin/env bash
# Copiile de siguranță în Google Drive (opțional), cu rclone, criptate. Fără configurare, magazinul merge ca înainte.
#
# Ce e în Drive, în folderul ales, totul criptat (rclone «crypt», cu parole derivate din APP_KEY; APP_KEY nu pleacă niciodată):
#   db/ecom-db-<DATA>.dump     baza de date a fiecărei copii (se păstrează ultimele 30)
#   liste/<DATA>.lista         ce fișiere avea magazinul atunci (se scrie ULTIMA: fără ea, copia nu există)
#   fisiere/<2>/<suma>         fiecare fișier o singură dată, după suma conținutului; se șterge când nu îl mai cere nicio listă
#   server.txt                 serverul care trimite în folder (altul nu scrie și nu șterge nimic în el)
# Ștergerile sunt definitive, nu în coșul Drive.
set -euo pipefail
# shellcheck source=lib/package-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/package-common.sh"
# shellcheck source=lib/semver.sh
source "$ROOT/scripts/lib/semver.sh"

usage() {
  cat <<'TEXT'
Folosire: bash scripts/drive.sh COMANDĂ [opțiuni]

  conecteaza               autorizează contul Google (o dată) și pornește trimiterea
  trimite                  trimite acum o copie (fără --arhiva face întâi una nouă)
  stare                    câte copii sunt în Drive, cea mai nouă și spațiul liber
  restaureaza              aduce o copie din Drive pe ACEST server și o restaurează (ÎNLOCUIEȘTE baza și fișierele)
  preia                    acest server începe să trimită în folder, în locul celui de dinainte
  deconecteaza             oprește trimiterea și șterge autorizarea de pe server (copiile din Drive rămân)

  --folder NUME            folderul din Drive (implicit «copii-magazin»; se ține minte după conectare)
  --arhiva FIȘIER          (trimite) o arhivă deja făcută de backup.sh
  --app-key-file FIȘIER    (restaureaza) fișierul cu APP_KEY al magazinului copiat; altfel ți se cere
  --copie DATA             (restaureaza) care copie, de exemplu 20270101-031700 (implicit cea mai nouă)
  --yes                    confirmă fără întrebare
  --project NUME           proiectul Compose (implicit «ecom»)
  --env-file CALE          fișierul .env (implicit docker/.env)
  --compose-file CALE      un fișier Compose în plus (probe locale); se poate repeta
  --help                   acest mesaj
TEXT
}

KEEP_DRIVE=30
RCLONE="${ECOM_RCLONE:-rclone}"
COMMAND=""
FOLDER=""
ARCHIVE=""
KEY_FILE=""
COPY=""
YES=0
PASS=()
while [ $# -gt 0 ]; do
  if common_option "$@"; then
    PASS+=("${@:1:$SHIFT_BY}")
    shift "$SHIFT_BY"
    continue
  fi
  case "$1" in
    --folder | --arhiva | --app-key-file | --copie)
      [ $# -ge 2 ] || fail "$1 cere o valoare"
      case "$1" in
        --folder) FOLDER="$2" ;;
        --arhiva) ARCHIVE="$2" ;;
        --app-key-file) KEY_FILE="$2" ;;
        --copie) COPY="$2" ;;
      esac
      shift 2
      ;;
    --yes) YES=1; shift ;;
    --help | -h)
      usage
      exit 0
      ;;
    conecteaza | trimite | stare | restaureaza | preia | deconecteaza)
      [ -z "$COMMAND" ] || fail "O singură comandă: «$COMMAND» sau «$1»."
      COMMAND="$1"
      shift
      ;;
    *) unknown_option "$1" ;;
  esac
done
[ -n "$COMMAND" ] || {
  usage >&2
  exit 2
}

# autorizarea contului și setările copiilor stau lângă .env (aceleași drepturi, aceeași copiere la actualizare)
DRIVE_CONF="$ENV_FILE.drive"
DRIVE_SETTINGS="$ENV_FILE.drive-setari"

setting_get() {
  [ -f "$DRIVE_SETTINGS" ] || return 0
  sed -n "s/^$1=//p" "$DRIVE_SETTINGS" | head -n 1
}
setting_set() {
  local next="$DRIVE_SETTINGS.nou"
  {
    [ ! -f "$DRIVE_SETTINGS" ] || grep -v "^$1=" "$DRIVE_SETTINGS" || true
    printf '%s=%s\n' "$1" "$2"
  } >"$next"
  mv -- "$next" "$DRIVE_SETTINGS"
}

FOLDER="${FOLDER:-$(setting_get folder)}"
FOLDER="${FOLDER:-copii-magazin}"
[[ "$FOLDER" =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$ ]] || fail "Numele folderului poate avea doar litere fără diacritice, cifre, punct, - și _."

umask 077
export RCLONE_CONFIG
RCLONE_CONFIG="$(host_path "$DRIVE_CONF")"
export RCLONE_DRIVE_USE_TRASH=false

WORK=""
LOCKED=0
REPORT_FAILURE=0
LOCK="$ROOT/backups/.drive.lock"
finish() {
  local status=$?
  if [ "$status" -ne 0 ] && [ "$REPORT_FAILURE" -eq 1 ]; then
    record_drive --event failed || info "Atenție: nu am putut anunța magazinul despre eșec (rulează stiva?)."
  fi
  [ -z "$WORK" ] || rm -rf "$WORK"
  [ "$LOCKED" -eq 0 ] || rm -rf "$LOCK"
}
trap finish EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

# o singură operație cu Drive o dată (copia de noapte și o comandă de mână); folder de lucru pe același disc cu copiile
start_work() {
  mkdir -p "$ROOT/backups"
  if ! mkdir "$LOCK" 2>/dev/null; then
    local pid
    pid="$(cat "$LOCK/pid" 2>/dev/null || true)"
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null && [ -z "$(find "$LOCK" -maxdepth 0 -mmin +1440)" ]; then
      fail "O altă operație cu Google Drive e în curs (proces $pid). Încearcă după ce se termină."
    fi
    rm -rf "$LOCK"
    mkdir "$LOCK" || fail "Nu pot crea $LOCK."
  fi
  LOCKED=1
  printf '%s\n' "$$" >"$LOCK/pid"
  find "$ROOT/backups" -maxdepth 1 -type d -name '.partial-drive-*' -mmin +1440 -exec rm -rf {} + 2>/dev/null || true
  WORK="$(mktemp -d "$ROOT/backups/.partial-drive-XXXXXX")"
}

require_rclone() {
  command -v "$RCLONE" >/dev/null 2>&1 || fail "Lipsește programul «rclone». Instalează-l ca root: apt install rclone"
}

require_app_key() {
  [ -f "$ENV_FILE" ] || fail "Nu găsesc $ENV_FILE. Dă calea cu --env-file."
  APP_KEY="$(env_value APP_KEY)"
  if [ -z "$APP_KEY" ]; then
    fail "APP_KEY lipsește din $ENV_FILE."
  fi
}

connected() {
  [ -f "$DRIVE_CONF" ] && grep -qx '\[gdrive\]' "$DRIVE_CONF" || return 1
  if grep -q '^type = drive' "$DRIVE_CONF"; then grep -q '^token = ' "$DRIVE_CONF" || return 1; fi
}

require_connected() {
  connected || fail "Contul Google nu e autorizat pe acest server. Rulează întâi: bash scripts/drive.sh conecteaza"
}

confirm() {
  [ "$YES" -ne 1 ] || return 0
  [ -t 0 ] || fail "$1 Rulează cu --yes ca să confirmi."
  local answer
  printf '%s Scrie «da» ca să continui: ' "$1"
  read -r answer
  [ "$answer" = "da" ] || fail "Anulat."
}

# autorizarea contului Google, o singură dată pe server: rclone afișează o adresă pe care o deschizi în browserul tău
authorize() {
  connected && return 0
  info "Autorizarea contului Google (o faci o singură dată pe acest server). Ai nevoie de «ID client» și «Secret client»."
  info "Deschide întâi, PE CALCULATORUL TĂU, într-o altă fereastră, tunelul către server (cu IP-ul serverului):"
  info "    ssh -L 53682:localhost:53682 magazin@IP_SERVER"
  local client_id="" client_secret=""
  printf 'ID client: '
  read -r client_id || true
  printf 'Secret client (nu se afișează): '
  read -r -s client_secret || true
  printf '\n'
  if [ -z "$client_id" ]; then fail "Lipsește ID-ul de client."; fi
  if [ -z "$client_secret" ]; then
    fail "Lipsește secretul de client."
  fi
  rm -f -- "$DRIVE_CONF"
  # ID-ul și secretul ajung la rclone prin mediu, nu prin argumente (argumentele se văd în lista de procese)
  export RCLONE_DRIVE_CLIENT_ID="$client_id"
  export RCLONE_DRIVE_CLIENT_SECRET="$client_secret"
  # dreptul «drive.file»: rclone vede doar fișierele create de el; configurația (cu permisiunea) nu se afișează
  if ! "$RCLONE" config create gdrive drive scope=drive.file >/dev/null || ! connected; then
    rm -f -- "$DRIVE_CONF"
    fail "Autorizarea nu s-a încheiat (nu am primit permisiunea de la Google). Rulează din nou comanda."
  fi
  # rclone nu păstrează valorile luate din mediu, iar fără ele nu poate reînnoi permisiunea
  printf 'client_id = %s\n' "$client_id" >>"$DRIVE_CONF"
  printf 'client_secret = %s\n' "$client_secret" >>"$DRIVE_CONF"
  unset RCLONE_DRIVE_CLIENT_ID RCLONE_DRIVE_CLIENT_SECRET
  chmod 600 "$DRIVE_CONF" 2>/dev/null || true
}

# parolele criptării vin din APP_KEY (ca să fie de ajuns cheia păstrată), dar APP_KEY nu ajunge nici în Drive, nici la rclone
use_key() {
  local password salt
  password=$(printf 'ecom:copii-drive:parola:v1\n%s' "$APP_KEY" | sha256sum | cut -d ' ' -f 1)
  salt=$(printf 'ecom:copii-drive:sare:v1\n%s' "$APP_KEY" | sha256sum | cut -d ' ' -f 1)
  export RCLONE_CONFIG_COPII_TYPE=crypt
  export RCLONE_CONFIG_COPII_REMOTE="gdrive:$FOLDER"
  export RCLONE_CONFIG_COPII_PASSWORD RCLONE_CONFIG_COPII_PASSWORD2
  RCLONE_CONFIG_COPII_PASSWORD=$(printf '%s\n' "$password" | "$RCLONE" obscure -)
  RCLONE_CONFIG_COPII_PASSWORD2=$(printf '%s\n' "$salt" | "$RCLONE" obscure -)
}

# Ce e într-un folder din Drive; un folder care nu există e gol. Orice altă eroare oprește (apelurile sunt mereu în atribuiri).
drive_list() {
  local target="$1" status=0 out
  shift
  out="$("$RCLONE" lsf "$@" "$target" 2>"$WORK/rclone.err")" || status=$?
  [ "$status" -ne 3 ] || return 0
  if [ "$status" -ne 0 ]; then
    cat "$WORK/rclone.err" >&2
    fail "Google Drive nu răspunde (vezi mesajul de mai sus)."
  fi
  [ -z "$out" ] || printf '%s\n' "$out"
}

# Deschide folderul cu cheia din APP_KEY. Un folder criptat cu altă cheie pare gol, deși nu e: nu se scrie și nu se șterge nimic în el.
open_vault() {
  use_key
  local raw seen
  raw="$(drive_list "gdrive:$FOLDER")"
  seen="$(drive_list copii:)"
  [ -z "$raw" ] || [ -n "$seen" ] \
    || fail "Folderul «$FOLDER» din Drive e criptat cu altă cheie APP_KEY decât cea folosită acum; nu ating nimic în el. Pe un server nou folosește bash scripts/drive.sh restaureaza (îți cere cheia magazinului copiat); pentru un magazin separat alege alt folder cu --folder."
}

# numele copiilor complete din Drive (cu listă), în ordinea timpului, în LISTS
read_lists() {
  local names
  names="$(drive_list copii:liste --files-only)"
  LISTS=()
  local name
  while IFS= read -r name; do
    # «if», nu «&&»: cu ultimul rând care nu e o listă (sau fără nicio copie), bucla ar întoarce eroare și ar opri scriptul
    if [[ "$name" =~ ^[0-9]{8}-[0-9]{6}\.lista$ ]]; then LISTS+=("$name"); fi
  done < <(sort <<<"$names")
}

owner() {
  local names
  names="$(drive_list copii: --files-only)"
  grep -qx 'server.txt' <<<"$names" || return 0
  "$RCLONE" cat copii:server.txt | tr -d ' \r\n'
}

ensure_server_id() {
  [ -n "$(setting_get server_id)" ] || setting_set server_id "$(head -c 16 /dev/urandom | od -An -tx1 | tr -d ' \n')"
}

claim() {
  ensure_server_id
  setting_get server_id >"$WORK/server.txt"
  "$RCLONE" copyto "$(host_path "$WORK/server.txt")" copii:server.txt
}

installed_version() {
  docker run --rm --entrypoint cat "$(image_prefix)-app:current" /app/integrity.json 2>/dev/null \
    | sed -n 's/^ *"appVersion": *"\([^"]*\)".*/\1/p' | head -n 1 || true
}

# «TOTAL LIBER», în octeți; nimic dacă Google nu spune
space() {
  local json total free
  json="$("$RCLONE" about --json gdrive: 2>/dev/null || true)"
  total="$(sed -n 's/.*"total": *\([0-9]\{1,\}\).*/\1/p' <<<"$json" | head -n 1)"
  free="$(sed -n 's/.*"free": *\([0-9]\{1,\}\).*/\1/p' <<<"$json" | head -n 1)"
  [ -z "$total" ] || [ -z "$free" ] || printf '%s %s\n' "$total" "$free"
}

announce_configured() {
  record_drive --event configured || info "Atenție: nu am putut anunța magazinul (rulează stiva?). Rulează din nou comanda când pornește."
}

do_connect() {
  require_rclone
  require_app_key
  start_work
  authorize
  open_vault
  ensure_server_id
  local current
  current="$(owner)"
  setting_set folder "$FOLDER"
  if [ -n "$current" ] && [ "$current" != "$(setting_get server_id)" ]; then
    setting_set activ nu
    info "Autorizarea e gata. În folderul «$FOLDER» sunt copiile trimise de alt server, așa că de aici nu trimit nimic."
    info "  - Ca să aduci acele copii pe acest server:       bash scripts/drive.sh restaureaza"
    info "  - Ca acest server să trimită de acum în folder:  bash scripts/drive.sh preia"
    return 0
  fi
  [ -n "$current" ] || claim
  setting_set activ da
  announce_configured
  info "Gata: copiile în Google Drive sunt pornite (folderul «$FOLDER»). Pleacă singure după copia zilnică."
  info "Trimite prima copie acum cu:  bash scripts/drive.sh trimite"
}

do_take_over() {
  require_rclone
  require_app_key
  require_connected
  start_work
  open_vault
  confirm "Serverul care trimitea până acum în «$FOLDER» nu va mai putea trimite."
  claim
  setting_set folder "$FOLDER"
  setting_set activ da
  announce_configured
  info "Gata: de acum acest server trimite copiile în folderul «$FOLDER»."
}

do_disconnect() {
  start_work
  confirm "Opresc trimiterea în Google Drive și șterg autorizarea de pe acest server (copiile din Drive rămân)."
  setting_set activ nu
  rm -f -- "$DRIVE_CONF"
  record_drive --event removed || info "Atenție: nu am putut anunța magazinul (rulează stiva?)."
  info "Gata. Copiile deja trimise rămân în Drive; autorizarea se poate retrage și din contul Google."
}

do_status() {
  if ! connected; then
    info "Copiile în Google Drive nu sunt configurate pe acest server."
    return 0
  fi
  require_rclone
  require_app_key
  start_work
  info "Folder în Drive: $FOLDER"
  info "Trimise de pe acest server: $([ "$(setting_get activ)" = "da" ] && echo da || echo nu)"
  open_vault
  read_lists
  info "Copii în Drive: ${#LISTS[@]}"
  [ "${#LISTS[@]}" -eq 0 ] || info "Cea mai nouă: ${LISTS[$((${#LISTS[@]} - 1))]%.lista} (data și ora UTC)"
  local total="" free=""
  read -r total free <<<"$(space)" || true
  [ -z "$free" ] || info "$(awk -v f="$free" -v t="$total" 'BEGIN { printf "Spațiu liber în contul Google: %.1f GB din %.1f GB", f / 1073741824, t / 1073741824 }')"
}

# șterge din Drive ce depășește ultimele KEEP_DRIVE copii; fișierele, doar după ce toate listele păstrate au fost citite
rotate() {
  local current="$1" extra name dumps kept present
  read_lists
  extra=$((${#LISTS[@]} - KEEP_DRIVE))
  if [ "$extra" -gt 0 ]; then
    for name in "${LISTS[@]:0:$extra}"; do
      "$RCLONE" deletefile "copii:liste/$name"
      info "Am șters din Drive copia veche ${name%.lista}."
    done
    LISTS=("${LISTS[@]:$extra}")
  fi
  kept="$(printf '%s\n' "${LISTS[@]}")"
  dumps="$(drive_list copii:db --files-only)"
  while IFS= read -r name; do
    [[ "$name" =~ ^ecom-db-([0-9]{8}-[0-9]{6})\.dump$ ]] || continue
    # o bază fără listă e a unei copii șterse sau a unei trimiteri întrerupte mai vechi
    [[ "${BASH_REMATCH[1]}" < "$current" ]] || continue
    grep -qx "${BASH_REMATCH[1]}.lista" <<<"$kept" || "$RCLONE" deletefile "copii:db/$name"
  done <<<"$dumps"

  "$RCLONE" copy copii:liste "$(host_path "$WORK/liste")"
  local files=()
  for name in "${LISTS[@]}"; do
    [ -s "$WORK/liste/$name" ] || fail "Nu am putut citi lista $name din Drive; nu șterg niciun fișier."
    files+=("$WORK/liste/$name")
  done
  [ "${#files[@]}" -gt 0 ] || return 0
  awk -F '\t' '!/^#/ && NF == 2 { print substr($1, 1, 2) "/" $1 }' "${files[@]}" | sort -u >"$WORK/cerute"
  present="$(drive_list copii:fisiere -R --files-only)"
  printf '%s\n' "$present" >"$WORK/in-drive"
  # FILENAME, nu NR==FNR: cu lista cerută goală, NR==FNR ar păstra tot
  awk 'FILENAME == ARGV[1] { keep[$0] = 1; next } /^[0-9a-f][0-9a-f]\/[0-9a-f]+$/ && !($0 in keep)' \
    "$WORK/cerute" "$WORK/in-drive" >"$WORK/de-sters"
  [ ! -s "$WORK/de-sters" ] || "$RCLONE" delete copii:fisiere --files-from "$(host_path "$WORK/de-sters")"
}

do_send() {
  start_work
  [ "$(setting_get activ)" = "da" ] || fail "Copiile în Google Drive nu sunt pornite pe acest server. Pornește-le cu: bash scripts/drive.sh conecteaza"
  REPORT_FAILURE=1
  require_rclone
  require_app_key
  require_connected

  if [ -z "$ARCHIVE" ]; then
    require_docker
    info "Fac o copie nouă..."
    local made
    made="$(bash "$ROOT/scripts/backup.sh" --out "$WORK/noua" --key-out "$WORK/noua/chei" ${PASS[@]+"${PASS[@]}"})"
    ARCHIVE="$(sed -n 's/^ARHIVA=//p' <<<"$made" | head -n 1)"
  fi
  [ -f "$ARCHIVE" ] || fail "Arhiva nu există: $ARCHIVE"
  [[ "$(basename "$ARCHIVE")" =~ ^ecom-backup-([0-9]{8}-[0-9]{6})\.tar\.gz$ ]] || fail "Nu e o arhivă făcută de backup.sh: $ARCHIVE"
  local stamp="${BASH_REMATCH[1]}"

  mkdir "$WORK/arhiva" "$WORK/storage" "$WORK/trimit"
  host_tar -C "$WORK/arhiva" -xzf "$ARCHIVE"
  local part sum db_sum
  for part in db.dump storage.tar; do
    sum="$(sha256_of "$WORK/arhiva/$part")"
    grep -q "^$part.sha256=$sum$" "$WORK/arhiva/MANIFEST.txt" || fail "$part din arhivă nu se potrivește cu MANIFEST; nu trimit nimic."
    [ "$part" != "db.dump" ] || db_sum="$sum"
  done
  host_tar -C "$WORK/storage" -xf "$WORK/arhiva/storage.tar"
  rm -f -- "$WORK/arhiva/storage.tar"

  (cd "$WORK/storage" && find . -type f -print0 | xargs -0 -r sha256sum) >"$WORK/sume"
  awk 'substr($0, 1, 1) == "\\" || index($0, "\t") { exit 1 } { path = substr($0, 67); sub(/^\.\//, "", path); print substr($0, 1, 64) "\t" path }' \
    "$WORK/sume" >"$WORK/fisiere.lst" || fail "Un fișier al magazinului are un nume cu tab sau rând nou; nu pot face lista copiei."

  open_vault
  ensure_server_id
  local current
  current="$(owner)"
  [ -z "$current" ] || [ "$current" = "$(setting_get server_id)" ] \
    || fail "În folderul «$FOLDER» trimite acum alt server; de aici nu scriu și nu șterg nimic. Dacă acesta e serverul magazinului: bash scripts/drive.sh preia"
  [ -n "$current" ] || claim

  local present blob path
  present="$(drive_list copii:fisiere -R --files-only)"
  printf '%s\n' "$present" >"$WORK/in-drive"
  awk -F '\t' 'FILENAME == ARGV[1] { have[$0] = 1; next } { blob = substr($1, 1, 2) "/" $1; if (!(blob in have)) { have[blob] = 1; print blob "\t" $2 } }' \
    "$WORK/in-drive" "$WORK/fisiere.lst" >"$WORK/lipsa"
  while IFS=$'\t' read -r blob path; do
    mkdir -p "$WORK/trimit/${blob%/*}"
    ln "$WORK/storage/$path" "$WORK/trimit/$blob" 2>/dev/null || cp "$WORK/storage/$path" "$WORK/trimit/$blob"
  done <"$WORK/lipsa"
  local new_files
  new_files="$(wc -l <"$WORK/lipsa" | tr -d ' ')"
  if [ "$new_files" -gt 0 ]; then
    info "Trimit $new_files fișiere noi..."
    "$RCLONE" copy "$(host_path "$WORK/trimit")" copii:fisiere
    present="$(drive_list copii:fisiere -R --files-only)"
    printf '%s\n' "$present" >"$WORK/in-drive"
    awk -F '\t' 'FILENAME == ARGV[1] { have[$0] = 1; next } !($1 in have) { exit 1 }' "$WORK/in-drive" "$WORK/lipsa" \
      || fail "Nu toate fișierele au ajuns în Drive; copia nu e completă."
  fi

  info "Trimit baza de date..."
  "$RCLONE" copyto "$(host_path "$WORK/arhiva/db.dump")" "copii:db/ecom-db-$stamp.dump"
  local version
  version="$(installed_version)"
  {
    printf '# ecom-copie-drive 1\n# data=%s\n' "$stamp"
    [ -z "$version" ] || printf '# versiune=%s\n' "$version"
    printf '# db.sha256=%s\n' "$db_sum"
    cat "$WORK/fisiere.lst"
  } >"$WORK/lista"
  "$RCLONE" copyto "$(host_path "$WORK/lista")" "copii:liste/$stamp.lista"

  rotate "$stamp"

  REPORT_FAILURE=0
  local total="" free="" room=()
  read -r total free <<<"$(space)" || true
  [ -z "$free" ] || room=(--total "$total" --free "$free")
  record_drive --event success ${room[@]+"${room[@]}"} || info "Atenție: nu am putut anunța magazinul (rulează stiva?)."
  info "Copia din $stamp e în Google Drive."
}

do_restore() {
  require_rclone
  require_docker
  [ -f "$ENV_FILE" ] || fail "Nu găsesc $ENV_FILE. Instalează întâi serverul: scripts/install.sh --skip-owner"
  [ -z "$KEY_FILE" ] || [ -f "$KEY_FILE" ] || fail "Fișierul cu APP_KEY nu există: $KEY_FILE"
  start_work
  authorize

  # de aici, APP_KEY e cheia magazinului copiat (nu cea a instalării de pe acest server)
  APP_KEY=""
  if [ -n "$KEY_FILE" ]; then
    APP_KEY=$(head -n 1 "$KEY_FILE" | tr -d '\r\n')
  else
    [ -t 0 ] || fail "Dă cheia magazinului copiat cu --app-key-file FIȘIER."
    printf 'Cheia APP_KEY a magazinului copiat (nu se afișează): '
    read -r -s APP_KEY
    printf '\n'
  fi
  local key_bytes
  key_bytes=$(printf '%s' "$APP_KEY" | base64 -d 2>/dev/null | wc -c | tr -d ' ')
  [ "$key_bytes" = "32" ] || fail "Nu e o cheie APP_KEY validă (32 de octeți, base64)."

  open_vault
  read_lists
  [ "${#LISTS[@]}" -gt 0 ] || fail "Nu găsesc nicio copie în folderul «$FOLDER» din Drive. Verifică contul Google și numele folderului (--folder)."
  local newest="${LISTS[$((${#LISTS[@]} - 1))]%.lista}" i
  if [ -z "$COPY" ] && [ "$YES" -ne 1 ] && [ -t 0 ]; then
    info "Copiile din Drive, cele mai noi sus (data și ora UTC):"
    for ((i = ${#LISTS[@]} - 1; i >= 0 && i >= ${#LISTS[@]} - 30; i--)); do info "  ${LISTS[$i]%.lista}"; done
    printf 'Data copiei de restaurat [Enter = %s]: ' "$newest"
    read -r COPY
  fi
  COPY="${COPY:-$newest}"
  local names
  names="$(printf '%s\n' "${LISTS[@]}")"
  [[ "$COPY" =~ ^[0-9]{8}-[0-9]{6}$ ]] && grep -qx "$COPY.lista" <<<"$names" || fail "Nu există în Drive copia «$COPY»."

  info "Aduc copia din $COPY..."
  mkdir "$WORK/fisiere" "$WORK/storage" "$WORK/arhiva"
  "$RCLONE" copyto "copii:liste/$COPY.lista" "$(host_path "$WORK/lista")"
  "$RCLONE" copyto "copii:db/ecom-db-$COPY.dump" "$(host_path "$WORK/arhiva/db.dump")"
  local db_sum
  db_sum="$(sha256_of "$WORK/arhiva/db.dump")"
  grep -qx "# db.sha256=$db_sum" "$WORK/lista" || fail "Baza de date din Drive nu se potrivește cu lista copiei; nu restaurez."
  awk -F '\t' '!/^#/ && NF == 2' "$WORK/lista" >"$WORK/fisiere.lst"
  awk -F '\t' '{ print substr($1, 1, 2) "/" $1 }' "$WORK/fisiere.lst" | sort -u >"$WORK/cerute"
  if [ -s "$WORK/cerute" ]; then
    "$RCLONE" copy copii:fisiere "$(host_path "$WORK/fisiere")" --files-from "$(host_path "$WORK/cerute")"
    # fiecare fișier adus se verifică după suma lui (care e și numele lui); unul lipsă pică aici
    awk '{ print substr($0, 4) "  " $0 }' "$WORK/cerute" >"$WORK/sume"
    (cd "$WORK/fisiere" && sha256sum -c --quiet "$WORK/sume") >/dev/null 2>&1 \
      || fail "Lipsesc din Drive fișiere cerute de copie sau sunt alterate; nu restaurez."
  fi

  local sum path
  while IFS=$'\t' read -r sum path; do
    case "/$path/" in */../* | //*) fail "Lista copiei are o cale nepermisă; nu restaurez." ;; esac
    mkdir -p "$WORK/storage/$(dirname "$path")"
    cp "$WORK/fisiere/${sum:0:2}/$sum" "$WORK/storage/$path"
  done <"$WORK/fisiere.lst"
  # drepturile obișnuite ale fișierelor aplicației (folderul de lucru e închis cu umask 077)
  chmod -R u=rwX,go=rX "$WORK/storage"
  host_tar -C "$WORK/storage" -cf "$WORK/arhiva/storage.tar" .
  rm -rf "$WORK/storage" "$WORK/fisiere"

  local storage_sum
  storage_sum="$(sha256_of "$WORK/arhiva/storage.tar")"
  {
    printf 'copie=ecom\ncreata_utc=%s\nproiect=%s\n' "$COPY" "$PROJECT"
    printf 'db.dump.sha256=%s\nstorage.tar.sha256=%s\n' "$db_sum" "$storage_sum"
  } >"$WORK/arhiva/MANIFEST.txt"
  local out="$ROOT/backups/din-drive" archive archive_sum
  archive="$out/ecom-backup-$COPY.tar.gz"
  mkdir -p "$out"
  host_tar -C "$WORK/arhiva" -czf "$archive" db.dump storage.tar MANIFEST.txt
  archive_sum="$(sha256_of "$archive")"
  printf '%s  %s\n' "$archive_sum" "$(basename "$archive")" >"$archive.sha256"
  rm -rf "$WORK/arhiva"
  info "Copia e pe server: $archive"

  local theirs ours newer
  theirs="$(sed -n 's/^# versiune=//p' "$WORK/lista" | head -n 1)"
  ours="$(installed_version)"
  if semver_valid "$theirs" && semver_valid "$ours"; then
    newer="$(semver_cmp "$theirs" "$ours")"
    [ "$newer" != "1" ] || fail "Copia e făcută cu versiunea $theirs, mai nouă decât cea instalată aici ($ours). Instalează sau actualizează la $theirs (sau mai nouă) și rulează din nou comanda."
  fi

  printf '%s\n' "$APP_KEY" >"$WORK/app-key.txt"
  local args=(--archive "$archive" --app-key-file "$WORK/app-key.txt")
  [ "$YES" -ne 1 ] || args+=(--yes)
  bash "$ROOT/scripts/restore.sh" "${args[@]}" ${PASS[@]+"${PASS[@]}"}

  setting_set folder "$FOLDER"
  [ "$(setting_get activ)" != "da" ] || return 0
  local answer=""
  if [ "$YES" -ne 1 ] && [ -t 0 ]; then
    printf 'Să trimită de acum ACEST server copiile în Drive (în locul celui vechi)? Scrie «da»: '
    read -r answer
  fi
  if [ "$answer" = "da" ]; then
    claim
    setting_set activ da
    announce_configured
    info "Gata: de acum acest server trimite copiile în Drive."
  else
    info "Serverul acesta nu trimite încă nimic în Drive. Când magazinul de aici e cel bun: bash scripts/drive.sh preia"
  fi
}

case "$COMMAND" in
  conecteaza) do_connect ;;
  trimite) do_send ;;
  stare) do_status ;;
  restaureaza) do_restore ;;
  preia) do_take_over ;;
  deconecteaza) do_disconnect ;;
esac
