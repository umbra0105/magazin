#!/usr/bin/env bash
# Un «rclone» FALS pentru testele lui drive.sh: Google Drive este un folder ($FAKE_DIR/drive). Imită doar ce folosește drive.sh,
# cu comportamentul văzut la rclone 1.60: un folder inexistent dă codul 3, iar prin «crypt» cu altă parolă nu se vede nimic
# (fiecare pereche de parole are subfolderul ei). Fiecare apel se notează în rclone.log, cu starea coșului Drive.
#   FAKE_RCLONE_FAIL="comandă:text"   comanda dată eșuează când unul dintre argumente conține textul
set -u
dir="${FAKE_DIR:?FAKE_DIR lipsește}"
drive="$dir/drive"
mkdir -p "$drive"

command="${1:-}"
shift || true
printf '%s %s [trash=%s] [pass=%s]\n' "$command" "$*" "${RCLONE_DRIVE_USE_TRASH:-}" "${RCLONE_CONFIG_COPII_PASSWORD:-}" >>"$dir/rclone.log"

if [ -n "${FAKE_RCLONE_FAIL:-}" ] && [ "$command" = "${FAKE_RCLONE_FAIL%%:*}" ]; then
  case "$*" in *"${FAKE_RCLONE_FAIL#*:}"*) echo "eșec simulat: rclone $command" >&2; exit 1 ;; esac
fi

resolve() {
  case "$1" in
    gdrive:*) printf '%s/%s' "$drive" "${1#gdrive:}" ;;
    copii:*)
      local base key
      base="${RCLONE_CONFIG_COPII_REMOTE:?}"
      key="$(printf '%s|%s' "${RCLONE_CONFIG_COPII_PASSWORD:?}" "${RCLONE_CONFIG_COPII_PASSWORD2:?}" | sha256sum | cut -c 1-12)"
      printf '%s/%s/enc-%s/%s' "$drive" "${base#gdrive:}" "$key" "${1#copii:}"
      ;;
    *) printf '%s' "$1" ;;
  esac
}

recursive=0 files_only=0 files_from="" args=()
while [ $# -gt 0 ]; do
  case "$1" in
    -R | --recursive) recursive=1 ;;
    --files-only) files_only=1 ;;
    --files-from) files_from="$2"; shift ;;
    --json) ;;
    *) args+=("$1") ;;
  esac
  shift
done

case "$command" in
  obscure)
    IFS= read -r secret
    printf 'obs-%s\n' "$secret"
    ;;
  lsf)
    path="$(resolve "${args[0]}")"
    [ -d "$path" ] || { echo "directory not found" >&2; exit 3; }
    if [ "$recursive" -eq 1 ]; then
      (cd "$path" && find . -type f | sed 's|^\./||' | sort)
    else
      (
        cd "$path" || exit 1
        for entry in *; do
          [ -e "$entry" ] || continue
          if [ -d "$entry" ]; then
            [ "$files_only" -eq 1 ] || printf '%s/\n' "$entry"
          else
            printf '%s\n' "$entry"
          fi
        done
      )
    fi
    ;;
  cat)
    path="$(resolve "${args[0]}")"
    [ -f "$path" ] || { echo "object not found" >&2; exit 3; }
    cat "$path"
    ;;
  copy)
    source="$(resolve "${args[0]}")"
    target="$(resolve "${args[1]}")"
    [ -d "$source" ] || { echo "directory not found" >&2; exit 3; }
    mkdir -p "$target"
    if [ -n "$files_from" ]; then
      while IFS= read -r name || [ -n "$name" ]; do
        [ -n "$name" ] && [ -f "$source/$name" ] || continue
        mkdir -p "$(dirname "$target/$name")"
        cp "$source/$name" "$target/$name"
        printf '%s\n' "$name" >>"$dir/copied.log"
      done <"$files_from"
    else
      cp -R "$source/." "$target/"
      (cd "$source" && find . -type f | sed 's|^\./||') >>"$dir/copied.log"
    fi
    ;;
  copyto)
    source="$(resolve "${args[0]}")"
    target="$(resolve "${args[1]}")"
    [ -f "$source" ] || { echo "object not found" >&2; exit 3; }
    mkdir -p "$(dirname "$target")"
    cp "$source" "$target"
    ;;
  deletefile)
    path="$(resolve "${args[0]}")"
    [ -f "$path" ] || { echo "object not found" >&2; exit 4; }
    rm -f "$path"
    ;;
  delete)
    path="$(resolve "${args[0]}")"
    [ -n "$files_from" ] || { echo "delete fără --files-from ar șterge tot" >&2; exit 99; }
    while IFS= read -r name || [ -n "$name" ]; do
      [ -z "$name" ] || rm -f "$path/$name"
    done <"$files_from"
    ;;
  about)
    printf '{\n\t"total": %s,\n\t"used": 1,\n\t"free": %s\n}\n' "${FAKE_DRIVE_TOTAL:-16106127360}" "${FAKE_DRIVE_FREE:-9000000000}"
    ;;
  config)
    # config create gdrive drive cheie=valoare...
    [ "${args[0]}" = "create" ] || exit 99
    printf 'env client_id=%s\n' "${RCLONE_DRIVE_CLIENT_ID:-}" >>"$dir/rclone.log"
    {
      printf '[%s]\ntype = %s\n' "${args[1]}" "${args[2]}"
      for pair in "${args[@]:3}"; do printf '%s = %s\n' "${pair%%=*}" "${pair#*=}"; done
      [ -n "${FAKE_NO_TOKEN:-}" ] || printf 'token = {"access_token":"fals"}\n'
    } >"${RCLONE_CONFIG:?}"
    cat "$RCLONE_CONFIG"
    ;;
  *)
    echo "rclone fals: comandă necunoscută: $command" >&2
    exit 99
    ;;
esac
