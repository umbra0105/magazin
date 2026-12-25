#!/usr/bin/env bash
# DOAR PENTRU DEZVOLTARE (Faza 19): probă REALĂ de actualizare între două versiuni de imagine, pe stiva de probă `ecom-update-probe`
# (porturi proprii, fără Caddy). Numele `dev-*` o ține în afara imaginilor. NU atinge dev serverul, baza `ecom` sau alte proiecte
# Compose: orice comandă se aplică DOAR proiectului `ecom-update-probe`.
#
# Construirea imaginilor cere ~6–7 GB de memorie pentru Docker (vezi docs/VERIFICARI.md, «Faza 19»): o faci tu, cu limita ridicată
# temporar. Scriptul nu schimbă `.wslconfig` și nu construiește nimic fără comanda `build`.
#
# Comenzi (în ordinea probei):
#   bump VERSIUNE [--failing-migration]   pune VERSIUNE în packages/config/src/version.ts, adaugă o secțiune în CHANGELOG.md și,
#                                         cu --failing-migration, o migrare de PROBĂ care pică pe o bază cu date
#   build                                 construiește imaginile proiectului de probă din arborele curent (app + worker); dacă stiva e deja
#                                         instalată, păstrează întâi imaginile instalate (eticheta «installed»), ca `update.sh` să le poată marca «rollback»
#   pack                                  împachetează imaginile construite într-o arhivă în local-data/update-probe/releases și pune
#                                         la loc eticheta «current» a versiunii INSTALATE (altfel update.sh ar vedea deja versiunea nouă)
#   install                               pornește stiva de probă din imaginile construite (fără Caddy), pe portul 8080
#   seed                                  adaugă o dată-martor în baza de probă (și arată câte există)
#   verify                                arată versiunea de la /api/health, martorul și versiunea din bază
#   update ARHIVĂ [opțiuni update.sh]     rulează scripts/update.sh pe stiva de probă
#   restore-tree                          readuce version.ts și CHANGELOG.md și șterge migrarea de probă din arborele de lucru
#   down                                  șterge DOAR stiva de probă (containere, volume, imagini ecom-update-probe-*)
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROJECT="ecom-update-probe"
DIR="$ROOT/local-data/update-probe"
ENV_FILE="$DIR/probe.env"
COMPOSE=(-f docker/docker-compose.prod.yml -f docker/docker-compose.probe.yml)
MIGRATION="$ROOT/packages/db/prisma/migrations/99999999999999_probe_failing/migration.sql"

fail() { printf 'Eroare: %s\n' "$*" >&2; exit 1; }
info() { printf '%s\n' "$*"; }
compose() { (cd "$ROOT" && ECOM_IMAGE_PREFIX="$PROJECT" docker compose -p "$PROJECT" "${COMPOSE[@]}" --env-file "$ENV_FILE" "$@"); }

