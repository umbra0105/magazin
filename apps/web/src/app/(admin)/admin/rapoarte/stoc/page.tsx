import type { Metadata } from "next";
import Link from "next/link";
import { STOCK_REPORT_VIEWS, can, stockReport, type StockReportView } from "@ecom/core";
import { getDb } from "@ecom/db";
import { cn, filterChipClass } from "@ecom/ui";
import { PageHeader } from "@/components/admin/page-header";
import { ExportLink, Indicator } from "@/components/admin/reports/report-bits";
import { ReportTableView } from "@/components/admin/reports/report-table-view";
import { requireAdmin } from "@/lib/admin-page";
import { formatMoney } from "@/lib/money-input";
import { unitCostReaderFor } from "@/lib/purchase-price";
import { cellText, columnLabel } from "@/lib/report-cells";
import { one, type SearchParams } from "@/lib/report-params";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.reports;

export const metadata: Metadata = { title: m.stock.title };
export const dynamic = "force-dynamic";

const BASE = "/admin/rapoarte/stoc";

/**
 * Raportul «Stoc»: cantități, produse sub prag și fără stoc (aceeași definiție ca pagina Stoc, fără să ceară `inventory.read`).
 * Valoarea inventarului apare DOAR cu `reports.financial` ȘI `products.cost.view`; fără cost înregistrat rândul spune «cost lipsă».
 */
export default async function StockReportPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const subject = await requireAdmin({ permission: "reports.read" });
  const params = await searchParams;
  const settings = getSettings();
  const [regional, inventory] = await Promise.all([
    settings.getGroup("regional"),
    settings.getGroup("inventory"),
  ]);
  const view: StockReportView =
    STOCK_REPORT_VIEWS.find((v) => v === one(params["vedere"])) ?? "all";
  const page = Number.parseInt(one(params["pagina"]) ?? "1", 10) || 1;
  const withValue = can(subject, "reports.financial") && can(subject, "products.cost.view");
  let report = null;
  let failed = false;
  try {
    report = await stockReport(getDb(), subject, {
      view,
      page,
      settings: {
        defaultLowStockSteps: inventory.lowStockSteps,
        defaultLeadTimeDays: inventory.defaultLeadTimeDays,
      },
      ...(withValue ? { unitCosts: unitCostReaderFor(subject) } : {}),
    });
  } catch {
    failed = true;
  }
  const hrefFor = (target: number) => `${BASE}?vedere=${view}&pagina=${target}`;
  const summary = report?.summary;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.stock.title} description={m.stock.description} />
      <nav aria-label={m.stock.title} className="flex flex-wrap gap-2">
        {STOCK_REPORT_VIEWS.map((v) => (
          <Link
            key={v}
            href={`${BASE}?vedere=${v}`}
            aria-current={v === view ? "true" : undefined}
            className={cn(
              filterChipClass,
              "min-h-11 md:min-h-8",
              v === view && "bg-surface-hover font-semibold text-ink",
            )}
          >
            {m.stock.views[v]}
          </Link>
        ))}
      </nav>
      {failed && (
        <p
          role="alert"
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {m.loadFailed}
        </p>
      )}
      {summary && (
        <>
          <p className="text-label text-ink-secondary">
            {m.stock.warehouse(summary.warehouse.name)}
          </p>
          <section
            aria-label={m.stock.title}
            className="grid grid-cols-2 gap-3 lg:grid-cols-4"
            data-report-cards
          >
            <Indicator
              label={m.stock.cards.managed}
              value={summary.managed.toLocaleString(regional.locale)}
              tone="cyan"
            />
            <Indicator
              label={m.stock.cards.belowThreshold}
              value={summary.belowThreshold.toLocaleString(regional.locale)}
              tone="peach"
            />
            <Indicator
              label={m.stock.cards.outOfStock}
              value={summary.outOfStock.toLocaleString(regional.locale)}
              tone="peach"
            />
            <Indicator
              label={m.stock.cards.remainderOnly}
              value={summary.remainderOnly.toLocaleString(regional.locale)}
              tone="indigo"
            />
            {summary.valueMinor !== undefined && (
              <Indicator
                label={m.stock.cards.value}
                value={formatMoney(summary.valueMinor, regional.currency, regional.locale)}
                detail={m.stock.valueHelp}
                tone="green"
              />
            )}
            {summary.missingCost !== undefined && (
              <Indicator
                label={m.stock.cards.missingCost}
                value={summary.missingCost.toLocaleString(regional.locale)}
                tone="indigo"
              />
            )}
          </section>
          {summary.truncated && (
            <p role="note" className="rounded-lg bg-surface-subtle p-3 text-body">
              {m.stock.cutShort}
            </p>
          )}
        </>
      )}
      {report && (
        <>
          <div className="flex justify-end">
            <ExportLink href={`/api/admin/rapoarte/export?raport=stock&vedere=${view}`} />
          </div>
          <ReportTableView
            table={report.table}
            caption={m.stock.title}
            columnLabel={(key) => columnLabel(key, "stock")}
            cellText={(column, cell) =>
              cellText(column, cell, {
                report: "stock",
                currency: regional.currency,
                locale: regional.locale,
                mode: "screen",
              })
            }
            hrefFor={hrefFor}
          />
        </>
      )}
    </div>
  );
}
