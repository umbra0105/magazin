import { describe, expect, it } from "vitest";
import { looksLikeVoucherCode } from "./voucher-search";

/** Căutarea din lista de vouchere ajunge în adresa paginii: un cod întreg nu are ce căuta acolo (Faza 15c). */
describe("textul care seamănă cu un cod întreg", () => {
  it.each([
    "ABCD-EFGH-JKLM-NPQR",
    "abcd efgh jklm npqr",
    "ABCDEFGHJKLM2345",
    "PROMO-ABCD-EFGH-JK23-MN45",
    "ABCD-EF23",
  ])("%s e refuzat", (text) => {
    expect(looksLikeVoucherCode(text)).toBe(true);
  });

  it.each([
    "",
    "AB2C",
    "ana@exemplu.ro",
    "ion.popescu2024",
    "alexandrescu",
    "popescu ion",
    "ana-maria",
  ])("«%s» trece", (text) => {
    expect(looksLikeVoucherCode(text)).toBe(false);
  });
});
