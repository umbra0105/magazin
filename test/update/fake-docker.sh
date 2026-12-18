#!/usr/bin/env bash
# Un «docker» FALS pentru testele scripturilor de actualizare (Faza 19): păstrează starea într-un folder ($FAKE_DIR) și imită, destul
# de fidel pentru ce face update.sh, imaginile cu etichete, stiva pornită/oprită, versiunea raportată de /api/health, baza de date
# (versiune și număr de comenzi) și copiile. Eșecuri și întreruperi se provoacă prin variabile de mediu:
#   FAKE_FAIL=punct[,punct]   punctele: stop, pg_dump, storage_tar, tag_rollback, load, tag_current, migrate, up_new, health_new,
#                             restore, record, up_old, up_all
#   FAKE_KILL_AT=punct        trimite SIGTERM scriptului de actualizare ($ECOM_UPDATE_PID) la punctul dat, apoi iese cu 1
# Nu rulează nimic real: orice apel necunoscut iese cu 99 (testul îl vede).
set -u
dir="${FAKE_DIR:?FAKE_DIR lipsește}"
mkdir -p "$dir/tags"

log() { printf '%s\n' "$*" >>"$dir/calls.log"; }
failing() { case ",${FAKE_FAIL:-}," in *",$1,"*) return 0 ;; esac; return 1; }
killing() { [ "${FAKE_KILL_AT:-}" = "$1" ]; }
point() {
  # întreruperea are prioritate; apoi eșecul simplu
  if killing "$1"; then
    log "KILL $1"
    kill -TERM "${ECOM_UPDATE_PID:?}" 2>/dev/null || true
    sleep 1
    exit 1
  fi
  if failing "$1"; then log "FAIL $1"; echo "eșec simulat: $1" >&2; exit 1; fi
}
tagfile() { printf '%s/tags/%s' "$dir" "$(printf '%s' "$1" | tr ':/' '__')"; }
tag_version() { [ -f "$(tagfile "$1")" ] && cat "$(tagfile "$1")"; }
prefix() { printf '%s' "${ECOM_IMAGE_PREFIX:-ecom}"; }
read_state() { [ -f "$dir/$1" ] && cat "$dir/$1" || printf '%s' "${2:-}"; }
write_state() { printf '%s' "$2" >"$dir/$1"; }
empty_tar() { tar -cf - --files-from /dev/null; }
# Liniile unei liste («compose ps»). Implicit, o singură scriere. Cu FAKE_PS_SPLIT=1, fiecare linie e o scriere separată, cu o pauză
# între ele, ca un program Go care scrie linie cu linie: un `grep -q` din scripturi iese la prima potrivire, iar scriitorul primește
# SIGPIPE; sub `set -o pipefail` conducta pare căzută deși linia căutată a fost găsită.
emit_lines() {
  local line first=1
  if [ -z "${FAKE_PS_SPLIT:-}" ]; then
    printf '%s\n' "$@"
    return 0
  fi
  for line in "$@"; do
    [ "$first" -eq 1 ] || sleep 0.2
    first=0
    printf '%s\n' "$line"
  done
}

health() {
  local running
  running="$(read_state running_app)"
  if [ -z "$running" ]; then return 1; fi
  if [ "$running" != "$(read_state original_version)" ] && failing health_new; then
    printf '{"status":"degraded","version":"%s","checks":{}}' "$running"
    return 0
  fi
  printf '{"status":"ok","version":"%s","checks":{}}' "$running"
}

start_stack() {
  # versiunea care pornește = ce arată eticheta «current» a aplicației în acest moment
  local version
  version="$(tag_version "$(prefix)-app:current")"
  write_state running_app "$version"
}

# --- docker (fără compose) ---------------------------------------------------------------------------------------------
if [ "${1:-}" != "compose" ]; then
  case "${1:-}" in
    info) exit 0 ;;
    image)
      # image inspect IMAGINE
      log "docker image inspect $3"
      [ -f "$(tagfile "$3")" ]
      exit $?
      ;;
    tag)
      log "docker tag $2 $3"
      case "$3" in
        *:rollback) point tag_rollback ;;
        *:current)
          # doar la mutarea etichetei către imaginea NOUĂ; revenirea (de la :rollback) nu trebuie să cadă din același motiv
          case "$2" in *:rollback) ;; *) point tag_current ;; esac
          ;;
      esac
      [ -f "$(tagfile "$2")" ] || { echo "imagine inexistentă: $2" >&2; exit 1; }
      cp "$(tagfile "$2")" "$(tagfile "$3")"
      exit 0
      ;;
    load)
      # load -i FIȘIER: liniile «imagine=versiune»
      log "docker load $3"
      point load
      while IFS='=' read -r image version; do
        [ -n "$image" ] || continue
        printf '%s' "$version" >"$(tagfile "$image")"
      done <"$3"
      exit 0
      ;;
    save)
      # save A B -o FIȘIER
      log "docker save $*"
      out=""
      images=()
      shift
      while [ $# -gt 0 ]; do
        if [ "$1" = "-o" ]; then out="$2"; shift 2; else images+=("$1"); shift; fi
      done
      : >"$out"
      for image in "${images[@]}"; do printf '%s=%s\n' "$image" "$(tag_version "$image")" >>"$out"; done
      exit 0
      ;;
    run)
      # run --rm --entrypoint cat IMAGINE FIȘIER (release-pack.sh)
      log "docker run $*"
      image="" file=""
      args=("$@")
      for ((i = 0; i < ${#args[@]}; i++)); do
        if [ "${args[$i]}" = "cat" ]; then image="${args[$((i + 1))]}"; file="${args[$((i + 2))]}"; fi
      done
      version="$(tag_version "$image")"
      case "$file" in
        */version.ts) printf 'export const APP_VERSION = "%s";\n' "${FAKE_IMAGE_VERSION_OVERRIDE:-$version}" ;;
        */integrity.json) printf '{\n  "appVersion": "%s",\n  "files": {}\n}\n' "${FAKE_IMAGE_VERSION_OVERRIDE:-$version}" ;;
        *) exit 1 ;;
      esac
      exit 0
      ;;
  esac
  log "docker NECUNOSCUT $*"
  echo "docker fals: comandă necunoscută: $*" >&2
  exit 99
