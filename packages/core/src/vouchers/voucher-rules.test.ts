import { describe, expect, it } from "vitest";
import { getSettingSchema } from "../settings/registry";
import {
  VOUCHER_ALPHABET,
  formatVoucherCode,
  generateVoucherCode,
  maskVoucherCode,
  normalizeVoucherCode,
  voucherLastFour,
} from "./voucher-codes";
import { splitVoucher, voucherCoverableMinor } from "./voucher-split";
import { voucherConsentSnapshot, voucherSettingsFrom } from "./voucher-settings";

/**
 * Regulile PURE ale voucherelor (Faza 15c): codurile, setările (poarta fiscală `taxMode`) și împărțirea sumei pe linii și pe
 * transport. Cifrele sunt calculate de mână în comentarii.
 */
describe("codurile", () => {
  it("alfabetul are 32 de simboluri, fără cele ambigue (0, O, 1, I)", () => {
    expect(VOUCHER_ALPHABET).toHaveLength(32);
    expect(new Set(VOUCHER_ALPHABET).size).toBe(32);
    expect(VOUCHER_ALPHABET).not.toMatch(/[0O1I]/);
  });

  it("un cod are prefixul și 16 simboluri din alfabet (80 de biți), alese cu generatorul dat", () => {
    const picks: Array<[number, number]> = [];
    const code = generateVoucherCode("", (min, max) => {
      picks.push([min, max]);
      return picks.length - 1;
    });
    // 16 alegeri din [0, 32): primele 16 simboluri ale alfabetului
    expect(picks).toHaveLength(16);
    expect(picks.every(([min, max]) => min === 0 && max === 32)).toBe(true);
    expect(code).toBe(VOUCHER_ALPHABET.slice(0, 16));
    expect(generateVoucherCode("CADOU", () => 0)).toBe(`CADOU${"A".repeat(16)}`);
  });

  it("cu generatorul real, codurile sunt diferite și respectă forma", () => {
    const codes = new Set(Array.from({ length: 200 }, () => generateVoucherCode("")));
    expect(codes.size).toBe(200);
    for (const code of codes) expect(code).toMatch(/^[A-HJ-NP-Z2-9]{16}$/);
  });

  it("la introducere: majuscule, fără spații și liniuțe; formele imposibile dau null", () => {
    expect(normalizeVoucherCode(" abcd-efgh jklm–npqr ")).toBe(null); // liniuța lungă nu e acceptată
    expect(normalizeVoucherCode(" abcd-efgh jklm-npqr ")).toBe("ABCDEFGHJKLMNPQR");
    expect(normalizeVoucherCode("cadou-abcd-efgh-jklm-npqr")).toBe("CADOUABCDEFGHJKLMNPQR");
    expect(normalizeVoucherCode("ABCD")).toBe(null);
    expect(normalizeVoucherCode("ABCDEFGHJKLMNPQ!")).toBe(null);
    expect(normalizeVoucherCode("A".repeat(41))).toBe(null);
    expect(normalizeVoucherCode(12345 as never)).toBe(null);
    expect(normalizeVoucherCode("")).toBe(null);
  });

  it("afișare grupată câte 4, cu prefixul separat; mascare cu ultimele 4", () => {
    expect(formatVoucherCode("ABCDEFGHJKLMNPQR")).toBe("ABCD-EFGH-JKLM-NPQR");
    expect(formatVoucherCode("CADOUABCDEFGHJKLMNPQR")).toBe("CADOU-ABCD-EFGH-JKLM-NPQR");
    expect(voucherLastFour("ABCDEFGHJKLMNPQR")).toBe("NPQR");
    const masked = maskVoucherCode("ABCDEFGHJKLMNPQR");
    expect(masked).toBe("••••-••••-••••-NPQR");
    expect(masked).not.toContain("ABCD");
  });
});

