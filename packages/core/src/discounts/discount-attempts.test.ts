import { describe, expect, it } from "vitest";
import { MemoryCounterStore } from "../auth/counter-store";
import { DiscountAttemptGuard } from "./discount-attempts";

const SETTINGS = { attemptWindowMinutes: 15, attemptsPerIp: 5, attemptsPerSession: 3 };

/** Ceas propriu, ca fereastra să poată trece fără așteptare. */
function setup() {
  let now = 0;
  const store = new MemoryCounterStore(() => now);
  return {
    store,
    guard: new DiscountAttemptGuard(store, SETTINGS),
    advance: (ms: number) => (now += ms),
  };
}

const fail = async (guard: DiscountAttemptGuard, ip: string | null, session: string, n: number) => {
  for (let i = 0; i < n; i += 1) await guard.recordFailure({ ip, session });
};

describe("limita de coduri greșite", () => {
  it("blochează coșul după pragul lui, nu și pe altul de pe aceeași adresă", async () => {
    const { guard } = setup();
    await fail(guard, "1.1.1.1", "a", 2);
    expect(await guard.allowed({ ip: "1.1.1.1", session: "a" })).toBe(true);
    await fail(guard, "1.1.1.1", "a", 1);
    expect(await guard.allowed({ ip: "1.1.1.1", session: "a" })).toBe(false);
    expect(await guard.allowed({ ip: "1.1.1.1", session: "b" })).toBe(true);
  });

  it("blochează adresa chiar dacă coșul se schimbă la fiecare încercare", async () => {
    const { guard } = setup();
    for (let i = 0; i < 5; i += 1) await fail(guard, "2.2.2.2", `cos-${i}`, 1);
    expect(await guard.allowed({ ip: "2.2.2.2", session: "nou" })).toBe(false);
    expect(await guard.allowed({ ip: "3.3.3.3", session: "nou" })).toBe(true);
  });

  it("fereastra trece și blocarea se ridică", async () => {
    const { guard, advance } = setup();
    await fail(guard, "1.1.1.1", "a", 3);
    advance(15 * 60_000 + 1);
    expect(await guard.allowed({ ip: "1.1.1.1", session: "a" })).toBe(true);
  });

  it("fără adresă de încredere pragul comun e mai larg, dar există", async () => {
    const { guard } = setup();
    for (let i = 0; i < 49; i += 1) await fail(guard, null, `cos-${i}`, 1);
    expect(await guard.allowed({ ip: null, session: "x" })).toBe(true);
    await fail(guard, null, "ultimul", 1);
    expect(await guard.allowed({ ip: null, session: "x" })).toBe(false);
  });

  it("cheile nu conțin sesiunea în clar", async () => {
    const keys: string[] = [];
    const { guard, store } = setup();
    const increment = store.increment.bind(store);
    store.increment = (key, ttl) => {
      keys.push(key);
      return increment(key, ttl);
    };
    await fail(guard, "1.1.1.1", "token-secret-de-cos", 1);
    expect(keys.length).toBe(2);
    expect(keys.join()).not.toContain("token-secret-de-cos");
  });
});
