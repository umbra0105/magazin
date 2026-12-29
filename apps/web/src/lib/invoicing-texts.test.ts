import { describe, expect, it } from "vitest";
import {
  INVOICE_LABEL_FIELDS,
  formatUnitNames,
  invoiceLabels,
  parseUnitNames,
} from "./invoicing-texts";

describe("numele unităților din contul de facturare", () => {
  it("citește perechi «simbol = nume», cu spații și rânduri goale", () => {
    expect(parseUnitNames("mp = mp\n\n  sac=Sac \r\nbuc = Bucata")).toEqual({
      mp: "mp",
      sac: "Sac",
      buc: "Bucata",
    });
    expect(parseUnitNames("")).toEqual({});
  });

  it("refuză rândurile fără «=», cu cheie sau valoare goală ori prea lungi", () => {
    expect(parseUnitNames("mp")).toBeNull();
    expect(parseUnitNames("= mp")).toBeNull();
    expect(parseUnitNames("mp =")).toBeNull();
    expect(parseUnitNames(`mp = ${"x".repeat(41)}`)).toBeNull();
    expect(parseUnitNames(`${"x".repeat(41)} = mp`)).toBeNull();
  });

  it("afișarea și citirea sunt inverse una alteia", () => {
    const names = { sac: "Sac", mp: "mp" };
    expect(formatUnitNames(names)).toBe("mp = mp\nsac = Sac");
    expect(parseUnitNames(formatUnitNames(names))).toEqual(names);
  });
});

describe("denumirile rândurilor de pe factură", () => {
  const blank = Object.fromEntries(INVOICE_LABEL_FIELDS.map((field) => [field, ""])) as Record<
    (typeof INVOICE_LABEL_FIELDS)[number],
    string
  >;

  it("un câmp gol sau doar cu spații revine la denumirea implicită", () => {
    const labels = invoiceLabels(
      { ...blank, shippingLabel: "   ", codFeeLabel: "  Comision ramburs  " },
      (field) => `implicit ${field}`,
    );
    expect(labels.shippingLabel).toBe("implicit shippingLabel");
    expect(labels.codFeeLabel).toBe("Comision ramburs");
    for (const field of INVOICE_LABEL_FIELDS) expect(labels[field], field).not.toBe("");
  });
});