fi

# --- docker compose ----------------------------------------------------------------------------------------------------
shift
# scoatem opțiunile globale
while [ $# -gt 0 ]; do
  case "$1" in
    -p | -f | --env-file) shift 2 ;;
    *) break ;;
  esac
done
cmd="${1:-}"
shift || true
log "compose $cmd $*"

case "$cmd" in
  version) exit 0 ;;
  ps)
    case "$*" in
      *.Health*)
        if [ -n "$(read_state running_app)" ]; then
          emit_lines postgres=healthy redis=healthy app=healthy worker=healthy
        else
          emit_lines postgres=healthy redis=healthy app= worker=
        fi
        exit 0
        ;;
    esac
    if [ -n "$(read_state running_app)" ]; then
      emit_lines postgres=running redis=running app=running worker=running
    else
      emit_lines postgres=running redis=running app=exited worker=exited
    fi
    exit 0
    ;;
  stop)
    case "$*" in *app*) point stop; write_state running_app "" ;; esac
    exit 0
    ;;
  up)
    case "$*" in
      *--force-recreate*) point up_new; start_stack ;;
      "-d postgres redis") ;;
      "-d")
        # repornire a stivei: «up_old» eșuează doar când rulează versiunea veche
        point up_all
        [ "$(tag_version "$(prefix)-app:current")" = "$(read_state original_version)" ] && point up_old
        start_stack
        ;;
      *) start_stack ;;
    esac
    exit 0
    ;;
  exec)
    # exec -T SERVICIU ...
    shift_args=("$@")
    service="${shift_args[1]:-}"
    case "$service" in
      postgres)
        case "$*" in
          *pg_dump*)
            point pg_dump
            printf 'db:%s\norders:%s\n' "$(read_state db_version)" "$(read_state orders 0)"
            ;;
          *"pg_restore --list"*) cat >/dev/null ;;
          *pg_restore*)
            point restore
            data="$(cat)"
            write_state db_version "$(printf '%s\n' "$data" | sed -n 's/^db://p' | head -n 1)"
            write_state orders "$(printf '%s\n' "$data" | sed -n 's/^orders://p' | head -n 1)"
            ;;
          *psql*) ;;
        esac
        exit 0
        ;;
      app)
        case "$*" in
          *"node -e"*) health || exit 1 ;;
          *tar*) point storage_tar; empty_tar ;;
        esac
        exit 0
        ;;
    esac
    exit 0
    ;;
  run)
    # run --rm --no-deps [-T] SERVICIU [comandă]
    args=("$@")
    service="" rest=()
    for a in "${args[@]}"; do
      case "$a" in
        --rm | --no-deps | -T) continue ;;
      esac
      if [ -z "$service" ]; then service="$a"; else rest+=("$a"); fi
    done
    case "$service" in
      migrate)
        if [ "${#rest[@]}" -gt 0 ] && [[ "${rest[*]}" == *system-record.ts* ]]; then
          point record
          printf '%s\n' "${rest[*]}" >>"$dir/records.log"
          exit 0
        fi
        # migrarea: schimbă baza (apoi poate eșua, ca o migrare întreruptă la jumătate)
        write_state db_version "$(tag_version "$(prefix)-worker:current")"
        point migrate
        exit 0
        ;;
      app)
        case "${rest[*]}" in
          *"tar -C /app/storage -cf"*) point storage_tar; empty_tar ;;
          *) cat >/dev/null ;;
        esac
        exit 0
        ;;
    esac
    exit 0
    ;;
  rm | build | down | logs) exit 0 ;;
esac
log "compose NECUNOSCUT $cmd $*"
echo "docker compose fals: comandă necunoscută: $cmd" >&2
exit 99
