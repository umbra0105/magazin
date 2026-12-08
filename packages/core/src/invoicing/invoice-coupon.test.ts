import { describe, expect, it } from "vitest";
import { vatFromGross } from "@ecom/shared";
import {
  buildInvoiceDraft,
  buildPartialStorno,
  type DraftLine,
  type DraftOrder,
  type DraftOrderLine,
  type StornoReturned,
  type StornoSourceLine,
} from "./invoice-draft";

/**
 * Factura și stornourile unei comenzi cu cupon (Faza 17a), ca la puncte: un singur rând de reducere pe produs, cu suma
 * cuponului și a punctelor și TVA-ul lor, numit după ce conține (decizia 2026-12-08).
 */
const vat = (gross: number): number => vatFromGross(gross, 2100);
const labels = {
  shipping: "Transport",
  codFee: "Taxă de ramburs",
  serviceUnit: "buc",
  pointsDiscount: "Reducere din puncte de loialitate",
  couponDiscount: "Reducere cupon",
  couponAndPoints: "Reducere cupon și puncte",
};
const options = { unitName: (s: string) => s, labels };

function orderLine(
  id: string,
  units: number,
  unitPrice: number,
  cut: { coupon?: number; points?: number; voucher?: number } = {},
): DraftOrderLine {
  const total = units * unitPrice;
  return {
    id,
    sku: `SKU-${id}`,
    title: `Produs ${id}`,
    variantTitle: null,
    quantityTicks: BigInt(units) * 10_000n,
    unitSymbol: "buc",
    unitPriceMinor: unitPrice,
    lineTotalMinor: total,
    netMinor: total - vat(total),
    taxMinor: vat(total),
    taxRateBps: 2100,
    dischargeable: true,
    // cu puncte pe aceeași linie, TVA-ul cuponului completează TVA-ul rândului unic (`couponLineAmounts`)
    ...(cut.coupon
      ? {
          couponDiscountMinor: cut.coupon,
          couponDiscountTaxMinor: vat(cut.coupon + (cut.points ?? 0)) - vat(cut.points ?? 0),
        }
      : {}),
    ...(cut.points
      ? { loyaltyDiscountMinor: cut.points, loyaltyDiscountTaxMinor: vat(cut.points) }
      : {}),
    ...(cut.voucher ? { voucherShareMinor: cut.voucher } : {}),
  };
}

function orderOf(lines: DraftOrderLine[]): DraftOrder {
  const sum = (pick: (l: DraftOrderLine) => number | undefined) =>
    lines.reduce((total, l) => total + (pick(l) ?? 0), 0);
  const discount = sum((l) => l.couponDiscountMinor) + sum((l) => l.loyaltyDiscountMinor);
  const voucher = sum((l) => l.voucherShareMinor);
  return {
    lines,
    discountMinor: discount,
    shippingMinor: 0,
    shippingTaxMinor: 0,
    codFeeMinor: 0,
    codFeeTaxMinor: 0,
    taxMinor:
      sum((l) => l.taxMinor) -
      sum((l) => l.couponDiscountTaxMinor) -
      sum((l) => l.loyaltyDiscountTaxMinor),
    totalMinor: sum((l) => l.lineTotalMinor) - discount,
    taxRateBps: 2100,
    ...(voucher > 0
      ? { voucher: { amountMinor: voucher, shippingMinor: 0, lastFour: "ABCD" } }
      : {}),
  };
}

const rows = (lines: readonly DraftLine[]) =>
  lines.map((l) => [l.kind, l.orderLineId, l.lineTotalMinor, l.taxMinor, l.title]);

describe("factura cu cupon", () => {
  it("un singur rând de reducere pe produs, numit după ce conține; totalul și TVA-ul sunt ale comenzii", () => {
    const order = orderOf([
      orderLine("A", 2, 5_000, { coupon: 1_000 }),
      orderLine("B", 1, 5_000, { coupon: 500, points: 2_000 }),
      orderLine("C", 1, 3_000, { points: 300 }),
    ]);
    const draft = buildInvoiceDraft(order, options);
    expect(rows(draft.lines)).toEqual([
      ["product", "A", 10_000, vat(10_000), "Produs A"],
      ["discount", "A", 1_000, vat(1_000), "Reducere cupon: Produs A"],
      ["product", "B", 5_000, vat(5_000), "Produs B"],
      // TVA-ul rândului e cel extras din suma lui: exact ce recalculează furnizorul de facturi
      ["discount", "B", 2_500, vat(2_500), "Reducere cupon și puncte: Produs B"],
      ["product", "C", 3_000, vat(3_000), "Produs C"],
      ["discount", "C", 300, vat(300), "Reducere din puncte de loialitate: Produs C"],
    ]);
    expect([draft.totalMinor, draft.taxMinor]).toEqual([order.totalMinor, order.taxMinor]);
    // produsele rămân la prețul lor unitar, deci se descarcă din gestiune ca fără cupon
    expect(draft.collapsedPositions).toEqual([]);
    expect(draft.useStock).toBe(true);
  });

  it("o reducere de comandă care nu e pe linii tot se refuză", () => {
    const order = orderOf([orderLine("A", 1, 5_000, { coupon: 500 })]);
    expect(() => buildInvoiceDraft({ ...order, discountMinor: 501 }, options)).toThrow(
      /reducere la nivel de comandă/,
    );
  });
});

