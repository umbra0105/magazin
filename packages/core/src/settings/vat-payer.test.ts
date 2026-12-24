import { describe, expect, it } from "vitest";
import { storeVatPercent } from "./vat-payer";

describe("cota efectivă de TVA a magazinului", () => {
  it("firma plătitoare: cota din setări, neschimbată; neplătitoare: 0, orice cotă ar fi în setări", () => {
    for (const rate of [0, 9, 19, 21]) {
      expect(storeVatPercent({ standardRate: rate }, { isVatPayer: true })).toBe(rate);
      expect(storeVatPercent({ standardRate: rate }, { isVatPayer: false })).toBe(0);
    }
  });
});
