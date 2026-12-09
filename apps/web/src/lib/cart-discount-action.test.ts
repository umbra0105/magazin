import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_CART_VIEW } from "@ecom/core";
import { applyCouponAction } from "@/app/(storefront)/cos/actions";
import { getMessages } from "@/messages";

/**
 * Acțiunea care aplică un cod de reducere (Faza 17a): limita de încercări se întreabă înainte de a căuta codul, orice refuz se
 * numără, iar codul scris nu ajunge în jurnal și nu se întoarce în răspuns.
 */
const SENTINEL = "SECRET-COD-SANTINELA";

const state = vi.hoisted(() => ({
  allowed: true,
  failures: 0,
  searched: [] as unknown[],
  logged: [] as unknown[],
  apply: async (): Promise<unknown> => null,
}));

vi.mock("@/lib/cart", () => ({
  allowCartMutation: async () => true,
  resolveOwnerForWrite: async () => ({ owner: { kind: "guest", token: null } }),
  getCartService: () => ({
    applyDiscount: (_owner: unknown, code: unknown) => {
      state.searched.push(code);
      return state.apply();
    },
  }),
}));
vi.mock("@/lib/discount-attempts", () => ({
  discountAttempts: async () => ({
    allowed: async () => state.allowed,
    recordFailure: async () => void (state.failures += 1),
  }),
}));
vi.mock("@/lib/storefront-catalog", () => ({
  getStorefrontFormat: async () => ({ currency: "RON", locale: "ro-RO" }),
}));
vi.mock("@ecom/shared", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getLogger: () => ({ error: (...args: unknown[]) => state.logged.push(args) }),
}));

const text = getMessages().storefront.coupon;

beforeEach(() => {
  state.allowed = true;
  state.failures = 0;
  state.searched = [];
  state.logged = [];
});

describe("aplicarea unui cod din interfață", () => {
  it("un refuz se numără și are mesajul generic, fără cod în răspuns", async () => {
    state.apply = async () => ({
      refusal: "unavailable",
      minSubtotalMinor: null,
      view: EMPTY_CART_VIEW,
    });
    const result = await applyCouponAction({ code: SENTINEL });
    expect(result).toMatchObject({ ok: false, message: text.reasons.unavailable });
    expect(state.failures).toBe(1);
    expect(JSON.stringify(result)).not.toContain(SENTINEL);
  });

  it("peste limita de încercări codul nu se mai caută", async () => {
    state.allowed = false;
    const result = await applyCouponAction({ code: SENTINEL });
    expect(result).toEqual({ ok: false, message: text.rateLimited, cart: null });
    expect(state.searched).toEqual([]);
  });

  it("o eroare internă nu duce codul în jurnal", async () => {
    state.apply = async () => {
      throw new Error(`Unique constraint: code=${SENTINEL}`);
    };
    const result = await applyCouponAction({ code: SENTINEL });
    expect(result).toEqual({ ok: false, message: text.failed, cart: null });
    expect(state.logged).toHaveLength(1);
    expect(JSON.stringify(state.logged)).not.toContain(SENTINEL);
  });

  it.each([{}, { code: "" }, { code: "x".repeat(101) }, null])(
    "intrarea %j e refuzată fără căutare",
    async (input) => {
      const result = await applyCouponAction(input);
      expect(result).toEqual({ ok: false, message: text.reasons.unavailable, cart: null });
      expect(state.searched).toEqual([]);
    },
  );
});
