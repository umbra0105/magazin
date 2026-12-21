import type { Metadata } from "next";
import { discountsReport } from "@ecom/core";
import { getDb } from "@ecom/db";
import { requireAdmin } from "@/lib/admin-page";
import { PageHeader } from "@/components/admin/page-header";
import { PeriodFilter } from "@/components/admin/reports/period-filter";
import { ExportLink } from "@/components/admin/reports/report-bits";
import { ReportTableView } from "@/components/admin/reports/report-table-view";
import { cellText, columnLabel } from "@/lib/report-cells";
import { loadReportPage } from "@/lib/report-page";
import { one, type SearchParams } from "@/lib/report-params";
import { getMessages } from "@/messages";

const m = getMessages().admin.reports;

export const metadata: Metadata = { title: m.discounts.title };
export const dynamic = "force-dynamic";

const BASE = "/admin/rapoarte/cupoane";

/**
 * Raportul «Reduceri și vouchere»: folosirile de reduceri cu cod pe NUMELE lor intern și operațiile din registrul voucherelor pe tip. Codurile
 * nu apar. Valorile doar cu `reports.financial`.
 */
export default async function DiscountsReportPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const subject = await requireAdmin({ permission: "reports.read" });
  const { params, regional, parsed, search } = await loadReportPage(subject, searchParams);
  const page = Number.parseInt(one(params["pagina"]) ?? "1", 10) || 1;
  let report = null;
  let failed = false;
  if (parsed.period) {
    try {
      report = await discountsReport(getDb(), subject, { period: parsed.period, page });
    } catch {
      failed = true;
    }
  }
  const pageHref = (target: number) => {
    const next = new URLSearchParams(search);
    next.set("pagina", String(target));
    return `${BASE}?${next.toString()}`;
  };
  const exportHref = (which: "discounts" | "vouchers") => {
    const next = new URLSearchParams(search);
    next.set("raport", which);
    return `/api/admin/rapoarte/export?${next.toString()}`;
  };
  const context = (report: "discounts" | "vouchers") =>
    ({ report, currency: regional.currency, locale: regional.locale, mode: "screen" }) as const;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.discounts.title} description={m.discounts.description} />
      <PeriodFilter basePath={BASE} parsed={parsed} timeZone={regional.timezone} />
      {failed && (
        <p
          role="alert"
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {m.loadFailed}
        </p>
      )}
      {report && (
        <>
          <section aria-labelledby="discounts-heading" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <h2 id="discounts-heading" className="text-section">
                {m.discounts.discountsHeading}
              </h2>
              <ExportLink href={exportHref("discounts")} />
            </div>
            <ReportTableView
              table={report.discounts}
              caption={m.discounts.discountsHeading}
              columnLabel={(key) => columnLabel(key, "discounts")}
              cellText={(column, cell) => cellText(column, cell, context("discounts"))}
              hrefFor={pageHref}
            />
          </section>
          <section aria-labelledby="vouchers-heading" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <h2 id="vouchers-heading" className="text-section">
                {m.discounts.vouchersHeading}
              </h2>
              <ExportLink href={exportHref("vouchers")} />
            </div>
            <p className="text-label text-ink-secondary">{m.discounts.voucherHelp}</p>
            <ReportTableView
              table={report.vouchers}
              caption={m.discounts.vouchersHeading}
              columnLabel={(key) => columnLabel(key, "vouchers")}
              cellText={(column, cell) => cellText(column, cell, context("vouchers"))}
            />
          </section>
        </>
      )}
    </div>
  );
}
