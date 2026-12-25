# Imaginile de producție ale pachetului (Faza 18b, fără surse din Faza 21). Două ținte, din același depozit:
#   app    = serverul Next.js (`output: standalone`): doar ce folosește aplicația la rulare;
#   worker = procesul de fundal și comenzile de administrare, împachetate în JavaScript (`scripts/package/bundle.mjs`),
#            plus Prisma CLI și migrările: rulează și migrarea de la pornire.
# O singură imagine pentru amândouă ar pune în serverul public uneltele de migrare.
ARG NODE_IMAGE=node:24.21.0-bookworm-slim@sha256:d6aa754f16b3197301076f047b5def2f02ea1dbbc2ca920407d46d7ec7f87b20

FROM ${NODE_IMAGE} AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
ENV COREPACK_HOME=/opt/corepack
ENV NEXT_TELEMETRY_DISABLED=1
# openssl: motorul de migrare Prisma
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# Pachetele din lockfile, descărcate o dată (versiunea pnpm vine din `packageManager`)
FROM base AS store
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY vendor ./vendor
RUN corepack enable && pnpm config set store-dir /pnpm/store && pnpm fetch

# Manifestele pachetelor, schema Prisma și configurația ei: instalarea (și `prisma generate`) se refac doar când ele se schimbă,
# nu la fiecare modificare de sursă
FROM store AS manifests
COPY apps/web/package.json ./apps/web/package.json
COPY packages/config/package.json ./packages/config/package.json
COPY packages/core/package.json ./packages/core/package.json
COPY packages/db/package.json ./packages/db/package.json
COPY packages/emails/package.json ./packages/emails/package.json
COPY packages/extensions/package.json ./packages/extensions/package.json
COPY packages/integrations/package.json ./packages/integrations/package.json
COPY packages/jobs/package.json ./packages/jobs/package.json
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/ui/package.json ./packages/ui/package.json
COPY packages/db/prisma/schema.prisma ./packages/db/prisma/schema.prisma
COPY packages/db/prisma.config.ts ./packages/db/prisma.config.ts

FROM manifests AS build
# Postgres doar pentru pre-randarea de la build (vezi scripts/image-build.sh); nu ajunge în imaginile finale
RUN apt-get update \
  && apt-get install -y --no-install-recommends postgresql \
  && rm -rf /var/lib/apt/lists/*
RUN pnpm config set store-dir /pnpm/store && pnpm install --frozen-lockfile --offline
COPY . .
# Limita de heap a lui `next build`, măsurată (vezi documentația pachetului). Nu rămâne în imaginea finală.
ARG BUILD_HEAP_MB=2560
# câte procese de generare a paginilor (fiecare cere memorie); recomandat 6 GB pentru Docker, cu 4 GB încape la limită
ARG NEXT_BUILD_CPUS=1
RUN NEXT_OUTPUT=standalone NEXT_BUILD_LOW_MEMORY=1 NEXT_BUILD_CPUS=${NEXT_BUILD_CPUS} NODE_OPTIONS=--max-old-space-size=${BUILD_HEAP_MB} bash scripts/image-build.sh

# Codul worker-ului și al comenzilor, compilat într-un singur loc (esbuild); sursele rămân în etapa aceasta
FROM manifests AS bundle
RUN pnpm config set store-dir /pnpm/store && pnpm install --frozen-lockfile --offline
COPY tsconfig.base.json ./
COPY packages ./packages
COPY scripts/package/bundle.mjs ./scripts/package/bundle.mjs
COPY scripts/generate-integrity-manifest.mjs ./scripts/generate-integrity-manifest.mjs
RUN node scripts/package/bundle.mjs --out /app/dist

# Dependențele worker-ului: doar pachetele de care depinde, într-un `node_modules` plat (bundle-ul le caută din /app/dist).
# `pnpm` instalează mereu și rădăcina, cu uneltele de teste, de lint și de build; le ștergem după instalare. `prettier`
# rămâne (îl cere la rulare `@react-email/render`); legăturile spre pachetele proiectului (`@ecom/*`) se șterg.
FROM manifests AS worker-deps
RUN pnpm config set store-dir /pnpm/store \
  && pnpm install --frozen-lockfile --offline --config.node-linker=hoisted --filter "@ecom/jobs..." \
  && cd node_modules \
  && rm -rf @ecom @commitlint @eslint @next @playwright next eslint eslint-* husky lint-staged turbo @turbo tsx esbuild @esbuild typescript typescript-eslint @typescript-eslint vitest @vitest vite rolldown @rolldown playwright playwright-core \
  && rm -rf .bin/tsx .bin/tsc .bin/eslint .bin/vitest

FROM base AS worker
ENV NODE_ENV=production
COPY --from=worker-deps /app/node_modules ./node_modules
COPY --from=bundle /app/dist ./dist
COPY --from=bundle /app/scripts/generate-integrity-manifest.mjs /tmp/generate-integrity-manifest.mjs
COPY --from=bundle /app/packages/config/src/version.ts /tmp/version.ts
# dovada că bundle-ul își găsește dependențele, apoi manifestul de integritate (și versiunea, citită de `release-pack.sh`)
RUN node dist/check-externals.mjs \
  && node /tmp/generate-integrity-manifest.mjs --root /app --roots dist \
       --version "$(sed -n 's/.*APP_VERSION = "\(.*\)";.*/\1/p' /tmp/version.ts)" --out /app/integrity.json \
  && rm /tmp/generate-integrity-manifest.mjs /tmp/version.ts \
  && mkdir -p /app/storage && chown node:node /app/storage
USER node
# direct, fără proces intermediar: semnalul de oprire ajunge la worker
CMD ["node", "dist/worker.mjs"]

FROM base AS app
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
COPY --from=build /app/apps/web/.next/standalone ./
# Next scrie în `.next` paginile regenerate și cache-ul de imagini
COPY --from=build --chown=node:node /app/apps/web/.next/standalone/apps/web/.next ./apps/web/.next
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
RUN mkdir -p /app/storage /app/apps/web/.next/cache \
  && chown node:node /app/storage /app/apps/web/.next /app/apps/web/.next/cache
# Jurnalul de modificări (îl citește ecranul «Actualizări») și manifestul de integritate al fișierelor de cod (Faza 19): sume
# SHA-256 generate AICI, pe structura finală a imaginii. Verificarea de la rulare doar AVERTIZEAZĂ; excluse: storage/, .env
COPY --from=build /app/CHANGELOG.md ./CHANGELOG.md
COPY --from=build /app/scripts/generate-integrity-manifest.mjs /tmp/generate-integrity-manifest.mjs
COPY --from=build /app/packages/config/src/version.ts /tmp/version.ts
RUN node /tmp/generate-integrity-manifest.mjs --root /app \
    --version "$(sed -n 's/.*APP_VERSION = "\(.*\)";.*/\1/p' /tmp/version.ts)" --out /app/integrity.json \
  && rm /tmp/generate-integrity-manifest.mjs /tmp/version.ts
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=10s --start-period=30s --retries=4 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/web/server.js"]
