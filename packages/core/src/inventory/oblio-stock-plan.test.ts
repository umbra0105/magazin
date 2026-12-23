import { describe, expect, it } from "vitest";
import { parseQuantity, quantityFromTicks, type Quantity } from "@ecom/shared";
import type { OblioProduct } from "@ecom/integrations";
import { planOblioStock } from "./oblio-stock-plan";
import type { SyncVariant } from "./stock-sync-variants";

/** Planul citirii de stoc din Oblio: o lipsă NU pune niciodată stocul pe zero; ce nu se convertește exact se raportează. */
const q = (text: string): Quantity => parseQuantity(text, { maxDecimals: 4 });
const MAIN = { workStation: "Sediu", management: "Magazin" };
const OTHER = { workStation: "Sediu", management: "Depozit 2" };

const variant = (sku: string, over: Partial<SyncVariant> = {}): SyncVariant => ({
  variantId: `v-${sku}`,
  sku,
  label: `Produs ${sku}`,
  manageStock: true,
  expectedUnit: "buc",
  conversion: { mode: "same_unit" },
  currentPhysical: q("5"),
  ...over,
});

const product = (
  code: string,
  quantities: Array<[typeof MAIN, string]>,
  unit = "buc",
): OblioProduct => ({
  code,
  unit,
  stock: quantities.map(([where, quantity]) => ({ ...where, quantity })),
});

const plan = (
  products: OblioProduct[],
  variants: SyncVariant[],
  managements = [MAIN, OTHER],
  discharge: typeof MAIN | null = MAIN,
) => planOblioStock({ products, managements, discharge, variants });

describe("potrivirea după cod și suma gestiunilor alese", () => {
  it("adună gestiunile alese și ignoră celelalte", () => {
    const elsewhere = { workStation: "Sediu", management: "Magazin vechi" };
    const out = plan(
      [
        product("A", [
          [MAIN, "3"],
          [OTHER, "2.5000"],
          [elsewhere, "100"],
        ]),
      ],
      [variant("A")],
    );
    expect(out.lines).toEqual([
      expect.objectContaining({ variantId: "v-A", quantity: q("5.5"), warnings: [] }),
    ]);
    expect(out.missing).toEqual([]);
  });

  it("gestiunea se potrivește după nume ȘI punct de lucru", () => {
    const sameName = { workStation: "Alt punct", management: "Magazin" };
    const out = plan([product("A", [[sameName, "9"]])], [variant("A")], [MAIN]);
    expect(out.lines).toEqual([]);
    expect(out.missing).toEqual([expect.objectContaining({ reason: "not_in_management" })]);
  });

  it("un zero explicit se aplică drept zero", () => {
    const out = plan([product("A", [[MAIN, "0"]])], [variant("A")]);
    expect(out.lines[0]?.quantity).toBe(0n);
  });
});

describe("lipsa NU e zero", () => {
  it.each([
    ["nu e în Oblio", [product("ALT", [[MAIN, "1"]])], "not_in_oblio"],
    ["serviciu sau fără stoc", [{ code: "A", unit: "buc", stock: null }], "no_stock"],
    ["listă de stoc goală", [product("A", [])], "not_in_management"],
    [
      "cod dublat în Oblio",
      [product("A", [[MAIN, "1"]]), product("A", [[MAIN, "2"]])],
      "duplicate_code",
    ],
    ["altă unitate", [product("A", [[MAIN, "1"]], "mp")], "unit_mismatch"],
    ["fără unitate", [product("A", [[MAIN, "1"]], "")], "unit_mismatch"],
    ["cantitate neînțeleasă", [product("A", [[MAIN, "trei"]])], "quantity_invalid"],
    ["prea multe zecimale", [product("A", [[MAIN, "1.23456"]])], "quantity_invalid"],
  ] as Array<[string, OblioProduct[], string]>)(
    "%s: nicio cantitate, produsul apare în listă cu motivul",
    (_name, products, reason) => {
      const out = plan(products, [variant("A")]);
      expect(out.lines).toEqual([]);
      expect(out.missing).toEqual([expect.objectContaining({ variantId: "v-A", reason })]);
    },
  );

  it("o intrare bună și una neînțeleasă pentru același produs: nu se aplică o sumă parțială", () => {
    const out = plan(
      [
        product("A", [
          [MAIN, "3"],
          [OTHER, "?"],
        ]),
      ],
      [variant("A")],
    );
    expect(out.lines).toEqual([]);
    expect(out.missing[0]?.reason).toBe("quantity_invalid");
  });

  it("variantele negestionate nu primesc stoc și nu apar ca lipsă", () => {
    const out = plan([product("A", [[MAIN, "3"]])], [variant("A", { manageStock: false })]);
    expect(out.lines).toEqual([]);
    expect(out.missing).toEqual([]);
    expect(out.counters.unmanaged).toBe(1);
  });
});

