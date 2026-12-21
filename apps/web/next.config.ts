import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import { adminPrivateHeaders } from "./src/lib/admin-headers";
import { legacyAdminRedirects } from "./src/lib/admin-redirects";
import { pageExtensionsFor } from "./src/lib/page-extensions";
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
  experimental: {
    // Cu middleware, Next păstrează în memorie corpul cererii și îl TRUNCHIAZĂ la limită în tăcere, ÎNAINTE de orice
    // verificare. Rutele de încărcare (până la 50 MB) sunt scoase din middleware (`matcher`), iar restul au nevoie
    // doar de JSON și formulare mici: limita rămâne mică, ca niciun anonim să nu poată hrăni o rută cu corpuri mari.
    middlewareClientMaxBodySize: "2mb",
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
});
