#!/usr/bin/env bash
# Instalarea pachetului de producție pe un server cu Docker: generează secretele LOCAL, scrie docker/.env, încarcă imaginile
# din folderul pachetului (images/; în depozit, fără arhivă, le construiește), pornește stiva (baza de date, Redis, aplicația, worker-ul și, implicit, Caddy), rulează migrările și seed-ul și
# setează `auth.trustedProxyHops = 1`. Contul Owner și datele magazinului le faci în asistentul din browser, la /install, cu
# codul de instalare afișat la sfârșit.
set -euo pipefail
# shellcheck source=lib/package-common.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/package-common.sh"

usage() {
  cat <<'TEXT'
Folosire: scripts/install.sh [opțiuni]

  --domain DOMENIU[:PORT]  domeniul magazinului, fără https:// și fără / (de exemplu magazin.exemplu.ro)
  --email ADRESA           adresa pentru avizele Let's Encrypt (opțional)
  --no-www                 nu redirecționa «www.DOMENIU» la domeniu (implicit se face doar la domeniul principal)
  --www                    redirecționează «www.DOMENIU» și când domeniul e un subdomeniu
  --no-caddy               fără Caddy din pachet: aplicația o preia proxy-ul unui panou (de exemplu Coolify)
  --local-certs            certificate interne Caddy, doar pentru probe locale (nu Let's Encrypt)
  --project NUME           numele proiectului Compose (implicit «ecom»)
  --env-file CALE          fișierul .env (implicit docker/.env)
  --compose-file CALE      un fișier Compose în plus (probe locale); se poate repeta
  --skip-build             nu construiește și nu încarcă imaginile: le folosește pe cele deja existente
  --images FIȘIER          arhiva cu imaginile (implicit images/ecom-release-<versiune>.tar.gz din folderul pachetului)
  --no-schedule            nu programează copia de siguranță zilnică
  --with-owner             creează contul Owner aici, în terminal (asistentul /install nu se mai deschide după aceea)
  --skip-owner             fără efect: păstrat pentru comenzile vechi (contul nu se mai cere implicit)
  --write-env-only         doar scrie fișierul .env cu secretele generate și iese (de exemplu pentru un panou)
  --check-only             doar validează domeniul și arată APP_URL, apoi iese
  --help                   acest mesaj

Secretele (APP_KEY, parolele bazei de date și ale Redis) se generează pe acest server, nu se afișează și nu pleacă nicăieri.
APP_KEY NU se pierde: fără ea, credențialele criptate din bază devin ilizibile. Copiaz-o din .env într-un manager de parole.
Excepție: codul de instalare (INSTALL_CODE) se afișează o dată, ca să îl introduci în asistentul /install.
TEXT
}

DOMAIN=""
EMAIL=""
CADDY=1
LOCAL_CERTS=0
WITH_OWNER=0
SKIP_BUILD=0
WRITE_ENV_ONLY=0
CHECK_ONLY=0
IMAGES=""
SCHEDULE=1
WWW=""

while [ $# -gt 0 ]; do
  if common_option "$@"; then
    shift "$SHIFT_BY"
    continue
  fi
  case "$1" in
    --domain)
      [ $# -ge 2 ] || fail "--domain cere o valoare"
      DOMAIN="$2"
      shift 2
      ;;
    --email)
      [ $# -ge 2 ] || fail "--email cere o valoare"
      EMAIL="$2"
      shift 2
      ;;
    --no-caddy) CADDY=0; shift ;;
    --www) WWW=1; shift ;;
    --no-www) WWW=0; shift ;;
    --local-certs) LOCAL_CERTS=1; shift ;;
    --with-owner) WITH_OWNER=1; shift ;;
    --skip-owner) shift ;;
    --skip-build) SKIP_BUILD=1; shift ;;
    --images)
      [ $# -ge 2 ] || fail "--images cere o valoare"
      IMAGES="$2"
      shift 2
      ;;
    --no-schedule) SCHEDULE=0; shift ;;
    --write-env-only) WRITE_ENV_ONLY=1; shift ;;
    --check-only) CHECK_ONLY=1; shift ;;
    --help | -h)
      usage
      exit 0
      ;;
    *) unknown_option "$1" ;;
  esac
done

