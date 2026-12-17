#!/usr/bin/env bash
# Funcții comune ale scripturilor pachetului (install.sh, backup.sh, restore.sh); se încarcă cu `source`.
set -euo pipefail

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

# folderul extensiilor clientului, pe gazdă (montat doar-citire în aplicație și în worker; nu se atinge la actualizare)
extensions_dir() {
  printf '%s' "${ECOM_EXTENSIONS_DIR:-$ROOT/extensions}"
}

# docker compose pe proiectul ales, din rădăcina depozitului; stdin și stdout trec neschimbate
compose() {
  local args=(-p "$PROJECT")
  local file
  for file in "${COMPOSE_FILES[@]}"; do args+=(-f "$file"); done
  (cd "$ROOT" && ECOM_IMAGE_PREFIX="$(image_prefix)" docker compose "${args[@]}" --env-file "$ENV_FILE" "$@")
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

# Așteaptă până când serviciile date sunt «healthy» (cel mult ~10 minute)
wait_healthy() {
  local tries=0 ok service
  while [ "$tries" -lt 300 ]; do
    ok=1
    for service in "$@"; do
      compose ps --format '{{.Service}}={{.Health}}' 2>/dev/null | grep -qx "$service=healthy" || ok=0
    done
    [ "$ok" -eq 1 ] && return 0
    tries=$((tries + 1))
    sleep 2
  done
  return 1
}

# Valoarea unei variabile din fișierul .env (fără ghilimele), goală dacă lipsește
env_value() {
  grep -m 1 "^$1=" "$ENV_FILE" | cut -d '=' -f 2- || true
}
