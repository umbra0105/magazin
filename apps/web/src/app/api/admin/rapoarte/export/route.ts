import { can, csvResponse, prepareReportExport } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getAudit } from "@/lib/admin-writes";
import { unitCostReaderFor } from "@/lib/purchase-price";
import { cellText, columnLabel, type ReportKey } from "@/lib/report-cells";
import { getSettings } from "@/lib/services";
import { getCurrentSubject } from "@/lib/session";
import { getMessages } from "@/messages";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const m = getMessages().admin.reports;

const text = (status: number, message: string): Response =>
  new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/**
 * Exportul CSV al unui raport, DOAR prin `csvResponse` (UTF-16LE cu BOM, TAB). Toată logica (permisiunea raportului, auditul înainte de
 * rânduri, limita de 100.000 de rânduri, aceleași cifre ca pe ecran) e în `prepareReportExport` din core; aici se leagă setările, textele
 * și răspunsul. Adresa conține doar raportul și filtrele (nicio dată personală).
 */
export async function GET(request: Request): Promise<Response> {
  const subject = await getCurrentSubject();
  if (!subject || !can(subject, "reports.read")) return text(403, m.export.forbidden);
  const url = new URL(request.url);
  const report = url.searchParams.get("raport") ?? "";
  const query = Object.fromEntries(url.searchParams.entries());

  const settings = getSettings();
  const [regional, inventory, shipping] = await Promise.all([
    settings.getGroup("regional"),
    settings.getGroup("inventory"),
    settings.getGroup("shipping"),
  ]);
  const result = await prepareReportExport(getDb(), subject, report, query, {
    now: new Date(),
    timeZone: regional.timezone,
    nonWorkingDates: regional.nonWorkingDates,
    lateAfterWorkdays: shipping.lateAfterWorkdays,
    stock: {
      defaultLowStockSteps: inventory.lowStockSteps,
      defaultLeadTimeDays: inventory.defaultLeadTimeDays,
    },
    unitCosts: unitCostReaderFor(subject),
    audit: getAudit(),
    columnLabel: (key, context) => columnLabel(key, context.report as ReportKey, context.grouping),
    cell: (column, cell, context) =>
      cellText(column, cell, {
        report: context.report as ReportKey,
        ...(context.grouping ? { grouping: context.grouping } : {}),
        currency: regional.currency,
        locale: regional.locale,
        mode: "csv",
      }),
    totalLabel: m.table.totals,
    informative: m.export.informativeRow,
  });
  if (!result.ok) {
    if (result.reason === "forbidden") return text(403, m.export.forbidden);
    if (result.reason === "too_large") return text(413, m.export.tooLarge);
    return text(report ? 400 : 404, m.export.invalid);
  }
  const stamp = result.period
    ? `${result.period.from}_${result.period.to}`
    : new Date().toISOString().slice(0, 10);
  const base = (m.export.fileNames as Record<string, string>)[report] ?? report;
  return csvResponse(
    result.lines,
    `${base}${result.grouping ? `-${result.grouping}` : ""}-${stamp}.csv`,
  );
}
