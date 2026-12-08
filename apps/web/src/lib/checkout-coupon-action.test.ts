import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryCounterStore, OrderError } from "@ecom/core";
import { placeOrderAction } from "@/app/(checkout)/checkout/actions";
import { getMessages } from "@/messages";

/**
 * Plasarea unui coș cu cod de reducere (Faza 17a, decizia din 2026-12-08): orice respingere se numără în limita de coduri
 * greșite, cu pragurile din setări, și nici codul, nici emailul nu ajung în jurnal. Un coș fără cod nu e atins.
 */
const CODE = "SECRET-COD-SANTINELA";
const EMAIL = "santinela@exemplu.test";

const state = vi.hoisted(() => ({
  hasCoupon: true,
  token: "cos-1",
  ip: "203.0.113.1",
  limits: { attemptWindowMinutes: 15, attemptsPerIp: 20, attemptsPerSession: 3 },
  store: null as unknown,
  placeCalls: 0,
  error: null as unknown,
  logged: [] as unknown[],
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": state.ip }),
}));
vi.mock("@/lib/services", () => ({
  getCounterStore: () => state.store,
  getSettings: () => ({
    getGroup: async (name: string) =>
      name === "discounts" ? state.limits : { trustedProxyHops: 1 },
  }),
}));
vi.mock("@/lib/cart", () => ({
  resolveCartOwner: async () => null,
  resolveOwnerForWrite: async () => ({ owner: { kind: "guest", token: state.token } }),
  getCartService: () => ({
    appliedDiscount: async () => (state.hasCoupon ? { code: CODE } : null),
  }),
}));
vi.mock("@/lib/checkout", () => ({
  allowCheckoutRequest: async () => true,
  anafPort: () => null,
  getGeoService: () => null,
  readCheckoutSettings: async () => null,
  setOrderAccessCookie: async () => undefined,
  getCheckoutService: () => ({
    place: async () => {
      state.placeCalls += 1;
      if (state.error) throw state.error;
      return { orderId: "o1", number: "C-1", paymentId: null };
    },
  }),
}));
vi.mock("@/lib/payments", () => ({ getCardPayments: () => null }));
vi.mock("@/lib/storefront-catalog", () => ({ getStorefrontFormat: async () => null }));
vi.mock("@/lib/voucher-attempts", () => ({ voucherAttempts: async () => null }));
vi.mock("@ecom/shared", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getLogger: () => ({ error: (...args: unknown[]) => state.logged.push(args) }),
}));

const errors = getMessages().storefront.checkout.errors;
const place = () => placeOrderAction({ contact: { email: EMAIL } });
const refused = {
  ok: false,
  code: "ORDER_TOTAL_CHANGED",
  message: errors.ORDER_TOTAL_CHANGED,
  fields: [],
  refresh: true,
};
const limited = {
  ok: false,
  code: "COUPON_RATE_LIMITED",
  message: errors.COUPON_RATE_LIMITED,
  fields: [],
  refresh: true,
};

beforeEach(() => {
  state.hasCoupon = true;
  state.token = "cos-1";
  state.ip = "203.0.113.1";
  state.limits = { attemptWindowMinutes: 15, attemptsPerIp: 20, attemptsPerSession: 3 };
  state.store = new MemoryCounterStore();
  state.placeCalls = 0;
  state.error = new OrderError("ORDER_TOTAL_CHANGED", "x");
  state.logged = [];
});

describe("limita de încercări la plasarea unui coș cu cod", () => {
  it.each([1, 3])(
    "după %i respingeri (pragul din setări) plasarea nu se mai încearcă",
    async (n) => {
      state.limits.attemptsPerSession = n;
      for (let i = 0; i < n; i += 1) expect(await place()).toEqual(refused);
      expect(await place()).toEqual(limited);
      expect(state.placeCalls).toBe(n);
    },
  );

  it("pe adresa IP coșurile diferite se adună", async () => {
    state.limits.attemptsPerIp = 2;
    await place();
    state.token = "cos-2";
    await place();
    state.token = "cos-3";
    expect(await place()).toEqual(limited);
    state.ip = "203.0.113.2";
    expect(await place()).toEqual(refused);
  });

  it("un coș fără cod nu se numără și nu e oprit de limită", async () => {
    state.limits.attemptsPerSession = 1;
    await place();
    state.hasCoupon = false;
    await place();
    await place();
    state.error = null;
    expect(await place()).toEqual({ ok: true, number: "C-1" });
    expect(state.placeCalls).toBe(4);
  });

  it("o eroare internă nu duce codul sau emailul în jurnal", async () => {
    state.error = new Error(`query failed: code=${CODE} email=${EMAIL}`);
    expect(await place()).toMatchObject({ ok: false, code: "failed" });
    expect(state.logged).toHaveLength(1);
    expect(JSON.stringify(state.logged)).not.toContain(CODE);
    expect(JSON.stringify(state.logged)).not.toContain(EMAIL);
    // `Error.message` nu se serializează în JSON: se verifică și forma obiectului logat
    expect(state.logged[0]).toMatchObject([
      { err: { name: "Error", code: null } },
      expect.anything(),
    ]);
    expect(Object.keys((state.logged[0] as [{ err: object }])[0].err)).toEqual(["name", "code"]);
  });
});
