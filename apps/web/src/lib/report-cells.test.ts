import { describe, expect, it } from "vitest";
import type { ReportColumn } from "@ecom/core";
import { cellText, columnLabel, type CellContext } from "./report-cells";

/**
 * Textul rapoartelor: aceleași celule pe ecran și în export. Pe ecran sumele au moneda; în export sunt «1234,56» (fără simbol, cu virgulă).
 */
const col = (key: string, kind: ReportColumn["kind"], financial = false): ReportColumn => ({
  key,
  kind,
  financial,
});
const ctx = (over: Partial<CellContext> = {}): CellContext => ({
  report: "sales",
  currency: "RON",
  locale: "ro-RO",
  mode: "csv",
  ...over,
});

describe("celulele", () => {
  it("sumele în export: fără simbol, cu virgulă, fără separator de mii", () => {
    expect(cellText(col("sales", "money", true), 123456, ctx())).toBe("1234,56");
    expect(cellText(col("sales", "money", true), 5, ctx())).toBe("0,05");
    expect(cellText(col("sales", "money", true), 0, ctx())).toBe("0,00");
    expect(cellText(col("sales", "money", true), -250, ctx())).toBe("-2,50");
  });

  it("sumele pe ecran: cu moneda din setări", () => {
    const text = cellText(col("sales", "money", true), 123456, ctx({ mode: "screen" }));
    expect(text).toContain("1.234,56");
    expect(text).toContain("RON");
  });

  it("numerele întregi: fără separator în export, cu separator pe ecran", () => {
    expect(cellText(col("orders", "int"), 12345, ctx())).toBe("12345");
    expect(cellText(col("orders", "int"), 12345, ctx({ mode: "screen" }))).toBe("12.345");
  });

  it("valori goale: eticheta grupei lipsă la județ, categorie și brand; «cost lipsă» la stoc", () => {
    expect(cellText(col("label", "text"), null, ctx({ grouping: "county" }))).toBe(
      "Fără adresă de livrare",
    );
    expect(cellText(col("label", "text"), null, ctx({ grouping: "category" }))).toBe(
      "Fără categorie",
    );
    expect(cellText(col("label", "text"), null, ctx({ grouping: "brand" }))).toBe("Fără brand");
    expect(cellText(col("value", "money", true), null, ctx({ report: "stock" }))).toBe(
      "cost lipsă",
    );
    expect(cellText(col("title", "text"), null, ctx())).toBe("");
  });

  it("codurile se traduc: motive și stări de retur, tipuri de reducere, voucher, segmente, stări de stoc, felul coletului", () => {
    expect(
      cellText(col("label", "text"), "defective", ctx({ report: "returns", grouping: "reason" })),
    ).toBe("Produs defect");
    expect(
      cellText(col("label", "text"), "refunded", ctx({ report: "returns", grouping: "status" })),
    ).toBe("Rambursat");
    expect(cellText(col("type", "text"), "free_shipping", ctx({ report: "discounts" }))).toBe(
      "Transport gratuit",
    );
    expect(cellText(col("type", "text"), "redeem", ctx({ report: "vouchers" }))).toBe("Folosiri");
    expect(cellText(col("segment", "text"), "new", ctx({ report: "customers" }))).toBe(
      "Clienți noi",
    );
    expect(cellText(col("state", "text"), "out_of_stock", ctx({ report: "stock" }))).toBe(
      "Epuizat",
    );
    expect(cellText(col("kind", "text"), "not_delivered", ctx({ report: "late" }))).toBe(
      "Nelivrat",
    );
    // o valoare necunoscută rămâne cum e (nu dispare)
    expect(cellText(col("type", "text"), "nou", ctx({ report: "vouchers" }))).toBe("nou");
  });

  it("etichetele coloanelor: «Vânzări» devine «Valoare linii» la produs, categorie și brand", () => {
    expect(columnLabel("sales", "sales", "day")).toBe("Vânzări");
    for (const grouping of ["product", "category", "brand"]) {
      expect(columnLabel("sales", "sales", grouping)).toBe("Valoare linii");
    }
    expect(columnLabel("label", "returns", "status")).toBe("Pe stare");
    expect(columnLabel("label", "sales", "county")).toBe("Pe județ (livrare)");
    expect(columnLabel("necunoscut", "sales")).toBe("necunoscut");
  });
});
