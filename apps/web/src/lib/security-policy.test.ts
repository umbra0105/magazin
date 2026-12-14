import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Citirea surselor politicii din configurație (Faza 18a): integrările digitale, furnizorul de card și setările ajung în
 * directivele lor, iar o citire căzută scoate doar sursele ei.
 */
const { state } = vi.hoisted(() => ({
  state: {
    env: {} as Record<string, unknown>,
    delivery: {} as Record<string, { configured: boolean; values: Record<string, string> }>,
    settings: {} as Record<string, unknown>,
    analyticsFlag: false,
    card: null as { code: string; mode: string } | null,
    brandingFails: false,
  },
}));

vi.mock("@ecom/config", () => ({ loadEnv: () => state.env }));
vi.mock("./digital", () => ({
  getDeliveryConfig: () => ({
    state: async (code: string) => state.delivery[code] ?? { configured: false, values: {} },
  }),
}));
vi.mock("./payments", () => ({
  getPaymentConfig: () => ({ activeCardProvider: async () => state.card }),
}));
vi.mock("./services", () => ({
  getSettings: () => ({ get: async (key: string) => state.settings[key] ?? null }),
  getFeatureFlags: () => ({ isEnabled: async () => state.analyticsFlag }),
  getBranding: () => ({
    getConfig: async () => {
      if (state.brandingFails) throw new Error("jos");
      return { logoUrl: "https://sigla.example.test/logo.png", faviconUrl: null };
    },
  }),
}));

const { readSecurityPolicy } = await import("./security-policy");

beforeEach(() => {
  state.env = {
    APP_URL: "https://magazin.example.test",
    NODE_ENV: "production",
    STORAGE_DRIVER: "local",
  };
  state.delivery = {};
  state.settings = { "digital.videoProvider": "local", "monitoring.sentryDsn": "" };
  state.analyticsFlag = false;
  state.card = null;
  state.brandingFails = false;
});

describe("sursele politicii citite din configurație", () => {
  it("instalare simplă: HSTS pe https, sigla externă, nimic de la Google, Bunny sau furnizori", async () => {
    const policy = await readSecurityPolicy();
    expect(policy.hsts).toBe("max-age=15552000");
    expect(policy.sources.img).toContain("https://sigla.example.test");
    expect(policy.sources.frame).toEqual([]);
    expect(policy.sources.formAction).toEqual([]);
    expect(policy.sources.script).toEqual([]);
  });

  it("Bunny configurat sau doar ales intră în frame-src", async () => {
    state.delivery = { bunny: { configured: true, values: {} } };
    expect((await readSecurityPolicy()).sources.frame).toEqual([
      "https://iframe.mediadelivery.net",
    ]);
    state.delivery = {};
    state.settings = { ...state.settings, "digital.videoProvider": "bunny" };
    expect((await readSecurityPolicy()).sources.frame).toEqual([
      "https://iframe.mediadelivery.net",
    ]);
  });

  it("bucketul propriu pentru fișiere digitale, doar când e configurat complet", async () => {
    const values = { endpoint: "https://fisiere.example.test", bucket: "b", forcePathStyle: "" };
    state.delivery = { s3: { configured: false, values } };
    expect((await readSecurityPolicy()).sources.formAction).toEqual([]);
    state.delivery = { s3: { configured: true, values } };
    const sources = (await readSecurityPolicy()).sources;
    expect(sources.formAction).toEqual(["https://fisiere.example.test"]);
    expect(sources.media).toContain("https://fisiere.example.test");
  });

  it("GA4 cere și flag-ul, și un ID valid; furnizorul de card activ intră în form-action", async () => {
    state.settings = { ...state.settings, "analytics.measurementId": "G-ABCDEFGH" };
    expect((await readSecurityPolicy()).sources.script).toEqual([]);
    state.analyticsFlag = true;
    state.card = { code: "euplatesc", mode: "test" };
    const sources = (await readSecurityPolicy()).sources;
    expect(sources.script).toContain("https://*.googletagmanager.com");
    expect(sources.formAction).toEqual(["https://secure.euplatesc.ro"]);
  });

  it("o citire căzută scoate doar sursele ei, iar pe http nu există HSTS", async () => {
    state.brandingFails = true;
    state.env = { ...state.env, APP_URL: "http://localhost:3000" };
    state.card = { code: "netopia", mode: "test" };
    const policy = await readSecurityPolicy();
    expect(policy.hsts).toBeNull();
    expect(policy.sources.img).toEqual(["http://localhost:3000"]);
    expect(policy.sources.formAction).toEqual(["https://secure.sandbox.netopia-payments.com"]);
  });
});
