#!/usr/bin/env bash
# Funcții comune ale scripturilor pachetului (install.sh, backup.sh, restore.sh); se încarcă cu `source`.
set -euo pipefail

# Git Bash pe Windows rescrie argumentele care arată ca o cale Unix: `/app/storage` din container ar deveni
# `C:/Program Files/Git/app/storage`. Oprim conversia; căile de pe gazdă se convertesc explicit, cu `host_path`.
export MSYS_NO_PATHCONV=1
export MSYS2_ARG_CONV_EXCL='*'

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PROJECT="${ECOM_PROJECT:-ecom}"
ENV_FILE="$ROOT/docker/.env"
COMPOSE_FILES=("docker/docker-compose.prod.yml")

info() { printf '%s\n' "$*"; }
fail() {
  printf 'Eroare: %s\n' "$*" >&2
  exit 1
}
unknown_option() {
  printf 'Opțiune necunoscută: %s\n' "$1" >&2
  usage >&2
  exit 2
}

# Opțiunile comune: proiectul Compose, fișierul .env și fișiere Compose suplimentare (de exemplu pentru probe locale).
# Întoarce 0 dacă a consumat opțiunea (și câte argumente: variabila SHIFT_BY).
common_option() {
  SHIFT_BY=0
  case "$1" in
    --project)
      [ $# -ge 2 ] || fail "$1 cere o valoare"
      PROJECT="$2"
      SHIFT_BY=2
      ;;
    --env-file)
      [ $# -ge 2 ] || fail "$1 cere o valoare"
      ENV_FILE="$2"
      SHIFT_BY=2
      ;;
    --compose-file)
      [ $# -ge 2 ] || fail "$1 cere o valoare"
      COMPOSE_FILES+=("$2")
      SHIFT_BY=2
      ;;
    *) return 1 ;;
  esac
}

# Prefixul etichetelor imaginilor (Faza 19): numele proiectului, în litere mici; imaginile sunt «<prefix>-app:current» și
# «<prefix>-worker:current». Nu se scrie în .env: scripturile îl pun singure în mediul comenzii.
image_prefix() {
  printf '%s' "$PROJECT" | tr 'A-Z' 'a-z' | tr -c 'a-z0-9_.-' '-'
}

# O cale de pe gazdă, în forma pe care o înțelege docker.exe din Git Bash pe Windows; pe Linux rămâne la fel
host_path() {
  if command -v cygpath >/dev/null 2>&1; then
    cygpath -m "$1"
  else
    printf '%s' "$1"
  fi
}

# docker compose pe proiectul ales, din folderul pachetului; stdin și stdout trec neschimbate
compose() {
  local args=(-p "$PROJECT")
  local file
  for file in "${COMPOSE_FILES[@]}"; do args+=(-f "$(host_path "$file")"); done
  (cd "$ROOT" && ECOM_IMAGE_PREFIX="$(image_prefix)" docker compose "${args[@]}" --env-file "$(host_path "$ENV_FILE")" "$@")
}

require_docker() {
  command -v docker >/dev/null 2>&1 || fail "Docker nu e instalat. Instalează Docker Engine cu pluginul Compose (https://docs.docker.com/engine/install/)."
  docker compose version >/dev/null 2>&1 || fail "Lipsește pluginul «docker compose» (versiunea 2)."
  docker info >/dev/null 2>&1 || fail "Docker nu răspunde. Pornește serviciul Docker și verifică dacă utilizatorul tău are acces la el."
}

# tar pe gazdă: pe Windows (Git Bash) tar GNU ia «C:» din cale drept nume de gazdă fără --force-local
host_tar() {
  if tar --force-local --version >/dev/null 2>&1; then
    tar --force-local "$@"
  else
    tar "$@"
  fi
}

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | cut -d ' ' -f 1
  else
    shasum -a 256 "$1" | cut -d ' ' -f 1
  fi
}

