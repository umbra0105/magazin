import type { Prisma, PrismaClient } from "@ecom/db";
import type { AuditInput } from "../audit/audit-service";
import { can, type PermissionSubject } from "../rbac/can";
import type { PermissionKey } from "../rbac/catalog";
import {
  LATE_SHIPMENT_KINDS,
  lateShipmentsTable,
  listLateShipments,
} from "../shipping/late-shipments";
import type { StockOverviewSettings } from "../inventory/stock-overview";
import {
  discountsReport,
  customersReport,
  returnsReport,
  vatReport,
  RETURN_GROUPINGS,
} from "./other-reports";
import { parsePeriodQuery } from "./period";
import {
  MAX_EXPORT_ROWS,
  type ReportCell,
  type ReportColumn,
  type ReportTable,
} from "./report-table";
import { SALES_GROUPINGS, salesReport } from "./sales-report";
import { STOCK_REPORT_VIEWS, stockReport, type UnitCostReader } from "./stock-report";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Exportul unui raport (Faza 20a), ca rânduri de text gata pentru funcția comună de CSV (`csvResponse`, UTF-16LE cu BOM, TAB: nu se
 * scrie CSV aici). Reguli:
 *  - ACEEAȘI permisiune ca raportul, verificată aici (și în serviciul fiecărui raport): fără ea nu iese niciun rând;
 *  - exportul se scrie în audit (cine, ce raport, ce filtre, câte rânduri; FĂRĂ conținutul rândurilor) ÎNAINTE de a întoarce rândurile:
 *    dacă auditul nu se poate scrie, nu se exportă nimic;
 *  - peste `MAX_EXPORT_ROWS` rânduri se refuză (`too_large`), nu se trunchiază;
 *  - aceleași cifre ca pe ecran: aceleași funcții de raport, fără paginare; textul celulelor vine de la apelant (`cell`), la fel ca pe ecran.
 */

export const EXPORT_REPORTS = [
  "sales",
  "stock",
  "returns",
  "discounts",
  "vouchers",
  "vat",
  "customers",
  "late",
] as const;
export type ExportReport = (typeof EXPORT_REPORTS)[number];

const REQUIRED: Readonly<Record<ExportReport, PermissionKey>> = {
  sales: "reports.read",
  stock: "reports.read",
  returns: "reports.read",
  discounts: "reports.read",
  vouchers: "reports.read",
  customers: "reports.read",
  late: "reports.read",
  vat: "reports.financial",
};

export interface ExportCellContext {
  report: ExportReport;
  grouping: string | undefined;
}

export interface ReportExportDeps {
  now: Date;
  timeZone: string;
  nonWorkingDates: readonly string[];
  lateAfterWorkdays: number;
  stock: StockOverviewSettings;
  /** Doar cu `reports.financial` și `products.cost.view`; altfel nu se apelează. */
  unitCosts?: UnitCostReader;
  audit: { record(input: AuditInput): Promise<void> };
  /** Eticheta unei coloane (antetul din fișier). */
  columnLabel(key: string, context: ExportCellContext): string;
  /** Textul unei celule, la fel ca pe ecran (sumele fără simbol, cu virgulă). */
  cell(column: ReportColumn, cell: ReportCell, context: ExportCellContext): string;
  totalLabel: string;
  /** Text adăugat la sfârșitul fișierului (raportul de TVA: «Informativ: nu este document fiscal…»). */
  informative: string;
  maxRows?: number;
}

export type ReportExportResult =
  | {
      ok: true;
      lines: string[][];
      rowCount: number;
      period: { from: string; to: string } | null;
      grouping: string | undefined;
    }
  | { ok: false; reason: "invalid" | "forbidden" | "too_large" };

const first = (query: Readonly<Record<string, string | undefined>>, key: string) => query[key];

