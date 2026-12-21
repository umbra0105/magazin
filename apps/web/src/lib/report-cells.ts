import type { ReportCell, ReportColumn } from "@ecom/core";
import { formatMoney, formatMoneyInput } from "@/lib/money-input";
import { getMessages } from "@/messages";

const m = getMessages().admin.reports;

/**
 * Textele rapoartelor: etichetele coloanelor și textul fiecărei celule, la fel pe ecran și în export (un singur loc: ce se vede pe
 * ecran e ce se descarcă). Pe ecran sumele au moneda din setări; în export sunt «1234,56» (fără simbol, cu virgulă), ca Excel-ul
 * în română să le citească drept numere. Valorile codificate (motive de retur, tipuri de reducere, stări) se traduc din `messages`.
 */
export type ReportKey =
  "sales" | "stock" | "returns" | "discounts" | "vouchers" | "vat" | "customers" | "late";

export interface CellContext {
  report: ReportKey;
  /** Gruparea raportului de vânzări sau de retururi (schimbă sensul unor coloane și al etichetelor). */
  grouping?: string;
  currency: string;
  locale: string;
  mode: "screen" | "csv";
}

type Dictionary = Readonly<Record<string, string>>;

export function columnLabel(key: string, report: ReportKey, grouping?: string): string {
  if (
    report === "sales" &&
    key === "sales" &&
    ["product", "category", "brand"].includes(grouping ?? "")
  ) {
    return m.columns.salesLines;
  }
  if (report === "returns" && key === "label") {
    return grouping === "status" ? m.returns.groupings.status : m.returns.groupings.reason;
  }
  if (report === "sales" && key === "label") return m.groupings[(grouping ?? "county") as "county"];
  const labels = m.columns as Dictionary;
  return labels[key] ?? key;
}

function translated(context: CellContext, key: string, value: string): string {
  const lookup = (dictionary: Dictionary): string => dictionary[value] ?? value;
  switch (context.report) {
    case "returns":
      return lookup(
        (context.grouping === "status" ? m.returns.statuses : m.returns.reasons) as Dictionary,
      );
    case "discounts":
      return key === "type" ? lookup(m.discounts.discountTypes as Dictionary) : value;
    case "vouchers":
      return key === "type" ? lookup(m.discounts.voucherTypes as Dictionary) : value;
    case "customers":
      return lookup(m.customers.segments as Dictionary);
    case "stock":
      if (key === "state") return lookup(m.stock.states as Dictionary);
      if (key === "kind") return lookup(m.stock.kinds as Dictionary);
      if (key === "costState") {
        return value === "missing"
          ? m.stock.costMissing
          : value === "known"
            ? ""
            : m.stock.costNone;
      }
      return value;
    case "late":
      return key === "kind" ? lookup(m.late.kinds as Dictionary) : value;
    default:
      return value;
  }
}

export function cellText(column: ReportColumn, cell: ReportCell, context: CellContext): string {
  if (cell === null) {
    if (column.key === "label" && context.report === "sales") {
      const none = m.noLabel as Dictionary;
      return none[context.grouping ?? ""] ?? "";
    }
    if (column.key === "value" && context.report === "stock") return m.stock.costMissing;
    return "";
  }
  switch (column.kind) {
    case "money":
      return typeof cell === "number"
        ? context.mode === "csv"
          ? formatMoneyInput(cell)
          : formatMoney(cell, context.currency, context.locale)
        : String(cell);
    case "int":
      return typeof cell === "number"
        ? context.mode === "csv"
          ? String(cell)
          : cell.toLocaleString(context.locale)
        : String(cell);
    case "tenths":
      return typeof cell === "number"
        ? `${Math.trunc(cell / 10)},${Math.abs(cell % 10)}`
        : String(cell);
    case "quantity":
      return String(cell);
    default:
      return translated(context, column.key, String(cell));
  }
}