# Anunță aplicației starea copiei zilnice programate, prin comanda internă din containerul `migrate` (nicio cale deschisă din
# internet). Fără o instalare (.env) nu are cui. Întoarce eroare dacă nu s-a putut; apelantul decide ce spune.
record_backup() {
  [ -f "$ENV_FILE" ] || return 1
  compose run --rm --no-deps -T migrate node /app/dist/cli/system-record.mjs backup "$@" </dev/null >/dev/null 2>&1
}

# Copiile în Google Drive (drive.sh, opțional): sunt pornite pe acest server?
drive_active() {
  [ -f "$ENV_FILE.drive-setari" ] && grep -qx 'activ=da' "$ENV_FILE.drive-setari"
}

# Ca record_backup, pentru starea copiilor din Google Drive
record_drive() {
  [ -f "$ENV_FILE" ] || return 1
  compose run --rm --no-deps -T migrate node /app/dist/cli/system-record.mjs drive "$@" </dev/null >/dev/null 2>&1
}

# Așteaptă până când serviciile date sunt «healthy» (cel mult ~10 minute)
wait_healthy() {
  local tries=0 ok service health
  while [ "$tries" -lt 300 ]; do
    ok=1
    # ieșirea se captează întâi (nu `compose ps | grep -q`: cursă SIGPIPE sub pipefail, vezi backup.sh)
    health="$(compose ps --format '{{.Service}}={{.Health}}' 2>/dev/null || true)"
    for service in "$@"; do
      grep -qx "$service=healthy" <<<"$health" || ok=0
    done
    [ "$ok" -eq 1 ] && return 0
    tries=$((tries + 1))
    sleep 2
  done
  return 1
}

# Încarcă imaginile dintr-o arhivă de versiune (release-pack.sh) și le marchează «current» pentru proiect. Versiunea încărcată
# rămâne în LOADED_VERSION. $2 = folderul de lucru temporar.
load_release() {
  local archive="$1" work="$2" version sum image
  [ -f "$archive" ] || fail "Arhiva de imagini nu există: $archive"
  if [ -f "$archive.sha256" ]; then
    [ "$(sha256_of "$archive")" = "$(cut -d ' ' -f 1 <"$archive.sha256")" ] || fail "Suma de control a arhivei de imagini nu se potrivește: fișierul e alterat sau incomplet. Copiază-l din nou."
  fi
  host_tar -C "$work" -xf "$archive" release.json images.tar || fail "Arhiva de imagini nu se poate citi: $archive"
  version="$(sed -n 's/^ *"version": *"\([^"]*\)",\{0,1\} *$/\1/p' "$work/release.json" | head -n 1)"
  [[ "$version" =~ ^[0-9A-Za-z.+-]{1,64}$ ]] || fail "release.json din arhivă nu are o versiune validă."
  sum="$(sed -n 's/^ *"imagesSha256": *"\([0-9a-f]\{64\}\)",\{0,1\} *$/\1/p' "$work/release.json" | head -n 1)"
  [ -n "$sum" ] && [ "$(sha256_of "$work/images.tar")" = "$sum" ] || fail "images.tar nu se potrivește cu release.json (arhivă coruptă sau incompletă)."
  docker load <"$work/images.tar" >/dev/null || fail "Imaginile nu s-au putut încărca în Docker (verifică spațiul pe disc)."
  for image in app worker; do
    docker image inspect "ecom-$image:$version" >/dev/null 2>&1 || fail "După încărcare lipsește imaginea ecom-$image:$version."
    docker tag "ecom-$image:$version" "$(image_prefix)-$image:current"
  done
  rm -f "$work/images.tar"
  LOADED_VERSION="$version"
}

# Valoarea unei variabile din fișierul .env (fără ghilimele), goală dacă lipsește
env_value() {
  grep -m 1 "^$1=" "$ENV_FILE" | cut -d '=' -f 2- || true
}