export async function prepareReportExport(
  db: Db,
  subject: PermissionSubject | null,
  report: string,
  query: Readonly<Record<string, string | undefined>>,
  deps: ReportExportDeps,
): Promise<ReportExportResult> {
  if (!(EXPORT_REPORTS as readonly string[]).includes(report))
    return { ok: false, reason: "invalid" };
  const key = report as ExportReport;
  if (!subject || !can(subject, REQUIRED[key]) || !can(subject, "reports.read")) {
    return { ok: false, reason: "forbidden" };
  }
  const parsed = parsePeriodQuery(query, deps.timeZone, deps.now);
  const needsPeriod = key !== "stock" && key !== "late";
  if (needsPeriod && !parsed.period) return { ok: false, reason: "invalid" };
  const period = parsed.period;
  const maxRows = deps.maxRows ?? MAX_EXPORT_ROWS;

  const filters: Record<string, string> = {};
  let grouping: string | undefined;
  let table: ReportTable;
  let informative = false;
  if (needsPeriod && period) {
    filters["de"] = period.firstDay;
    filters["pana"] = period.lastDay;
  }
  switch (key) {
    case "sales": {
      const chosen = SALES_GROUPINGS.find((g) => g === first(query, "grupare")) ?? "day";
      grouping = chosen;
      filters["grupare"] = chosen;
      table = (
        await salesReport(db, subject, {
          period: period!,
          grouping: chosen,
          timeZone: deps.timeZone,
          all: true,
        })
      ).table;
      break;
    }
    case "returns": {
      const chosen = RETURN_GROUPINGS.find((g) => g === first(query, "grupare")) ?? "reason";
      grouping = chosen;
      filters["grupare"] = chosen;
      table = await returnsReport(db, subject, { period: period!, grouping: chosen });
      break;
    }
    case "discounts":
      table = (await discountsReport(db, subject, { period: period!, all: true })).discounts;
      break;
    case "vouchers":
      table = (await discountsReport(db, subject, { period: period!, all: true })).vouchers;
      break;
    case "customers":
      table = await customersReport(db, subject, { period: period! });
      break;
    case "vat":
      table = (await vatReport(db, subject, { period: period! })).table;
      informative = true;
      break;
    case "stock": {
      const view = STOCK_REPORT_VIEWS.find((v) => v === first(query, "vedere")) ?? "all";
      filters["vedere"] = view;
      const withValue = can(subject, "reports.financial") && can(subject, "products.cost.view");
      table = (
        await stockReport(db, subject, {
          view,
          all: true,
          settings: deps.stock,
          ...(withValue && deps.unitCosts ? { unitCosts: deps.unitCosts } : {}),
        })
      ).table;
      break;
    }
    case "late": {
      const kind = LATE_SHIPMENT_KINDS.find((k) => k === first(query, "fel"));
      const carrier = first(query, "curier")?.trim() || undefined;
      if (kind) filters["fel"] = kind;
      if (carrier) filters["curier"] = carrier;
      const rows = await listLateShipments(
        db,
        subject,
        {
          timeZone: deps.timeZone,
          nonWorkingDates: deps.nonWorkingDates,
          lateAfterWorkdays: deps.lateAfterWorkdays,
        },
        deps.now,
        { ...(kind ? { kind } : {}), ...(carrier ? { carrier } : {}) },
      );
      table = lateShipmentsTable(rows, deps.timeZone);
      break;
    }
  }
  if (table.rows.length > maxRows) return { ok: false, reason: "too_large" };

  // auditul ÎNAINTE de rânduri: fără urmă nu se exportă nimic (și fără conținutul rândurilor)
  await deps.audit.record({
    actorId: subject.userId,
    actorLabel: subject.email,
    action: "report.export",
    entity: "report",
    entityId: key,
    after: { report: key, filters, rows: table.rows.length },
  });

  const context: ExportCellContext = { report: key, grouping };
  const lines: string[][] = [
    table.columns.map((column) => deps.columnLabel(column.key, context)),
    ...table.rows.map((row) =>
      table.columns.map((column) => deps.cell(column, row[column.key] ?? null, context)),
    ),
  ];
  if (table.totals) {
    const totals = table.totals;
    lines.push(
      table.columns.map((column, index) =>
        index === 0 ? deps.totalLabel : deps.cell(column, totals[column.key] ?? null, context),
      ),
    );
  }
  if (informative) lines.push([], [deps.informative]);
  return {
    ok: true,
    lines,
    rowCount: table.rows.length,
    period: period ? { from: period.firstDay, to: period.lastDay } : null,
    grouping,
  };
}
