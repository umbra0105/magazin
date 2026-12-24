#!/usr/bin/env bash
# Rulează DOAR în etapa de build a imaginii (Dockerfile). `next build` pre-randează paginile statice, iar ele citesc
# baza de date, care nu există când se construiește imaginea: pornim un Postgres de unică folosință, cu migrările și
# seed-ul de bază, construim, apoi aruncăm paginile pre-randate (serverul le face la prima cerere, din baza reală).
set -euo pipefail

PG_BIN="$(find /usr/lib/postgresql -mindepth 2 -maxdepth 2 -name bin | head -n 1)"
PG_DIR="$(mktemp -d)"
chown postgres:postgres "$PG_DIR"
su postgres -c "'$PG_BIN/initdb' --auth=trust --encoding=UTF8 -D '$PG_DIR/data' >/dev/null"
su postgres -c "'$PG_BIN/pg_ctl' -D '$PG_DIR/data' -l '$PG_DIR/log' -w \
  -o '-c listen_addresses=127.0.0.1 -c unix_socket_directories=$PG_DIR' start >/dev/null"
trap 'su postgres -c "$PG_BIN/pg_ctl -D $PG_DIR/data -m immediate stop >/dev/null"; rm -rf "$PG_DIR"' EXIT

# Valori de unică folosință, doar pentru build. Cheia e aleatorie și nu rămâne nicăieri.
APP_KEY="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("base64"))')"
export APP_KEY
export APP_URL=http://localhost:3000
export DATABASE_URL=postgresql://postgres@127.0.0.1:5432/postgres
export REDIS_URL=redis://127.0.0.1:1
export STORAGE_DRIVER=local

# Memoria build-ului, în ieșirea lui: "anon" = memoria proprie a proceselor, "total" include și cache-ul de fișiere.
(while sleep 1; do grep "^anon " /sys/fs/cgroup/memory.stat || true; done) >"$PG_DIR/anon" 2>/dev/null &
SAMPLER=$!

(cd packages/db && node node_modules/prisma/build/index.js migrate deploy >/dev/null)
node --import tsx packages/core/scripts/seed.ts >/dev/null
# fără lint (îl face CI-ul): build-ul cere mai puțină memorie
# cel mult 2 nuclee: fiecare fir de compilare în plus cere memorie (cu 12 nuclee nu încape în 4 GB, Faza 21)
CORES=()
if command -v taskset >/dev/null 2>&1 && [ "$(nproc)" -gt 2 ]; then CORES=(taskset -c 0,1); fi
(cd apps/web && "${CORES[@]}" node node_modules/next/dist/bin/next build --no-lint)

# Paginile pre-randate cu baza de unică folosință (nume de magazin și meniuri implicite, adresa de build) se aruncă,
# din copia `standalone`, pe care o primește imaginea (directorul trebuie să existe: altfel find se oprește cu eroare).
find apps/web/.next/standalone/apps/web/.next/server/app -type f \
  \( -name '*.html' -o -name '*.rsc' -o -name '*.meta' \) -print -delete
node -e 'const m = require("./apps/web/.next/prerender-manifest.json"); console.log("rute pre-randate:", Object.keys(m.routes).join(" "), "| dinamice ISR:", Object.keys(m.dynamicRoutes).join(" "))'
kill "$SAMPLER" 2>/dev/null || true
echo "memorie-build-anon-varf-octeti=$(cut -d" " -f2 "$PG_DIR/anon" | sort -n | tail -n 1)"
echo "memorie-build-total-varf-octeti=$(cat /sys/fs/cgroup/memory.peak 2>/dev/null || echo necunoscut)"