# APP_URL trebuie să fie URL-ul public real, cu https:// și fără slash final; altfel autentificarea dă INVALID_ORIGIN.
validate_domain() {
  local domain="$1" port=""
  local hint="Scrie doar domeniul, cu litere mici, fără https:// și fără / (de exemplu magazin.exemplu.ro sau magazin.exemplu.ro:8443)."
  [ -n "$domain" ] || fail "Lipsește domeniul. $hint"
  if [[ "$domain" == *://* || "$domain" == */* ]]; then
    fail "«$domain» nu e doar un domeniu. $hint"
  fi
  if [[ "$domain" == *:* ]]; then
    port="${domain##*:}"
    [[ "$port" =~ ^[0-9]{1,5}$ ]] && [ "$port" -ge 1 ] && [ "$port" -le 65535 ] || fail "Portul din domeniu nu e valid («$domain»). $hint"
    domain="${domain%:*}"
  fi
  if [[ "$domain" =~ ^[0-9.]+$ ]]; then
    fail "Folosește un domeniu, nu o adresă IP («$domain»): certificatul și autentificarea au nevoie de un nume. $hint"
  fi
  [[ "$domain" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] || fail "Domeniul «$1» nu e valid. $hint"
}

# Domeniul principal (exemplu.ro, exemplu.com.ro) primește și «www»; un subdomeniu (magazin.exemplu.ro) nu are «www» al lui,
# iar un certificat pentru un nume care nu există ar fi cerut degeaba.
is_apex() {
  local labels=()
  IFS=. read -ra labels <<<"${1%:*}"
  [ "${#labels[@]}" -eq 2 ] && return 0
  [ "${#labels[@]}" -eq 3 ] || return 1
  case "${labels[1]}.${labels[2]}" in
    com.ro | org.ro | net.ro | tm.ro | nt.ro | nom.ro | info.ro | rec.ro | arts.ro | firm.ro | store.ro | www.ro) return 0 ;;
    co.uk | org.uk | me.uk | com.au | co.at | com.tr | com.pl | co.nz) return 0 ;;
  esac
  return 1
}

validate_domain "$DOMAIN"
APP_URL="https://$DOMAIN"
if [[ "$DOMAIN" == www.* ]] && [ "$WWW" != "0" ]; then
  fail "Scrie domeniul fără «www.» (de exemplu exemplu.ro): «www» se redirecționează singur la domeniu. Dacă vrei magazinul chiar pe «$DOMAIN», adaugă --no-www."
fi
if [ -z "$WWW" ]; then
  if is_apex "$DOMAIN"; then WWW=1; else WWW=0; fi
fi
WWW_ADDRESS=""
[ "$WWW" -eq 0 ] || [ "$CADDY" -eq 0 ] || WWW_ADDRESS="www.$DOMAIN"
if [ -n "$EMAIL" ] && ! [[ "$EMAIL" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]]; then
  fail "Adresa de email pentru Let's Encrypt nu e validă («$EMAIL»)."
fi
if [ "$CHECK_ONLY" -eq 1 ]; then
  info "APP_URL=$APP_URL"
  exit 0
fi

show_install_code() {
  local code
  code="$(sed -n 's/^INSTALL_CODE=//p' "$ENV_FILE")"
  info "Codul de instalare (îl introduci în pasul 1 al asistentului; după instalare poți șterge linia din $ENV_FILE):"
  info "  $code"
}

write_env() {
  [ ! -e "$ENV_FILE" ] || fail "Fișierul $ENV_FILE există deja; nu îl suprascriu (APP_KEY din el nu are voie să se piardă). Șterge-l tu doar dacă ești sigur că instalarea e goală."
  command -v openssl >/dev/null 2>&1 || fail "Lipsește openssl, necesar pentru generarea secretelor."
  local global="" profiles=""
  [ "$CADDY" -eq 1 ] && profiles="caddy"
  if [ "$LOCAL_CERTS" -eq 1 ]; then
    global="local_certs"
  elif [ -n "$EMAIL" ]; then
    global="email $EMAIL"
  fi
  local APP_KEY POSTGRES_PASSWORD APP_DB_PASSWORD REDIS_PASSWORD INSTALL_CODE
  APP_KEY="$(openssl rand -base64 32)"
  POSTGRES_PASSWORD="$(openssl rand -hex 24)"
  APP_DB_PASSWORD="$(openssl rand -hex 24)"
  REDIS_PASSWORD="$(openssl rand -hex 24)"
  INSTALL_CODE="$(openssl rand -hex 24)"
  umask 077
  mkdir -p "$(dirname "$ENV_FILE")"
  : >"$ENV_FILE"
  printf '# Generat de scripts/install.sh. Conține secrete: nu îl comite și nu îl trimite nimănui.\n' >>"$ENV_FILE"
  printf '# APP_KEY: fără ea, credențialele criptate din bază devin ilizibile. Păstreaz-o și într-un manager de parole.\n' >>"$ENV_FILE"
  printf 'APP_URL=%s\n' "$APP_URL" >>"$ENV_FILE"
  printf 'APP_KEY=%s\n' "$APP_KEY" >>"$ENV_FILE"
  printf 'POSTGRES_PASSWORD=%s\n' "$POSTGRES_PASSWORD" >>"$ENV_FILE"
  printf 'APP_DB_PASSWORD=%s\n' "$APP_DB_PASSWORD" >>"$ENV_FILE"
  printf 'REDIS_PASSWORD=%s\n' "$REDIS_PASSWORD" >>"$ENV_FILE"
  printf 'INSTALL_CODE=%s\n' "$INSTALL_CODE" >>"$ENV_FILE"
  printf 'SENTRY_DSN=\n' >>"$ENV_FILE"
  printf 'COMPOSE_PROFILES=%s\n' "$profiles" >>"$ENV_FILE"
  printf 'SITE_ADDRESS=%s\n' "$DOMAIN" >>"$ENV_FILE"
  printf 'WWW_ADDRESS=%s\n' "$WWW_ADDRESS" >>"$ENV_FILE"
  printf 'CADDY_GLOBAL_OPTIONS=%s\n' "$global" >>"$ENV_FILE"
  chmod 600 "$ENV_FILE" 2>/dev/null || true
  info "Am scris $ENV_FILE (doar tu îl poți citi; secretele nu se afișează)."
}

# Imaginile din pachet (dacă există) sau, într-o clonă a depozitului, construite aici
package_archive() {
  local found=()
  shopt -s nullglob
  found=("$ROOT"/images/ecom-release-*.tar.gz)
  shopt -u nullglob
  [ "${#found[@]}" -le 1 ] || fail "În $ROOT/images sunt mai multe arhive de imagini. Păstrează una sau dă --images."
  printf '%s' "${found[0]:-}"
}
if [ "$WRITE_ENV_ONLY" -eq 0 ] && [ "$SKIP_BUILD" -eq 0 ]; then
  [ -n "$IMAGES" ] || IMAGES="$(package_archive)"
  if [ -n "$IMAGES" ]; then
    [ -f "$IMAGES" ] || fail "Arhiva de imagini nu există: $IMAGES"
  elif [ ! -f "$ROOT/Dockerfile" ]; then
    fail "Nu găsesc imaginile: în $ROOT/images trebuie să fie arhiva ecom-release-<versiune>.tar.gz din pachet (copiază folderul întreg)."
  fi
fi

write_env
if [ "$WRITE_ENV_ONLY" -eq 1 ]; then
  info "Copiază APP_KEY din acest fișier într-un manager de parole, separat de copiile de siguranță."
  show_install_code
  exit 0
fi

require_docker
if [ "$SKIP_BUILD" -eq 0 ] && [ -n "$IMAGES" ]; then
  info "Încarc imaginile din $IMAGES (poate dura câteva minute)..."
  WORK="$(mktemp -d)"
  trap 'rm -rf "$WORK"' EXIT
  load_release "$IMAGES" "$WORK"
  rm -rf "$WORK"
  info "Am încărcat versiunea $LOADED_VERSION."
elif [ "$SKIP_BUILD" -eq 0 ]; then
  info "Construiesc imaginile (pe un server mic poate dura și poate cere swap; vezi docs/package/BUILD-MEMORIE.md)..."
  compose build app
  compose build worker
fi
info "Pornesc stiva..."
compose up -d
wait_healthy app worker postgres redis || fail "Serviciile nu au devenit «healthy». Vezi jurnalele: docker compose -p $PROJECT logs app"

# Fără proxy de încredere, limitele pe adresă nu văd IP-ul clientului: în ambele profiluri (Caddy sau panou) e 1 proxy.
compose exec -T postgres psql -U ecom -d ecom -v ON_ERROR_STOP=1 -q -c "insert into setting (key, \"group\", value, \"updatedAt\") values ('auth.trustedProxyHops', 'auth', '1'::jsonb, now()) on conflict (key) do update set value = excluded.value, \"updatedAt\" = now()"
compose exec -T redis redis-cli del ecom:settings:v1 >/dev/null
info "Am setat auth.trustedProxyHops = 1 (adresa clientului se citește din antetul pus de proxy)."

if [ "$WITH_OWNER" -eq 1 ]; then
  if [ -t 0 ]; then
    info "Creez contul Owner. Scrie emailul, numele și parola când ți se cer (parola nu se vede)."
    compose run --rm migrate node /app/dist/cli/admin-create.mjs || info "Contul Owner nu s-a creat (există deja unul?). Îl poți crea oricând cu aceeași comandă."
  else
    info "Nu e un terminal interactiv: creează contul Owner cu comanda de mai jos, într-un terminal:"
    info "  docker compose -p $PROJECT -f docker/docker-compose.prod.yml --env-file $ENV_FILE run --rm migrate node /app/dist/cli/admin-create.mjs"
  fi
fi

if [ "$SCHEDULE" -eq 1 ]; then
  bash "$ROOT/scripts/schedule-backups.sh" --project "$PROJECT" --env-file "$ENV_FILE" || info "Atenție: copia zilnică nu s-a programat. Rulează mai târziu: ./scripts/schedule-backups.sh"
fi

info ""
info "Gata. Magazinul: $APP_URL   Administrare: $APP_URL/autentificare"
if [ -n "$WWW_ADDRESS" ]; then
  info "«$WWW_ADDRESS» trimite singur la $APP_URL (are nevoie de înregistrarea DNS pentru «www»; vezi instrucțiunile)."
fi
if [ "$WITH_OWNER" -eq 0 ]; then
  info "Configurează magazinul în asistentul din browser: $APP_URL/install"
fi
info "IMPORTANT: copiază APP_KEY din $ENV_FILE într-un manager de parole. Fără ea, credențialele de plăți, curieri și facturare"
info "salvate în bază nu mai pot fi citite nici dintr-o copie de siguranță."
show_install_code
