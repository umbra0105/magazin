#!/usr/bin/env bash
# Împachetează imaginile deja construite într-o arhivă de versiune pentru `scripts/update.sh` (Faza 19). NU construiește imagini:
# construirea o faci tu, pe o mașină cu destulă memorie (docs/package/BUILD-MEMORIE.md), cu `docker compose build app worker`.
# Arhiva conține: release.json, images.tar (docker save), SHA256SUMS și CHANGELOG.md. Se copiază pe server (scp) și se dă la update.sh.
set -euo pipefail
# shellcheck source=lib/package-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/package-common.sh"
# shellcheck source=lib/semver.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/semver.sh"

usage() {
  cat <<'TEXT'
Folosire: scripts/release-pack.sh [opțiuni]

  --version VERSIUNE   versiunea din arhivă; implicit cea din packages/config/src/version.ts (trebuie să fie aceeași)
  --out DIR            unde se scrie arhiva (implicit ./releases)
  --notes TEXT         o frază scurtă, afișată în «Sistem» → «Actualizări» ca notă a versiunii disponibile (opțional)
  --project NUME       proiectul Compose ale cărui imagini «current» se împachetează (implicit «ecom»)
  --env-file CALE      fișierul .env (nefolosit aici; acceptat ca la celelalte scripturi)
  --compose-file CALE  acceptat ca la celelalte scripturi
  --help               acest mesaj

Imaginile «<proiect>-app:current» și «<proiect>-worker:current» trebuie să existe (docker compose build app worker). Versiunea din
arhivă trebuie să fie și cea din cod ȘI din imagini (se verifică); jurnalul de modificări trebuie să aibă o secțiune pentru ea.
TEXT
}

VERSION=""
OUT="$ROOT/releases"
NOTES=""
while [ $# -gt 0 ]; do
  if common_option "$@"; then
    shift "$SHIFT_BY"
    continue
  fi
  case "$1" in
    --version)
      [ $# -ge 2 ] || fail "--version cere o valoare"
      VERSION="$2"
      shift 2
      ;;
    --out)
      [ $# -ge 2 ] || fail "--out cere o valoare"
      OUT="$2"
      shift 2
      ;;
    --notes)
      [ $# -ge 2 ] || fail "--notes cere o valoare"
      NOTES="$2"
      shift 2
      ;;
    --help | -h)
      usage
      exit 0
      ;;
    *) unknown_option "$1" ;;
  esac
done

SOURCE_VERSION="$(sed -n 's/.*APP_VERSION = "\([^"]*\)";.*/\1/p' "$ROOT/packages/config/src/version.ts" | head -n 1)"
semver_valid "$SOURCE_VERSION" || fail "Versiunea din packages/config/src/version.ts nu e validă: «${SOURCE_VERSION:0:40}»."
[ -n "$VERSION" ] || VERSION="$SOURCE_VERSION"
semver_valid "$VERSION" || fail "Versiunea «${VERSION:0:40}» nu e o versiune semantică validă (de exemplu 0.2.0)."
[ "$VERSION" = "$SOURCE_VERSION" ] || fail "Versiunea cerută ($VERSION) diferă de cea din cod ($SOURCE_VERSION): imaginile construite din acest cod au versiunea $SOURCE_VERSION."
grep -q "^## \[\{0,1\}$VERSION\]\{0,1\}" "$ROOT/CHANGELOG.md" || fail "CHANGELOG.md nu are o secțiune pentru versiunea $VERSION. Scrie-o înainte de a împacheta."
[[ "$NOTES" != *'"'* && "$NOTES" != *\\* ]] || fail "--notes nu poate conține ghilimele sau bară inversă."

require_docker
PREFIX="$(image_prefix)"
for image in "$PREFIX-app:current" "$PREFIX-worker:current"; do
  docker image inspect "$image" >/dev/null 2>&1 || fail "Lipsește imaginea $image. Construiește-o întâi: docker compose -p $PROJECT -f docker/docker-compose.prod.yml --env-file docker/.env build app worker (vezi docs/package/BUILD-MEMORIE.md)."
done

# versiunea din imagini: worker-ul are sursa; aplicația are manifestul de integritate generat la construire
WORKER_VERSION="$(docker run --rm --entrypoint cat "$PREFIX-worker:current" /app/packages/config/src/version.ts 2>/dev/null | sed -n 's/.*APP_VERSION = "\([^"]*\)";.*/\1/p' | head -n 1)"
APP_IMAGE_VERSION="$(docker run --rm --entrypoint cat "$PREFIX-app:current" /app/integrity.json 2>/dev/null | sed -n 's/^ *"appVersion": *"\([^"]*\)",\{0,1\} *$/\1/p' | head -n 1)"
[ "$WORKER_VERSION" = "$VERSION" ] || fail "Imaginea worker-ului are versiunea «${WORKER_VERSION:-necunoscută}», nu $VERSION. Reconstruiește imaginile din codul curent."
[ "$APP_IMAGE_VERSION" = "$VERSION" ] || fail "Imaginea aplicației are versiunea «${APP_IMAGE_VERSION:-necunoscută}», nu $VERSION. Reconstruiește imaginile din codul curent."

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$OUT"
docker tag "$PREFIX-app:current" "ecom-app:$VERSION"
docker tag "$PREFIX-worker:current" "ecom-worker:$VERSION"
info "Export imaginile (poate dura și cere spațiu pe disc)..."
docker save "ecom-app:$VERSION" "ecom-worker:$VERSION" -o "$WORK/images.tar"
[ -s "$WORK/images.tar" ] || fail "docker save nu a produs imaginile."
IMAGES_SHA="$(sha256_of "$WORK/images.tar")"
{
  printf '{\n'
  printf '  "format": 1,\n'
  printf '  "version": "%s",\n' "$VERSION"
  printf '  "createdAt": "%s",\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  printf '  "appImage": "ecom-app:%s",\n' "$VERSION"
  printf '  "workerImage": "ecom-worker:%s",\n' "$VERSION"
  printf '  "notes": "%s",\n' "$NOTES"
  printf '  "imagesSha256": "%s"\n' "$IMAGES_SHA"
  printf '}\n'
} >"$WORK/release.json"
printf '%s  images.tar\n%s  release.json\n' "$IMAGES_SHA" "$(sha256_of "$WORK/release.json")" >"$WORK/SHA256SUMS"
cp "$ROOT/CHANGELOG.md" "$WORK/CHANGELOG.md"

ARCHIVE="$OUT/ecom-release-$VERSION.tar.gz"
host_tar -C "$WORK" -czf "$ARCHIVE" release.json images.tar SHA256SUMS CHANGELOG.md
printf '%s  %s\n' "$(sha256_of "$ARCHIVE")" "$(basename "$ARCHIVE")" >"$ARCHIVE.sha256"
info "Arhivă gata: $ARCHIVE"
info "Suma de control: $ARCHIVE.sha256 (copiaz-o lângă arhivă)"
info "Pe server: ./scripts/update.sh --archive $(basename "$ARCHIVE") --dry-run, apoi fără --dry-run."
