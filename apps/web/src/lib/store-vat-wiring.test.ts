import { describe, expect, it, vi } from "vitest";
import { readCartSettings } from "./cart";
import { readCheckoutSettings } from "./checkout";

/**
 * Coșul și checkout-ul primesc cota EFECTIVĂ de TVA: 0 la o firmă neplătitoare, orice ar fi în `tax.standardRate`.
 */
const state = vi.hoisted(() => ({ isVatPayer: true }));

vi.mock("./services", () => ({
  getSettings: () => ({
    getGroup: async (group: string) => {
      if (group === "tax") return { standardRate: 21 };
      if (group === "company") return { isVatPayer: state.isVatPayer, iban: "" };
      return {};
    },
  }),
  getAuth: async () => null,
  getCounterStore: () => null,
}));
vi.mock("./payments", () => ({
  getPaymentConfig: () => ({ activeCardProvider: async () => null }),
}));

describe("cota de TVA ajunsă în coș și checkout", () => {
  it("plătitor: cota din setări; neplătitor: 0", async () => {
    for (const [isVatPayer, expected] of [
      [true, 21],
      [false, 0],
    ] as const) {
      state.isVatPayer = isVatPayer;
      expect((await readCartSettings()).taxStandardRate).toBe(expected);
      expect((await readCheckoutSettings()).taxStandardRate).toBe(expected);
    }
  });
});
