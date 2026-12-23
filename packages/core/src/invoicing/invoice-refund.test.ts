import { describe, expect, it } from "vitest";
import { vatFromGross } from "@ecom/shared";
import {
  InvoiceDraftError,
  buildRefundStorno,
  buildRemainderStorno,
  negateLines,
  openRefunds,
  toDocLines,
  type StornoEarlierLine,
  type StornoParentLine,
} from "./invoice-draft";

/**
 * Rambursarea parțială de bani, fără retur (mini-faza oblio, decizia 2026-12-23): o singură linie pe storno, cu TVA din brut la
 * cota facturii; stornoul de rest păstrează marfa și scade banii deja rambursați. Funcții pure.
 */
const labels = { title: "Deja rambursat", unitName: "buc" };

const product = (over: Partial<StornoParentLine> = {}): StornoParentLine => ({
  kind: "product",
  orderLineId: "l1",
  sku: "A",
  title: "Pompă",
  unitName: "buc",
  quantityTicks: 20_000n,
  unitPriceMinor: 10_000,
  lineTotalMinor: 20_000,
  netMinor: 16_529,
  taxMinor: 3_471,
  taxRateBps: 2100,
  ...over,
});

const money = (amountMinor: number, kind = "refund"): StornoEarlierLine => ({
  kind,
  orderLineId: null,
  quantityTicks: 10_000n,
  lineTotalMinor: amountMinor,
  taxMinor: vatFromGross(amountMinor, 2100),
});

describe("buildRefundStorno: stornoul unei rambursări de bani", () => {
  const input = {
    amountMinor: 5_000,
    stornoedMinor: 0,
    invoiceTotalMinor: 20_000,
    taxRateBps: 2100,
    title: "Rambursare parțială",
    unitName: "buc",
  };

  it("o singură linie, o bucată, TVA extras din brut, fără stoc", () => {
    const storno = buildRefundStorno(input);
    expect(storno.totalMinor).toBe(5_000);
    expect(storno.taxMinor).toBe(868);
    expect(storno.lines).toEqual([
      {
        kind: "refund",
        orderLineId: null,
        sku: null,
        title: "Rambursare parțială",
        unitName: "buc",
        quantityTicks: 10_000n,
        unitPriceMinor: 5_000,
        lineTotalMinor: 5_000,
        netMinor: 4_132,
        taxMinor: 868,
        taxRateBps: 2100,
        dischargeStock: false,
      },
    ]);
  });

  it("pleacă spre furnizor cu cantitate și sumă negative", () => {
    const [sent] = toDocLines(negateLines(buildRefundStorno(input).lines));
    expect(sent).toMatchObject({
      quantityTicks: -10_000n,
      unitPriceMinor: 5_000,
      lineTotalMinor: -5_000,
      taxMinor: -868,
      code: null,
      dischargeStock: false,
    });
  });

  it("exact cât a rămas nestornat: acceptat; cu un ban în plus: refuzat", () => {
    expect(buildRefundStorno({ ...input, stornoedMinor: 15_000 }).totalMinor).toBe(5_000);
    expect(() => buildRefundStorno({ ...input, stornoedMinor: 15_001 })).toThrowError(
      InvoiceDraftError,
    );
  });

  it("sumă zero sau negativă: refuzată", () => {
    expect(() => buildRefundStorno({ ...input, amountMinor: 0 })).toThrowError(InvoiceDraftError);
    expect(() => buildRefundStorno({ ...input, amountMinor: -1 })).toThrowError(InvoiceDraftError);
  });
});

describe("openRefunds: banii stornați și încă nescăzuți dintr-un storno de marfă", () => {
  it("rambursările minus ce s-a scăzut deja", () => {
    expect(openRefunds([money(5_000), money(2_000), money(3_000, "refund_offset")])).toEqual({
      totalMinor: 4_000,
      taxMinor: 868 + 347 - 521,
    });
    expect(openRefunds([])).toEqual({ totalMinor: 0, taxMinor: 0 });
  });
});

describe("stornoul de rest după o rambursare de bani", () => {
  it("marfa întreagă și un rând «Deja rambursat»; totalul și TVA-ul închid factura exact", () => {
    const rest = buildRemainderStorno([product()], [money(5_000)], labels);
    expect(rest.lines.map((l) => [l.kind, l.quantityTicks, l.lineTotalMinor, l.taxMinor])).toEqual([
      ["product", 20_000n, 20_000, 3_471],
      ["refund_offset", 10_000n, 5_000, 868],
    ]);
    expect(rest.totalMinor).toBe(15_000);
    expect(rest.taxMinor).toBe(3_471 - 868);
    const sent = toDocLines(negateLines(rest.lines));
    expect(sent.map((l) => [l.name, l.quantityTicks, l.lineTotalMinor])).toEqual([
      ["Pompă", -20_000n, -20_000],
      ["Deja rambursat", 10_000n, 5_000],
    ]);
  });

  it("după un retur și o rambursare: marfa rămasă, minus banii", () => {
    const returned: StornoEarlierLine = {
      kind: "product",
      orderLineId: "l1",
      quantityTicks: 10_000n,
      lineTotalMinor: 10_000,
      taxMinor: 1_736,
    };
    const rest = buildRemainderStorno([product()], [returned, money(3_000)], labels);
    expect(rest.totalMinor).toBe(20_000 - 10_000 - 3_000);
  });

  it("toți banii deja stornați: nu rămâne nimic de stornat", () => {
    const rest = buildRemainderStorno([product()], [money(20_000)], labels);
    expect(rest).toEqual({ lines: [], totalMinor: 0, taxMinor: 0 });
  });

  it("bani peste marfa rămasă: refuzat", () => {
    const returned: StornoEarlierLine = {
      kind: "product",
      orderLineId: "l1",
      quantityTicks: 10_000n,
      lineTotalMinor: 10_000,
      taxMinor: 1_736,
    };
    expect(() => buildRemainderStorno([product()], [returned, money(10_001)], labels)).toThrowError(
      InvoiceDraftError,
    );
  });

  it("factură cu două cote de TVA: rândul de scădere nu are o cotă sigură, deci refuz", () => {
    const parent = [
      product(),
      product({ orderLineId: "l2", sku: "B", taxRateBps: 900, taxMinor: 1_651 }),
    ];
    expect(() => buildRemainderStorno(parent, [money(1_000)], labels)).toThrowError(
      InvoiceDraftError,
    );
  });
});