describe("setările «vouchers» și poarta fiscală", () => {
  const read = (values: Record<string, unknown>, featureOn = true) =>
    voucherSettingsFrom(new Map(Object.entries(values)), featureOn);

  it("implicit: taxMode gol, 365 de zile, avertizare 30, 200 / 500 / 1.000 lei, fără prefix", () => {
    expect(read({})).toMatchObject({
      taxMode: null,
      validityDays: 365,
      expiryWarningDays: 30,
      denominations: [20_000, 50_000, 100_000],
      codePrefix: "",
      attemptWindowMinutes: 15,
      attemptsPerIp: 20,
      attemptsPerSession: 10,
    });
  });

  it("vânzarea și folosirea cer flag-ul ȘI taxMode; administrarea doar flag-ul", () => {
    expect(read({})).toMatchObject({ active: true, sellable: false, redeemable: false });
    expect(read({ "vouchers.taxMode": "single_purpose" })).toMatchObject({
      active: true,
      sellable: true,
      redeemable: true,
    });
    expect(read({ "vouchers.taxMode": "single_purpose" }, false)).toMatchObject({
      active: false,
      sellable: false,
      redeemable: false,
    });
  });

  it("taxMode acceptă doar gol sau single_purpose; orice altă valoare e respinsă și, stricată în bază, blochează", () => {
    const schema = getSettingSchema("vouchers.taxMode")!;
    expect(schema.safeParse(null).success).toBe(true);
    expect(schema.safeParse("single_purpose").success).toBe(true);
    for (const value of ["multi_purpose", "", "SINGLE_PURPOSE", 1, true]) {
      expect(schema.safeParse(value).success, String(value)).toBe(false);
      expect(read({ "vouchers.taxMode": value })).toMatchObject({
        taxMode: null,
        sellable: false,
        redeemable: false,
      });
    }
  });

  it("valorile de vânzare: 1–12 întregi pozitive, fără dubluri", () => {
    const schema = getSettingSchema("vouchers.denominations")!;
    expect(schema.safeParse([20_000]).success).toBe(true);
    expect(schema.safeParse(Array.from({ length: 12 }, (_, i) => (i + 1) * 100)).success).toBe(
      true,
    );
    for (const value of [
      [],
      Array.from({ length: 13 }, (_, i) => (i + 1) * 100),
      [20_000, 20_000],
      [0],
      [-100],
      [199.5],
      ["200"],
      200,
    ]) {
      expect(schema.safeParse(value).success, JSON.stringify(value)).toBe(false);
    }
  });

  it("prefixul: gol sau cel mult 8 litere și cifre, salvat cu majuscule", () => {
    const schema = getSettingSchema("vouchers.codePrefix")!;
    expect(schema.parse("")).toBe("");
    expect(schema.parse(" cadou ")).toBe("CADOU");
    expect(schema.safeParse("PREA-LUNG").success).toBe(false);
    expect(schema.safeParse("ABCDEFGHJ").success).toBe(false);
  });

  it("textul bifei voucherului: cel implicit, provizoriu, sau cel din setare, cu versiune din conținut", () => {
    const standard = voucherConsentSnapshot("  ");
    expect(standard.version).toBe("voucher-provizoriu-1");
    expect(standard.text).toBe(
      "Solicit trimiterea imediată a voucherului cadou și am luat la cunoștință că pot cere rambursarea în 14 zile doar cât timp voucherul nu a fost folosit deloc.",
    );
    const own = voucherConsentSnapshot("Alt text");
    expect(own.text).toBe("Alt text");
    expect(own.version).toMatch(/^text-[0-9a-f]{10}$/);
    expect(voucherConsentSnapshot("Alt text").version).toBe(own.version);
    expect(voucherConsentSnapshot("Alt text 2").version).not.toBe(own.version);
  });
});

describe("cât acoperă și cum se împarte", () => {
  it("acoperă liniile care nu sunt vouchere și transportul lor, nu liniile de voucher", () => {
    expect(
      voucherCoverableMinor(
        [
          { totalMinor: 30_000, isGiftVoucher: false },
          { totalMinor: 20_000, isGiftVoucher: true },
        ],
        2_900,
      ),
    ).toBe(32_900);
    expect(voucherCoverableMinor([{ totalMinor: 20_000, isGiftVoucher: true }], 0)).toBe(0);
  });

  it("se folosește cel mult soldul și cel mult ce se poate acoperi", () => {
    const lines = [{ totalMinor: 30_000, isGiftVoucher: false }];
    // sold 500,00 pe o comandă de 300,00 fără transport: se folosesc 300,00, rămân 200,00 pe cod
    expect(splitVoucher({ balanceMinor: 50_000, lines, shippingMinor: 0 })).toEqual({
      amountMinor: 30_000,
      lineShares: [30_000],
      shippingShare: 0,
    });
    // sold 200,00 pe 300,00 + 20,00 transport: se folosesc 200,00; 200 × 300/320 = 187,50 pe produs, 12,50 pe transport
    expect(splitVoucher({ balanceMinor: 20_000, lines, shippingMinor: 2_000 })).toEqual({
      amountMinor: 20_000,
      lineShares: [18_750],
      shippingShare: 1_250,
    });
  });

  it("restul de ban merge la cel mai mare rest; egalitatea o decide ordinea", () => {
    // 1,00 pe trei linii egale de 100,00: 33,33 + 33,33 + 33,33, iar banul rămas merge la prima
    expect(
      splitVoucher({
        balanceMinor: 100,
        lines: [1, 2, 3].map(() => ({ totalMinor: 10_000, isGiftVoucher: false })),
        shippingMinor: 0,
      }).lineShares,
    ).toEqual([34, 33, 33]);
  });

  it("liniile de voucher primesc mereu 0, iar suma părților e exact suma folosită", () => {
    const split = splitVoucher({
      balanceMinor: 12_345,
      lines: [
        { totalMinor: 9_999, isGiftVoucher: false },
        { totalMinor: 20_000, isGiftVoucher: true },
        { totalMinor: 7_777, isGiftVoucher: false },
      ],
      shippingMinor: 1_900,
    });
    expect(split.lineShares[1]).toBe(0);
    expect(split.lineShares.reduce((a, b) => a + b, 0) + split.shippingShare).toBe(
      split.amountMinor,
    );
    expect(split.amountMinor).toBe(12_345);
  });

  it("fără nimic de acoperit sau fără sold: nimic", () => {
    expect(
      splitVoucher({
        balanceMinor: 0,
        lines: [{ totalMinor: 100, isGiftVoucher: false }],
        shippingMinor: 0,
      }),
    ).toEqual({ amountMinor: 0, lineShares: [0], shippingShare: 0 });
    expect(
      splitVoucher({
        balanceMinor: 100,
        lines: [{ totalMinor: 100, isGiftVoucher: true }],
        shippingMinor: 0,
      }),
    ).toEqual({ amountMinor: 0, lineShares: [0], shippingShare: 0 });
  });
});