cmd="${1:-}"
[ $# -eq 0 ] || shift
case "$cmd" in
  bump)
    version="${1:-}"
    [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "bump cere o versiune de forma 0.2.0"
    shift
    sed -i "s/APP_VERSION = \"[^\"]*\"/APP_VERSION = \"$version\"/" "$ROOT/packages/config/src/version.ts"
    printf '\n## [%s] - %s\n\n- Versiune de PROBĂ pentru verificarea actualizării (nu se comite).\n' "$version" "$(date -u +%Y-%m-%d)" >>"$ROOT/CHANGELOG.md"
    if [ "${1:-}" = "--failing-migration" ]; then
      mkdir -p "$(dirname "$MIGRATION")"
      printf -- '-- MIGRARE DE PROBĂ (dev-update-probe.sh): pică intenționat; nu se comite niciodată\n-- Pică doar pe o bază cu date: build-ul imaginii aplică toate migrările pe o bază goală și trebuie să treacă.\nDO $p$ BEGIN IF EXISTS (SELECT 1 FROM "user") THEN RAISE EXCEPTION USING MESSAGE = $m$migrare de proba: pica intentionat$m$; END IF; END $p$;\n' >"$MIGRATION"
      info "Am adăugat migrarea de probă care pică: $MIGRATION"
    fi
    info "Versiunea din cod: $version. După probă rulează: scripts/dev-update-probe.sh restore-tree"
    ;;
  build)
    mkdir -p "$DIR/releases"
    if [ ! -f "$ENV_FILE" ]; then
      "$ROOT/scripts/install.sh" --write-env-only --no-caddy --domain magazin.localhost --project "$PROJECT" --env-file "$ENV_FILE" >/dev/null
      sed -i 's#^APP_URL=.*#APP_URL=http://magazin.localhost:8080#' "$ENV_FILE"
      info "Am scris $ENV_FILE (secrete generate local)."
    fi
    # versiunea deja instalată (containere care rulează) rămâne cea de pe eticheta «current» până la update.sh
    for image in app worker; do
      if docker image inspect "$PROJECT-$image:current" >/dev/null 2>&1 && ! docker image inspect "$PROJECT-$image:installed" >/dev/null 2>&1; then
        docker tag "$PROJECT-$image:current" "$PROJECT-$image:installed"
      fi
    done
    compose build app worker
    ;;
  pack)
    "$ROOT/scripts/release-pack.sh" --project "$PROJECT" --env-file "$ENV_FILE" --out "$DIR/releases" "$@"
    # «current» revine la versiunea instalată; imaginile noi rămân doar în arhivă (și ca ecom-app:<versiune>)
    for image in app worker; do
      if docker image inspect "$PROJECT-$image:installed" >/dev/null 2>&1; then
        docker tag "$PROJECT-$image:installed" "$PROJECT-$image:current"
      fi
    done
    ;;
  install)
    [ -f "$ENV_FILE" ] || fail "Rulează întâi: build"
    "$ROOT/scripts/install.sh" --skip-build --no-caddy --domain magazin.localhost --project "$PROJECT" --env-file "$ENV_FILE" \
      --compose-file docker/docker-compose.probe.yml 2>&1 || true
    # install.sh scrie mereu «https://domeniu»; proba nu are Caddy și se deschide pe http, portul 8080
    sed -i 's#^APP_URL=.*#APP_URL=http://magazin.localhost:8080#' "$ENV_FILE"
    compose up -d
    # după install, versiunea instalată e cea de pe «current»: eticheta «installed» veche (dintr-o probă anterioară) se șterge
    for image in app worker; do docker rmi "$PROJECT-$image:installed" >/dev/null 2>&1 || true; done
    info "Stiva de probă: http://magazin.localhost:8080 (Owner: creează-l cu asistentul /install sau cu install.sh --with-owner)."
    ;;
  seed)
    compose exec -T postgres psql -U ecom -d ecom -v ON_ERROR_STOP=1 -q -c "insert into setting (key, \"group\", value, \"updatedAt\") values ('probe.marker', 'probe', to_jsonb('martor-'||now()::text), now()) on conflict (key) do nothing"
    compose exec -T postgres psql -U ecom -d ecom -t -A -c "select 'martor: ' || value::text from setting where key = 'probe.marker'"
    compose exec -T postgres psql -U ecom -d ecom -t -A -c "select 'comenzi: ' || count(*) from customer_order"
    ;;
  verify)
    info "Sănătate:"
    compose exec -T app node -e "fetch('http://127.0.0.1:8080/api/health').then((r) => r.text()).then(console.log)"
    compose exec -T postgres psql -U ecom -d ecom -t -A -c "select 'martor: ' || coalesce((select value::text from setting where key = 'probe.marker'), 'LIPSEȘTE')"
    compose exec -T postgres psql -U ecom -d ecom -t -A -c "select 'versiune în bază: ' || coalesce((select value::text from setting where key = 'system.appVersion'), 'nesetată')"
    compose exec -T postgres psql -U ecom -d ecom -t -A -c "select 'comenzi: ' || count(*) from customer_order"
    compose images 2>/dev/null || true
    ;;
  update)
    archive="${1:-}"
    [ -f "$archive" ] || fail "update cere calea unei arhive (ecom-release-<versiune>.tar.gz)"
    shift
    status=0
    "$ROOT/scripts/update.sh" --archive "$archive" --project "$PROJECT" --env-file "$ENV_FILE" \
      --compose-file docker/docker-compose.probe.yml --backup-dir "$DIR/backups" "$@" || status=$?
    # după orice rezultat, versiunea instalată e cea de pe «current»: eticheta «installed» se reia la următoarea construire
    for image in app worker; do docker rmi "$PROJECT-$image:installed" >/dev/null 2>&1 || true; done
    exit "$status"
    ;;
  restore-tree)
    (cd "$ROOT" && git checkout -- packages/config/src/version.ts CHANGELOG.md)
    rm -rf "$(dirname "$MIGRATION")"
    info "Arborele de lucru e readus (version.ts, CHANGELOG.md, migrarea de probă ștearsă)."
    ;;
  down)
    [ -f "$ENV_FILE" ] || fail "Nu există $ENV_FILE: nu am ce șterge."
    compose down --volumes --remove-orphans
    for image in app worker; do
      for tag in current rollback installed; do docker rmi "$PROJECT-$image:$tag" >/dev/null 2>&1 || true; done
    done
    info "Stiva de probă $PROJECT e ștearsă (imaginile ecom-app:<versiune> și ecom-worker:<versiune> le ștergi cu docker rmi, vezi ghidul)."
    ;;
  *)
    sed -n '2,25p' "${BASH_SOURCE[0]}"
    exit 2
    ;;
esac
