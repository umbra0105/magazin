import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import { adminPrivateHeaders } from "./src/lib/admin-headers";
import { legacyAdminRedirects } from "./src/lib/admin-redirects";
import { pageExtensionsFor } from "./src/lib/page-extensions";
import { ReserveModuleIdZeroPlugin } from "./src/lib/webpack-reserved-module-id";
// cale relativă: configurația nu rezolvă pachetele workspace livrate ca TypeScript
import { STATIC_SECURITY_HEADERS } from "../../packages/shared/src/security-headers";

// Next citește .env doar din folderul aplicației; .env-ul proiectului e în rădăcina repo-ului.
try {
  process.loadEnvFile(new URL("../../.env", import.meta.url));
} catch {
  // Fără .env în rădăcină (ex. în Docker, variabilele vin din mediu): loadEnv() validează la boot.
}

const nextConfig: NextConfig = {
  // `standalone` se activează doar în build-ul Docker (Faza 23); pe Windows
  // generarea lui eșuează fără drepturi de symlink.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  reactStrictMode: true,
  // Fără `X-Powered-By`: nu spunem ce rulează (Faza 20b, docs/SECURITATE-ANTETE.md).
  poweredByHeader: false,
  // Harness-urile pentru teste și pagina de exemplu a componentelor (`*.e2e.tsx`) devin rute doar în dezvoltare sau cu
  // E2E_HARNESS=1 (setat de Playwright); într-un build de producție obișnuit fișierele nu sunt nici rute, nici compilate.
  pageExtensions: pageExtensionsFor({
    NODE_ENV: process.env.NODE_ENV,
    E2E_HARNESS: process.env["E2E_HARNESS"],
  }),
  // Directorul de build. Implicit `.next`; pentru probe (build/start în paralel cu un server de dev
  // pornit) se setează NEXT_DIST_DIR=.next-probe ca să nu scrie peste `.next` (vezi CLAUDE.md).
  distDir: process.env["NEXT_DIST_DIR"] || ".next",
  // Pachetele workspace sunt livrate ca TypeScript sursă.
  transpilePackages: [
    "@ecom/shared",
    "@ecom/config",
    "@ecom/core",
    "@ecom/db",
    "@ecom/integrations",
    "@ecom/ui",
    "@ecom/jobs",
    "@ecom/emails",
  ],
  // Ecranele mutate sub «Produse» (blocul 8b): adresele vechi redirecționează permanent (308), cu parametrii păstrați.
  async redirects() {
    return legacyAdminRedirects();
  },
  // Antetele de securitate fixe pe orice răspuns (Faza 18a; CSP și HSTS, care depind de configurație, le pune
  // middleware-ul). Zona de admin: niciodată în cache partajat sau de browser și niciodată indexată (`/admin`,
  // `/admin/:path*`, `/api/admin/:path*`; lista în `src/lib/admin-headers.ts`).
  async headers() {
    return [{ source: "/:path*", headers: [...STATIC_SECURITY_HEADERS] }, ...adminPrivateHeaders()];
  },
  webpack: (config: { cache: unknown; plugins: unknown[] }) => {
    // Fără el, unele construiri lasă o componentă de client în afara manifestului, iar paginile ei răspund 500.
    config.plugins.push(new ReserveModuleIdZeroPlugin());
    // La construirea imaginii (Dockerfile), fără cache-ul de compilare: e ținut în memorie și nu folosește la nimic într-o
    // construire de la zero. Cu el, `next build` nu încape pe un calculator cu 4 GB pentru Docker (Faza 21).
    if (process.env["NEXT_BUILD_LOW_MEMORY"] === "1") config.cache = false;
    return config;
  },
  experimental: {
    // Cu middleware, Next păstrează în memorie corpul cererii și îl TRUNCHIAZĂ la limită în tăcere, ÎNAINTE de orice
    // verificare. Rutele de încărcare (până la 50 MB) sunt scoase din middleware (`matcher`), iar restul au nevoie
    // doar de JSON și formulare mici: limita rămâne mică, ca niciun anonim să nu poată hrăni o rută cu corpuri mari.
    middlewareClientMaxBodySize: "2mb",
    // Aceeași limită de memorie: fiecare compilare
    // (server, edge, client) într-un proces propriu, care își eliberează memoria, și webpack în modul cu memorie puțină.
    webpackBuildWorker: true,
    webpackMemoryOptimizations: true,
    // Câte procese de generare a paginilor pornește build-ul (fiecare ocupă memorie); gol = alegerea lui Next.
    ...(Number(process.env["NEXT_BUILD_CPUS"]) >= 1
      ? { cpus: Number(process.env["NEXT_BUILD_CPUS"]) }
      : {}),
  },
  // Jurnalul de cereri al serverului de dezvoltare nu scrie adresa invitației (conține jetonul).
  logging: { incomingRequests: { ignore: [/\/admin\/invitatie\//] } },
  serverExternalPackages: ["pg", "ioredis", "pino", "bullmq", "nodemailer", "sharp"],
};

// Fără org/project/authToken: nu urcă source maps și nu contactează Sentry la build.
// DSN-ul vine la runtime din Setting, nu din config.
export default withSentryConfig(nextConfig, {
  silent: !process.env["CI"],
  telemetry: false,
  // Fără source maps (Faza 21): nu se urcă nicăieri, iar în pachet ar duce sursele întregi ale proiectului.
  sourcemaps: { disable: true },
});
