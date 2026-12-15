import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyCspSources } from "@ecom/shared/security-headers";
import { createMiddleware } from "./middleware";

/**
 * În spatele unui proxy cu TLS, Next compune adresa cererii ca `https://<HOSTNAME>:<PORT>`, pe care serverul HTTP nu o
 * servește. Sondele din middleware (mentenanță, politica de securitate) se cheamă pe adresa internă din mediu
 * (`INTERNAL_APP_ORIGIN`), niciodată pe una citită din cerere (Faza 18b).
 */
const PROXIED = "https://0.0.0.0:3000";
const INTERNAL = "http://127.0.0.1:3000";

function setup() {
  const maintenance: string[] = [];
  const policy: string[] = [];
  const middleware = createMiddleware({
    isInMaintenance: async (origin) => {
      maintenance.push(origin);
      return false;
    },
    securityPolicy: async (origin) => {
      policy.push(origin);
      return {
        sources: { ...emptyCspSources(), formAction: ["https://secure.euplatesc.ro"] },
        hsts: "max-age=15552000",
      };
    },
  });
  return { middleware, maintenance, policy };
}

const req = (headers: Record<string, string> = {}, path = "/cos") =>
  new NextRequest(`${PROXIED}${path}`, { headers: { "x-forwarded-proto": "https", ...headers } });

describe("middleware în spatele unui proxy cu TLS", () => {
  beforeEach(() => vi.stubEnv("NODE_ENV", "production"));
  afterEach(() => vi.unstubAllEnvs());

  it("cu INTERNAL_APP_ORIGIN, ambele sonde se cheamă pe adresa internă, iar politica și HSTS ajung în răspuns", async () => {
    vi.stubEnv("INTERNAL_APP_ORIGIN", INTERNAL);
    const { middleware, maintenance, policy } = setup();
    const response = await middleware(req());
    expect(maintenance).toEqual([INTERNAL]);
    expect(policy).toEqual([INTERNAL]);
    expect(response.headers.get("content-security-policy")).toMatch(
      /form-action[^;]*https:\/\/secure\.euplatesc\.ro/,
    );
    expect(response.headers.get("strict-transport-security")).toBe("max-age=15552000");
  });

  it("adresa internă vine doar din mediu: niciun antet al cererii n-o poate schimba", async () => {
    vi.stubEnv("INTERNAL_APP_ORIGIN", INTERNAL);
    const { middleware, maintenance, policy } = setup();
    await middleware(
      req({
        "x-internal-app-origin": "http://evil.example:80",
        "x-forwarded-host": "evil.example",
        "x-forwarded-port": "80",
        host: "evil.example",
        origin: "http://evil.example",
      }),
    );
    expect([...maintenance, ...policy]).toEqual([INTERNAL, INTERNAL]);
  });

  it("fără variabilă (dezvoltare): adresa cererii, ca până acum; antetele nu o schimbă", async () => {
    const { middleware, maintenance, policy } = setup();
    await middleware(req({ "x-internal-app-origin": "http://evil.example:80" }));
    expect([...maintenance, ...policy]).toEqual([PROXIED, PROXIED]);
  });

  it("o variabilă nevalidă (adresă externă) nu e folosită", async () => {
    vi.stubEnv("INTERNAL_APP_ORIGIN", "https://evil.example");
    const { middleware, maintenance, policy } = setup();
    await middleware(req());
    expect([...maintenance, ...policy]).toEqual([PROXIED, PROXIED]);
  });

  it("și mentenanța (rescrierea) citește flagul de la adresa internă", async () => {
    vi.stubEnv("INTERNAL_APP_ORIGIN", INTERNAL);
    const origins: string[] = [];
    const middleware = createMiddleware({
      isInMaintenance: async (origin) => {
        origins.push(origin);
        return true;
      },
    });
    const response = await middleware(req({}, "/"));
    expect(response.status).toBe(503);
    expect(origins).toEqual([INTERNAL]);
  });
});
