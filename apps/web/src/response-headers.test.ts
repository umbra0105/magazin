import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { STATIC_SECURITY_HEADERS, emptyCspSources } from "@ecom/shared/security-headers";
import { config as middlewareConfig, createMiddleware } from "./middleware";

/**
 * Antetele pe clase de rute (Faza 20b, tabelul din `docs/SECURITATE-ANTETE.md`): testul pică dacă o clasă își pierde antetele.
 * Fără adresă publică și fără valori ghicite: se verifică ce pun `next.config.ts` și middleware-ul, nu ce răspunde o instalare.
 * Politica de conținut în detaliu e în `apps/web/src/middleware-security.test.ts` și `csp-routes.test.ts`.
 */
const root = fileURLToPath(new URL("../../..", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");

async function nextConfig() {
  const loaded = (await import("../next.config")) as {
    default: {
      poweredByHeader?: boolean;
      headers?: () => Promise<{ source: string; headers: { key: string; value: string }[] }[]>;
    };
  };
  return loaded.default;
}

describe("antete pe orice răspuns (next.config.ts)", () => {
  it("fără `X-Powered-By`", async () => {
    expect((await nextConfig()).poweredByHeader).toBe(false);
  });

  it("antetele fixe acoperă toate rutele, inclusiv fișierele statice", async () => {
    const rules = await (await nextConfig()).headers?.();
    const all = rules?.find((rule) => rule.source === "/:path*");
    expect(all?.headers).toEqual([...STATIC_SECURITY_HEADERS]);
    expect(all?.headers.map((header) => header.key).sort()).toEqual([
      "Permissions-Policy",
      "Referrer-Policy",
      "X-Content-Type-Options",
      "X-Frame-Options",
    ]);
  });

  it("zona de admin: fără cache și fără indexare, pagini și API", async () => {
    const rules = (await (await nextConfig()).headers?.()) ?? [];
    for (const source of ["/admin", "/admin/:path*", "/api/admin/:path*"]) {
      const headers = rules.find((rule) => rule.source === source)?.headers ?? [];
      expect(headers.find((h) => h.key === "Cache-Control")?.value).toContain("no-store");
      expect(headers.find((h) => h.key === "X-Robots-Tag")?.value).toContain("noindex");
    }
  });
});

describe("antete pe pagini (middleware)", () => {
  const middleware = createMiddleware({
    isInMaintenance: () => Promise.resolve(false),
    securityPolicy: () => Promise.resolve({ sources: emptyCspSources(), hsts: "max-age=15552000" }),
  });
  const run = (path: string, cookie?: string) =>
    middleware(
      new NextRequest(`https://magazin.test${path}`, cookie ? { headers: { cookie } } : undefined),
    );
  const SESSION = "__Secure-better-auth.session_token=x";

  it.each([
    ["din cache: acasă", "/", false],
    ["din cache: produs", "/produs/ceva", false],
    ["dinamică: listă", "/magazin", true],
    ["privată: coș", "/cos", true],
    ["privată: checkout", "/checkout", true],
    ["privată: cont", "/cont", true],
    ["admin", "/admin", true],
  ])("pagină %s: politică de conținut și HSTS", async (_label, path, nonce) => {
    const response = await run(path, SESSION);
    const policy = response.headers.get("content-security-policy") ?? "";
    expect(policy).toContain("frame-ancestors 'self'");
    expect(policy).toContain("object-src 'none'");
    expect(policy.includes("'nonce-")).toBe(nonce);
    expect(response.headers.get("strict-transport-security")).toBe("max-age=15552000");
  });

  it.each(["/cont", "/admin", "/api/admin/order-exports"])(
    "fără sesiune, răspunsul pentru %s nu intră în cache partajat",
    async (path) => {
      expect((await run(path)).headers.get("cache-control")).toBe("private, no-store");
    },
  );

  it("rutele API nu primesc politică de conținut de pagină", async () => {
    expect((await run("/api/health")).headers.get("content-security-policy")).toBeNull();
  });

  it("middleware-ul cuprinde fiecare clasă de pagini; sar doar fișierele statice și rutele de încărcare", () => {
    const source = middlewareConfig.matcher[0] ?? "";
    const matcher = new RegExp(`^${source}$`);
    for (const path of ["/", "/produs/x", "/cos", "/checkout", "/cont", "/admin", "/api/health"]) {
      expect(matcher.test(path), path).toBe(true);
    }
    for (const path of ["/_next/static/a.js", "/api/media", "/api/admin/product-imports"]) {
      expect(matcher.test(path), path).toBe(false);
    }
  });
});

/** Toate fișierele `.ts`/`.tsx` de sub un director, fără teste. */
function sources(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe("rutele private și CORS", () => {
  /** Rutele care întorc date ale unui client sau acces la un fișier: răspunsul reușit nu se păstrează în cache. */
  const PRIVATE_ROUTES = [
    "apps/web/src/app/api/account/export/route.ts",
    "apps/web/src/app/api/account/invoices/[id]/route.ts",
    "apps/web/src/app/api/account/wishlist-state/route.ts",
    "apps/web/src/app/api/cont/digital/acces/route.ts",
    "apps/web/src/app/api/digital/previzualizare/[assetId]/route.ts",
    "apps/web/src/app/(storefront)/descarca/[id]/route.ts",
  ];

  it.each(PRIVATE_ROUTES)("%s trimite `no-store`", (path) => {
    expect(read(path)).toMatch(/["']cache-control["']:\s*["'](private, )?no-store["']/i);
  });

  it("orice rută nouă din zona de cont intră în lista de mai sus", () => {
    const found = sources("apps/web/src/app/api/account")
      .concat(sources("apps/web/src/app/api/cont"))
      .filter((path) => path.endsWith("/route.ts"));
    for (const path of found) expect(PRIVATE_ROUTES).toContain(path);
  });

  it("aplicația nu deschide CORS (`Access-Control-Allow-*`)", () => {
    const offenders = sources("apps/web/src")
      .concat("apps/web/next.config.ts")
      .filter((path) => /access-control-allow-/i.test(read(path)))
      .map((path) => relative(".", path));
    expect(offenders).toEqual([]);
  });

  it.each(["apps/web/src/lib/cart.ts", "apps/web/src/lib/checkout.ts"])(
    "cookie-urile din %s: HttpOnly, SameSite=Lax și Secure pe https",
    (path) => {
      const text = read(path);
      expect(text).toContain("httpOnly: true");
      expect(text).toContain('sameSite: "lax"');
      expect(text).toContain('secure: new URL(loadEnv().APP_URL).protocol === "https:"');
    },
  );
});
