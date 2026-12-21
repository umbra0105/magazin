import type { Metadata } from "next";
import { vatReport } from "@ecom/core";
import { getDb } from "@ecom/db";
import { requireAdmin } from "@/lib/admin-page";
import { PageHeader } from "@/components/admin/page-header";
import { PeriodFilter } from "@/components/admin/reports/period-filter";
import { ExportLink } from "@/components/admin/reports/report-bits";
import { ReportTableView } from "@/components/admin/reports/report-table-view";
import { cellText, columnLabel } from "@/lib/report-cells";
import { loadReportPage } from "@/lib/report-page";
import type { SearchParams } from "@/lib/report-params";
import { getMessages } from "@/messages";

const m = getMessages().admin.reports;

export const metadata: Metadata = { title: m.vat.title };
export const dynamic = "force-dynamic";

const BASE = "/admin/rapoarte/tva";

/**
 * «TVA de raportat» (informativ): TVA-ul DEJA stocat pe facturile emise în perioadă, pe cotă. Cere `reports.financial` (sume în bani).
 * Poartă pe ecran și în export textul că nu e document fiscal; sursa de adevăr e programul de facturare.
 */
export default async function VatReportPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const subject = await requireAdmin({ permission: "reports.financial" });
  const { regional, parsed, search } = await loadReportPage(subject, searchParams);
  let report = null;
  let failed = false;
  if (parsed.period) {
    try {
      report = await vatReport(getDb(), subject, { period: parsed.period });
    } catch {
      failed = true;
    }
  }
  const exportSearch = new URLSearchParams(search);
  exportSearch.set("raport", "vat");
  const mismatch = report !== null && report.table.totals?.["vat"] !== report.documentTaxMinor;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.vat.title} description={m.vat.description} notes={[m.vat.informative]} />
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
          {mismatch && (
            <p
              role="alert"
              className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
            >
              {m.vat.mismatch}
            </p>
          )}
          <p className="text-label text-ink-secondary">
            {m.vat.documents(report.documents.invoices, report.documents.stornos)}
          </p>
          <div className="flex justify-end">
            <ExportLink href={`/api/admin/rapoarte/export?${exportSearch.toString()}`} />
          </div>
          <ReportTableView
            table={report.table}
            caption={m.vat.title}
            columnLabel={(key) => columnLabel(key, "vat")}
            cellText={(column, cell) =>
              cellText(column, cell, {
                report: "vat",
                currency: regional.currency,
                locale: regional.locale,
                mode: "screen",
              })
            }
          />
          <p className="text-label text-ink-secondary">{m.vat.informative}</p>
        </>
      )}
    </div>
  );
}
