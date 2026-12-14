import { NextRequest, type NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyCspSources } from "@ecom/shared/security-headers";
import type { SecurityPolicyConfig } from "./lib/security-policy-probe";
import { createMiddleware } from "./middleware";

const config = (over: Partial<SecurityPolicyConfig> = {}): SecurityPolicyConfig => ({
  sources: { ...emptyCspSources(), img: ["https://cdn.example.test"] },
  hsts: null,
  ...over,
});

function setup(policy: SecurityPolicyConfig = config(), maintenance = false) {
  let reads = 0;
  const middleware = createMiddleware({
    isInMaintenance: async () => maintenance,
    securityPolicy: async () => {
      reads += 1;
      return policy;
    },
  });
  return { middleware, reads: () => reads };
}

const req = (path: string, headers: Record<string, string> = {}) =>
  new NextRequest(`http://localhost:3000${path}`, { headers });

const csp = (response: NextResponse): string =>
  response.headers.get("content-security-policy") ?? "";
/** Antetul pe care middleware-ul îl trimite mai departe, către randarea paginii. */
const forwarded = (response: NextResponse, name: string): string | null =>
  response.headers.get(`x-middleware-request-${name}`);
const nonceOf = (policy: string): string | null => /'nonce-([^']+)'/.exec(policy)?.[1] ?? null;

describe("middleware: politica de conținut", () => {
  // mediul se fixează: verificarea locală rulează testele cu `NODE_ENV=development` din .env, CI fără el
  beforeEach(() => vi.stubEnv("NODE_ENV", "production"));
  afterEach(() => vi.unstubAllEnvs());

  it("doar `next dev` admite unsafe-eval; nici atunci unsafe-inline pentru scripturi", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const policy = csp(await setup().middleware(req("/checkout")));
    expect(policy).toMatch(/script-src[^;]*'unsafe-eval'/);
    expect(policy).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  });

  it("pagină dinamică: politică strictă cu nonce, același în răspuns și în cererea spre randare", async () => {
    for (const path of ["/checkout", "/cos", "/autentificare", "/categorie/pompe", "/blog"]) {
      const response = await setup().middleware(req(path));
      const policy = csp(response);
      const nonce = nonceOf(policy);
      expect(nonce, path).not.toBeNull();
      expect(policy, path).toContain("default-src 'self'");
      expect(policy, path).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/);
      expect(policy, path).toContain("img-src 'self' data: blob: https://cdn.example.test");
      expect(forwarded(response, "content-security-policy"), path).toBe(policy);
      expect(forwarded(response, "x-nonce"), path).toBe(nonce);
    }
  });

  it("nonce-ul e altul la fiecare cerere și are cel puțin 128 de biți", async () => {
    const { middleware } = setup();
    const first = nonceOf(csp(await middleware(req("/checkout"))));
    const second = nonceOf(csp(await middleware(req("/checkout"))));
    expect(first).not.toBe(second);
    expect((first ?? "").length).toBeGreaterThanOrEqual(22);
  });

  it("pagină din cache (acasă, produs, CMS, 404): fără restricție de scripturi și fără nonce", async () => {
    for (const path of ["/", "/produs/pompa", "/despre-noi", "/a/b/c"]) {
      const response = await setup().middleware(req(path));
      const policy = csp(response);
      expect(policy, path).toContain("object-src 'none'");
      expect(policy, path).toContain("frame-ancestors 'self'");
      expect(policy, path).not.toContain("default-src");
      expect(policy, path).not.toMatch(/(^|; )script-src /);
      expect(nonceOf(policy), path).toBeNull();
      expect(forwarded(response, "x-nonce"), path).toBeNull();
    }
  });

  it("un client nu poate strecura o politică sau un nonce în randarea unei pagini din cache", async () => {
    const response = await setup().middleware(
      req("/produs/pompa", {
        "content-security-policy": "script-src 'nonce-atacator'",
        "content-security-policy-report-only": "script-src 'nonce-atacator'",
        "x-nonce": "atacator",
      }),
    );
    const kept = response.headers.get("x-middleware-override-headers") ?? "";
    for (const name of [
      "content-security-policy",
      "content-security-policy-report-only",
      "x-nonce",
    ]) {
      expect(kept.split(","), name).not.toContain(name);
      expect(forwarded(response, name), name).toBeNull();
    }
  });

  it("pe o pagină dinamică, nonce-ul clientului e înlocuit cu al serverului", async () => {
    const response = await setup().middleware(req("/checkout", { "x-nonce": "atacator" }));
    expect(forwarded(response, "x-nonce")).toBe(nonceOf(csp(response)));
    expect(forwarded(response, "x-nonce")).not.toBe("atacator");
  });

  it("API, fișiere și feed: fără politică de pagină și fără citirea configurației", async () => {
    const { middleware, reads } = setup();
    for (const path of ["/api/health", "/media/a.png", "/feed/google.xml", "/theme.css"]) {
      expect(csp(await middleware(req(path))), path).toBe("");
    }
    expect(reads()).toBe(0);
  });

  it("pagina de mentenanță (503) are politica strictă, cu nonce trimis randării", async () => {
    const response = await setup(config(), true).middleware(req("/produs/pompa"));
    expect(response.status).toBe(503);
    const nonce = nonceOf(csp(response));
    expect(nonce).not.toBeNull();
    expect(forwarded(response, "x-nonce")).toBe(nonce);
  });

  it("HSTS apare doar când configurația îl cere, pe ambele clase de pagini", async () => {
    for (const path of ["/", "/checkout"]) {
      expect(
        (await setup().middleware(req(path))).headers.get("strict-transport-security"),
        path,
      ).toBeNull();
      expect(
        (await setup(config({ hsts: "max-age=15552000" })).middleware(req(path))).headers.get(
          "strict-transport-security",
        ),
        path,
      ).toBe("max-age=15552000");
    }
  });
});
