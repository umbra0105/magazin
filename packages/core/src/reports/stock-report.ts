import type { Prisma, PrismaClient } from "@ecom/db";
import {
  exactFromMinor,
  formatQuantity,
  lineByUnitPrice,
  minorToNumber,
  roundHalfUp,
  type Quantity,
} from "@ecom/shared";
import {
  buildStockOverviewRow,
  type StockOverviewRow,
  type StockOverviewSettings,
} from "../inventory/stock-overview";
import { createPrismaStockOverviewStore } from "../inventory/stock-overview-store";
import type { PermissionSubject } from "../rbac/can";
import {
  clampPage,
  col,
  reportAccess,
  type ReportCell,
  type ReportRow,
  type ReportTable,
} from "./report-table";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Raportul «Stoc» (Faza 20a): cantitățile pe depozit și pe variantă, produsele sub prag și cele fără stoc, și — doar cu
 * `reports.financial` ȘI `products.cost.view` — valoarea inventarului din costurile deja înregistrate.
 *
 * Stocul se citește cu ACELEAȘI funcții ca ecranul Stoc (`loadSources` + `buildStockOverviewRow`): «Disponibil = Fizică − Angajat −
 * Rezervat», «sub prag», «epuizat» și «rest nevandabil» au o singură definiție în program. Citirea e plafonată (`maxRows`, implicit
 * 5000 de variante) și raportul spune când plafonul a tăiat lista (`truncated`), nu o taie în tăcere. Permisiunea: `reports.read`
 * (nu cere `inventory.read`: Contabilul vede raportul fără să poată modifica stocul).
 *
 * ⚠️ Costul de achiziție: acest fișier NU îl citește. Valoarea vine dintr-o funcție primită ca argument (`unitCosts`), pe care aplicația
 * o construiește din serviciul autorizat al costului; funcția nu se apelează fără ambele permisiuni. Un rând fără cost nu are
 * valoare 0: spune «cost lipsă» (`costState` = `missing`).
 */

export const STOCK_REPORT_VIEWS = ["all", "low", "out"] as const;
export type StockReportView = (typeof STOCK_REPORT_VIEWS)[number];
export const STOCK_REPORT_MAX_ROWS = 5000;

export type UnitCostReader = (
  variantIds: readonly string[],
) => Promise<ReadonlyMap<string, number | null>>;

export interface StockReportInput {
  view: StockReportView;
  settings: StockOverviewSettings;
  warehouseId?: string;
  /** Doar cu `reports.financial` și `products.cost.view`; altfel nu se apelează. */
  unitCosts?: UnitCostReader;
  page?: number;
  pageSize?: number;
  /** Fără paginare (export): toate rândurile potrivite. */
  all?: boolean;
  maxRows?: number;
}

export interface StockReportSummary {
  warehouse: { id: string; name: string };
  /** Variante gestionate (cu cantități), la sub prag, epuizate și doar cu rest nevandabil. */
  managed: number;
  belowThreshold: number;
  outOfStock: number;
  remainderOnly: number;
  truncated: boolean;
  /** Doar cu ambele permisiuni: valoarea inventarului (rotunjită o dată pe rând) și câte rânduri n-au cost. */
  valueMinor?: number;
  missingCost?: number;
}

export interface StockReport {
  summary: StockReportSummary;
  table: ReportTable;
}

const q = (value: Quantity | null): string | null =>
  value === null ? null : formatQuantity(value);

export async function stockReport(
  db: Db,
  subject: PermissionSubject | null,
  input: StockReportInput,
): Promise<StockReport> {
  const access = reportAccess(subject);
  const store = createPrismaStockOverviewStore(db);
  const warehouse = input.warehouseId
    ? await store.warehouse(input.warehouseId)
    : await store.defaultWarehouse();
  if (!warehouse) throw new RangeError("Depozitul nu există");
  const maxRows = input.maxRows ?? STOCK_REPORT_MAX_ROWS;
  const sources = await store.loadSources({ warehouseId: warehouse.id, limit: maxRows + 1 });
  const truncated = sources.length > maxRows;
  const built: StockOverviewRow[] = sources
    .slice(0, maxRows)
    .map((source) => buildStockOverviewRow(source, input.settings));
  const matching = built.filter((row) =>
    input.view === "low"
      ? row.lowStock
      : input.view === "out"
        ? row.kind === "managed" && row.lowStockReason === "out_of_stock"
        : true,
  );
  const valued = access.financial && access.cost && input.unitCosts !== undefined;
  const { page, pageSize, offset } = clampPage(input.page, input.pageSize);
  const slice = input.all ? matching : matching.slice(offset, offset + pageSize);
  const managedAll = built.filter((row) => row.kind === "managed");

  // costul se cere pentru TOATE rândurile gestionate cu stoc (valoarea inventarului), nu doar pentru pagină
  const costs: ReadonlyMap<string, number | null> =
    valued && input.unitCosts
      ? await input.unitCosts(managedAll.filter((r) => r.physical !== null).map((r) => r.variantId))
      : new Map();
  const valueOf = (
    row: StockOverviewRow,
  ): { value: number | null; state: "known" | "missing" | "none" } => {
    if (!valued || row.kind !== "managed" || row.physical === null)
      return { value: null, state: "none" };
    const cost = costs.get(row.variantId);
    if (cost === undefined || cost === null) return { value: null, state: "missing" };
    return {
      value: minorToNumber(roundHalfUp(lineByUnitPrice(exactFromMinor(cost), row.physical))),
      state: "known",
    };
  };
  let valueMinor = 0;
  let missingCost = 0;
  if (valued) {
    for (const row of managedAll) {
      const v = valueOf(row);
      if (v.state === "known") valueMinor += v.value ?? 0;
      else if (v.state === "missing") missingCost++;
    }
  }

  const rows: ReportRow[] = slice.map((row) => {
    const v = valueOf(row);
    const base: Record<string, ReportCell> = {
      sku: row.sku,
      product: row.variantLabel ? `${row.productTitle} · ${row.variantLabel}` : row.productTitle,
      unit: row.unit.symbol,
      kind: row.kind,
      physical: q(row.physical),
      committed: q(row.committed),
      reserved: q(row.reserved),
      available: q(row.available),
      state: row.lowStockReason ?? row.state,
    };
    if (valued) {
      base["costState"] = v.state;
      base["value"] = v.value;
    }
    return base;
  });
  const table: ReportTable = {
    columns: [
      col("sku", "text"),
      col("product", "text"),
      col("unit", "text"),
      col("kind", "text"),
      col("physical", "quantity"),
      col("committed", "quantity"),
      col("reserved", "quantity"),
      col("available", "quantity"),
      col("state", "text"),
      ...(valued ? [col("costState", "text", true), col("value", "money", true)] : []),
    ],
    rows,
    totals: null,
    total: matching.length,
    page: input.all ? 1 : page,
    pageSize: input.all ? rows.length : pageSize,
  };
  return {
    summary: {
      warehouse: { id: warehouse.id, name: warehouse.name },
      managed: managedAll.length,
      belowThreshold: built.filter((r) => r.lowStockReason === "below_threshold").length,
      outOfStock: built.filter((r) => r.lowStockReason === "out_of_stock").length,
      remainderOnly: built.filter((r) => r.lowStockReason === "remainder_only").length,
      truncated,
      ...(valued ? { valueMinor, missingCost } : {}),
    },
    table,
  };
}