/** Stornează linia în bucăți succesive; întoarce rândurile fiecărui storno. */
function stornoInPieces(source: StornoSourceLine, pieces: number[]) {
  const returned = new Map<string, StornoReturned>();
  return pieces.map((units) => {
    const storno = buildPartialStorno([source], returned, [
      { orderLineId: source.orderLineId, quantityTicks: BigInt(units) * 10_000n },
    ]);
    const product = storno.lines.find((l) => l.kind === "product")!;
    const done = returned.get(source.orderLineId) ?? {
      quantityTicks: 0n,
      lineTotalMinor: 0,
      taxMinor: 0,
    };
    returned.set(source.orderLineId, {
      quantityTicks: done.quantityTicks + product.quantityTicks,
      lineTotalMinor: done.lineTotalMinor + product.lineTotalMinor,
      taxMinor: done.taxMinor + product.taxMinor,
    });
    const part = (kind: string) => storno.lines.find((l) => l.kind === kind)?.lineTotalMinor ?? 0;
    return {
      gross: product.lineTotalMinor,
      discount: part("discount"),
      voucher: part("voucher"),
      total: storno.totalMinor,
    };
  });
}

const source = (
  units: number,
  unitPrice: number,
  discountMinor: number,
  voucherMinor = 0,
): StornoSourceLine => ({
  orderLineId: "A",
  sku: "SKU-A",
  title: "Produs A",
  unitName: "buc",
  quantityTicks: BigInt(units) * 10_000n,
  unitPriceMinor: unitPrice,
  lineTotalMinor: units * unitPrice,
  taxMinor: vat(units * unitPrice),
  taxRateBps: 2100,
  ...(discountMinor ? { discountMinor } : {}),
  ...(voucherMinor ? { voucherMinor } : {}),
});

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

describe("stornoul cu cupon", () => {
  it("retur parțial și apoi restul: reducerea se întoarce proporțional, suma dă exact ce s-a plătit", () => {
    const pieces = stornoInPieces(source(3, 3_333, 1_000), [1, 2]);
    expect(sum(pieces.map((p) => p.discount))).toBe(1_000);
    expect(sum(pieces.map((p) => p.total))).toBe(9_999 - 1_000);
  });

  it("cupon și voucher care acoperă toată linia: niciun storno negativ, oricum se împarte returul", () => {
    for (const units of [2, 3, 5, 7]) {
      const total = units * 13;
      for (let discount = 1; discount < total; discount += 1) {
        const voucher = total - discount;
        const pieces = stornoInPieces(source(units, 13, discount, voucher), Array(units).fill(1));
        for (const piece of pieces) {
          expect(piece.total).toBeGreaterThanOrEqual(0);
          expect(piece.discount).toBeGreaterThanOrEqual(0);
          expect(piece.voucher).toBeGreaterThanOrEqual(0);
        }
        expect(sum(pieces.map((p) => p.discount))).toBe(discount);
        expect(sum(pieces.map((p) => p.voucher))).toBe(voucher);
        expect(sum(pieces.map((p) => p.total))).toBe(0);
      }
    }
  });

  it("voucher peste o linie cu cupon: banii întorși pentru fiecare bucată nu depășesc ce s-a plătit în bani", () => {
    const pieces = stornoInPieces(source(4, 2_500, 1_000, 4_000), [1, 1, 1, 1]);
    expect(sum(pieces.map((p) => p.total))).toBe(10_000 - 1_000 - 4_000);
    expect(sum(pieces.map((p) => p.voucher))).toBe(4_000);
  });

  it("fără cupon, voucherul se stornează ca înainte (pe brutul liniei)", () => {
    const pieces = stornoInPieces(source(3, 1_000, 0, 1_000), [1, 1, 1]);
    expect(pieces.map((p) => p.voucher)).toEqual([333, 333, 334]);
  });
});