describe("unități și conversii", () => {
  it("negativul (pe suma gestiunilor) se aplică drept 0, cu avertisment", () => {
    const out = plan(
      [
        product("A", [
          [MAIN, "-3"],
          [OTHER, "1"],
        ]),
      ],
      [variant("A")],
    );
    expect(out.lines[0]).toMatchObject({ quantity: 0n, warnings: ["negative_set_to_zero"] });
  });

  it("conversia «pași» și «raport» înmulțește suma; ce nu iese exact se rotunjește în jos și se spune", () => {
    const steps = plan(
      [product("A", [[MAIN, "4"]], "sac")],
      [
        variant("A", {
          expectedUnit: "sac",
          conversion: { mode: "steps", step: quantityFromTicks(250_000n) },
        }),
      ],
    );
    expect(steps.lines[0]?.quantity).toBe(q("100"));
    const lossy = plan(
      [product("A", [[MAIN, "0.3333"]], "cutie")],
      [
        variant("A", {
          expectedUnit: "cutie",
          conversion: { mode: "ratio", ratio: quantityFromTicks(3_333n) },
        }),
      ],
    );
    expect(lossy.lines[0]?.warnings).toEqual(["converted_rounded_down"]);
    expect(lossy.lines[0]?.quantity).toBe(1_110n);
  });

  it("conversia «raport» fără raport nu se ghicește", () => {
    const out = plan([product("A", [[MAIN, "4"]])], [variant("A", { expectedUnit: null })]);
    expect(out.missing[0]?.reason).toBe("unit_mismatch");
  });
});

describe("ce se poate descărca la facturare", () => {
  it("cantitatea din gestiunea de descărcare, doar pentru aceeași unitate", () => {
    const out = plan(
      [
        product("A", [
          [MAIN, "3"],
          [OTHER, "2"],
        ]),
        product("B", [[MAIN, "4"]], "sac"),
        product("C", [[OTHER, "4"]]),
      ],
      [
        variant("A"),
        variant("B", {
          expectedUnit: "sac",
          conversion: { mode: "steps", step: quantityFromTicks(20_000n) },
        }),
        variant("C"),
      ],
    );
    expect(out.dischargeable).toEqual({ "v-A": "30000" });
  });

  it("fără gestiune de descărcare aleasă (sau necitită) nu se poate descărca nimic", () => {
    const products = [product("A", [[MAIN, "3"]])];
    expect(plan(products, [variant("A")], [MAIN], null).dischargeable).toEqual({});
    expect(plan(products, [variant("A")], [MAIN], OTHER).dischargeable).toEqual({});
  });
});

describe("contoare", () => {
  it("numără potrivite, schimbate, lipsă și necunoscute", () => {
    const out = plan(
      [product("A", [[MAIN, "5"]]), product("B", [[MAIN, "1"]]), product("Z", [[MAIN, "1"]])],
      [variant("A"), variant("B"), variant("C")],
    );
    expect(out.counters).toMatchObject({
      products: 3,
      matched: 2,
      changed: 1,
      unchanged: 1,
      missing: 1,
      unknown: 1,
      unmanaged: 0,
      warnings: 0,
    });
  });
});
