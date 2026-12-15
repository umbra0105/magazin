# Imaginile de producție ale pachetului (Faza 18b). Două ținte, din același depozit:
#   app    = serverul Next.js (`output: standalone`): doar ce folosește aplicația la rulare;
#   worker = sursele TypeScript rulate cu tsx, ca în dezvoltare (`scripts/worker.mjs`), plus Prisma CLI: procesul de
#            fundal, migrarea de la pornire și comenzile de administrare (de ex. crearea contului Owner).
# O singură imagine pentru amândouă ar pune în serverul public sursele și uneltele de migrare.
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

FROM store AS build
# Postgres doar pentru pre-randarea de la build (vezi scripts/image-build.sh); nu ajunge în imaginile finale
RUN apt-get update \
  && apt-get install -y --no-install-recommends postgresql \
  && rm -rf /var/lib/apt/lists/*
COPY . .
RUN pnpm config set store-dir /pnpm/store && pnpm install --frozen-lockfile --offline
# Limita de heap a lui `next build`, măsurată (vezi documentația pachetului). Nu rămâne în imaginea finală.
ARG BUILD_HEAP_MB=4096
RUN NEXT_OUTPUT=standalone NODE_OPTIONS=--max-old-space-size=${BUILD_HEAP_MB} bash scripts/image-build.sh

# Dependențele worker-ului: doar pachetele de care depinde. `pnpm` instalează mereu și rădăcina, cu uneltele de teste
# și de lint; le ștergem după instalare (în imagine nu au ce căuta). `tsx` rămâne, și `prettier` (îl cere la rulare
# `@react-email/render`).
FROM store AS worker-deps
COPY tsconfig.base.json ./
COPY apps/web/package.json ./apps/web/package.json
COPY packages ./packages
RUN pnpm config set store-dir /pnpm/store \
  && pnpm install --frozen-lockfile --offline --filter "@ecom/jobs..." \
  && cd node_modules \
  && rm -rf @commitlint @eslint @playwright eslint eslint-config-next husky lint-staged turbo typescript-eslint vitest \
  && cd .pnpm \
  && rm -rf @commitlint* @eslint* @playwright* @turbo* @typescript-eslint* @vitest* eslint* husky* lint-staged* playwright* turbo@* typescript-eslint* vitest*

FROM base AS worker
ENV NODE_ENV=production
ENV TSX_TSCONFIG_PATH=/app/packages/jobs/tsconfig.run.json
COPY --from=worker-deps /app ./
RUN mkdir -p /app/storage && chown node:node /app/storage
USER node
WORKDIR /app/packages/jobs
# direct, nu prin `worker.mjs` (care folosește `spawnSync`): semnalul de oprire ajunge la worker
CMD ["node", "--import", "tsx", "src/main.ts"]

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
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=10s --start-period=30s --retries=4 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/web/server.js"]
