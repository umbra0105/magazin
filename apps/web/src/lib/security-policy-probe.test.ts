import { describe, expect, it } from "vitest";
import { emptyCspSources } from "@ecom/shared/security-headers";
import {
  SECURITY_POLICY_CACHE_MS,
  createSecurityPolicyProbe,
  fallbackPolicyConfig,
  type SecurityPolicyConfig,
} from "./security-policy-probe";

const config = (hsts: string | null): SecurityPolicyConfig => ({
  sources: { ...emptyCspSources(), img: ["https://cdn.example.test"] },
  hsts,
});

describe("sonda configurației de politică (middleware)", () => {
  it("citește o dată pe fereastra de cache și apoi din nou", async () => {
    let now = 0;
    let reads = 0;
    const probe = createSecurityPolicyProbe({
      read: async () => config(`v${++reads}`),
      now: () => now,
    });
    expect((await probe("http://localhost")).hsts).toBe("v1");
    now = SECURITY_POLICY_CACHE_MS - 1;
    expect((await probe("http://localhost")).hsts).toBe("v1");
    now = SECURITY_POLICY_CACHE_MS;
    expect((await probe("http://localhost")).hsts).toBe("v2");
  });

  it("o singură citire pentru cererile simultane", async () => {
    let reads = 0;
    const probe = createSecurityPolicyProbe({
      read: async () => config(`v${++reads}`),
      now: () => 0,
    });
    await Promise.all([probe("http://localhost"), probe("http://localhost")]);
    expect(reads).toBe(1);
  });

  it("la eroare: politica cea mai strânsă (doar «self»), fără a o memora", async () => {
    let fail = true;
    const probe = createSecurityPolicyProbe({
      read: async () => {
        if (fail) throw new Error("jos");
        return config("ok");
      },
      now: () => 0,
    });
    expect(await probe("http://localhost")).toEqual(fallbackPolicyConfig());
    fail = false;
    expect((await probe("http://localhost")).hsts).toBe("ok");
  });

  it("după o citire reușită, o eroare păstrează ultima configurație cunoscută", async () => {
    let now = 0;
    let fail = false;
    const probe = createSecurityPolicyProbe({
      read: async () => {
        if (fail) throw new Error("jos");
        return config("ok");
      },
      now: () => now,
    });
    await probe("http://localhost");
    fail = true;
    now = SECURITY_POLICY_CACHE_MS;
    expect((await probe("http://localhost")).hsts).toBe("ok");
  });
});
