import {
  LATE_SHIPMENT_KINDS,
  MAX_EXPORT_ROWS,
  RETURN_GROUPINGS,
  SALES_GROUPINGS,
  STOCK_REPORT_VIEWS,
  can,
  discountsReport,
  csvResponse,
  customersReport,
  lateShipmentsTable,
  listLateShipments,
  returnsReport,
  salesReport,
  stockReport,
  vatReport,
  type PermissionKey,
  type ReportPeriod,
  type ReportTable,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { getAudit } from "@/lib/admin-writes";
import { unitCostReaderFor } from "@/lib/purchase-price";
import { cellText, columnLabel, type ReportKey } from "@/lib/report-cells";
import { one, parsePeriodParams } from "@/lib/report-params";
import { getSettings } from "@/lib/services";
import { getCurrentSubject } from "@/lib/session";
import { getMessages } from "@/messages";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const m = getMessages().admin.reports;

const text = (status: number, message: string): Response =>
  new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/** Raportul → permisiunea cerută (aceeași ca a ecranului raportului; verificată și în serviciu). */
const REQUIRED: Record<string, PermissionKey> = {
  sales: "reports.read",
  stock: "reports.read",
  returns: "reports.read",
  discounts: "reports.read",
  vouchers: "reports.read",
  customers: "reports.read",
  late: "reports.read",
  vat: "reports.financial",
};

/**
 * Exportul CSV al unui raport, DOAR prin `csvResponse` (UTF-16LE cu BOM, TAB). Cere ACEEAȘI permisiune ca raportul (verificată aici și
 * în serviciu; fără ea nu pleacă niciun octet). Fiecare export se scrie în audit (cine, ce raport, ce filtre, câte rânduri; fără
 * conținutul rândurilor) ÎNAINTE de descărcare: dacă auditul nu se poate scrie, exportul nu se face. Peste 100.000 de rânduri se refuză
 * cu un mesaj clar, nu se trunchiază. Aceleași cifre ca pe ecran (aceleași funcții), cu sumele în «1234,56». Adresa conține doar
 * raportul și filtrele.
 */
export async function GET(request: Request): Promise<Response> {
  const subject = await getCurrentSubject();
  const url = new URL(request.url);
  const report = url.searchParams.get("raport") ?? "";
  const required = REQUIRED[report];
  if (!required) return text(404, m.export.invalid);
  if (!subject || !can(subject, required) || !can(subject, "reports.read")) {
    return text(403, m.export.forbidden);
  }

  const settings = getSettings();
  const regional = await settings.getGroup("regional");
  const db = getDb();
  const now = new Date();
  const params = Object.fromEntries(url.searchParams.entries());
  const parsed = parsePeriodParams(params, regional.timezone, now);
  const needsPeriod = report !== "stock" && report !== "late";
  if (needsPeriod && !parsed.period) return text(400, m.export.invalid);
  const period = parsed.period as ReportPeriod;

  let table: ReportTable;
  let grouping: string | undefined;
  const filters: Record<string, string> = {};
  let extraRows: string[][] = [];
  try {
    if (needsPeriod) {
      filters["de"] = period.firstDay;
      filters["pana"] = period.lastDay;
    }
    switch (report) {
      case "sales": {
        const g = SALES_GROUPINGS.find((x) => x === one(params["grupare"])) ?? "day";
        grouping = g;
        filters["grupare"] = g;
        table = (
          await salesReport(db, subject, {
            period,
            grouping: g,
            timeZone: regional.timezone,
            all: true,
          })
        ).table;
        break;
      }
      case "returns": {
        const g = RETURN_GROUPINGS.find((x) => x === one(params["grupare"])) ?? "reason";
        grouping = g;
        filters["grupare"] = g;
        table = await returnsReport(db, subject, { period, grouping: g });
        break;
      }
      case "discounts":
        table = (await discountsReport(db, subject, { period, all: true })).discounts;
        break;
      case "vouchers":
        table = (await discountsReport(db, subject, { period, all: true })).vouchers;
        break;
      case "customers":
        table = await customersReport(db, subject, { period });
        break;
      case "vat": {
        table = (await vatReport(db, subject, { period })).table;
        extraRows = [[], [m.export.informativeRow]];
        break;
      }
      case "stock": {
        const view = STOCK_REPORT_VIEWS.find((x) => x === one(params["vedere"])) ?? "all";
        filters["vedere"] = view;
        const inventory = await settings.getGroup("inventory");
        const withValue = can(subject, "reports.financial") && can(subject, "products.cost.view");
        table = (
          await stockReport(db, subject, {
            view,
            all: true,
            settings: {
              defaultLowStockSteps: inventory.lowStockSteps,
              defaultLeadTimeDays: inventory.defaultLeadTimeDays,
            },
            ...(withValue ? { unitCosts: unitCostReaderFor(subject) } : {}),
          })
        ).table;
        break;
      }
      default: {
        const shipping = await settings.getGroup("shipping");
        const kind = LATE_SHIPMENT_KINDS.find((x) => x === one(params["fel"]));
        const carrier = one(params["curier"])?.trim() || undefined;
        if (kind) filters["fel"] = kind;
        if (carrier) filters["curier"] = carrier;
        const rows = await listLateShipments(
          db,
          subject,
          {
            timeZone: regional.timezone,
            nonWorkingDates: regional.nonWorkingDates,
            lateAfterWorkdays: shipping.lateAfterWorkdays,
          },
          now,
          { ...(kind ? { kind } : {}), ...(carrier ? { carrier } : {}) },
        );
        table = lateShipmentsTable(rows, regional.timezone);
      }
    }
  } catch (error) {
    const code = (error as { code?: string } | null)?.code ?? "";
    if (code === "REPORT_PERIOD_INVALID" || code === "REPORT_PERIOD_TOO_LONG") {
      return text(400, m.export.invalid);
    }
    if (code === "AUTH_FORBIDDEN" || code === "AUTH_UNAUTHENTICATED") {
      return text(403, m.export.forbidden);
    }
    throw error;
  }

  if (table.rows.length > MAX_EXPORT_ROWS) return text(413, m.export.tooLarge);

  // auditul ÎNAINTE de octeți: fără urmă nu se descarcă nimic (fără conținutul rândurilor)
  await getAudit().record({
    actorId: subject.userId,
    actorLabel: subject.email,
    action: "report.export",
    entity: "report",
    entityId: report,
    after: { report, filters, rows: table.rows.length },
  });

  const context = {
    report: report as ReportKey,
    ...(grouping ? { grouping } : {}),
    currency: regional.currency,
    locale: regional.locale,
    mode: "csv" as const,
  };
  const lines: string[][] = [
    table.columns.map((column) => columnLabel(column.key, report as ReportKey, grouping)),
    ...table.rows.map((row) =>
      table.columns.map((column) => cellText(column, row[column.key] ?? null, context)),
    ),
  ];
  if (table.totals) {
    const totals = table.totals;
    lines.push(
      table.columns.map((column, index) =>
        index === 0 ? m.table.totals : cellText(column, totals[column.key] ?? null, context),
      ),
    );
  }
  lines.push(...extraRows);
  const stamp = parsed.period
    ? `${parsed.period.firstDay}_${parsed.period.lastDay}`
    : now.toISOString().slice(0, 10);
  const base = (m.export.fileNames as Record<string, string>)[report] ?? report;
  return csvResponse(lines, `${base}${grouping ? `-${grouping}` : ""}-${stamp}.csv`);
}
