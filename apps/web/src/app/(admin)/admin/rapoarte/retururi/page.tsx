import type { Metadata } from "next";
import Link from "next/link";
import { RETURN_GROUPINGS, returnsReport, type ReturnGrouping } from "@ecom/core";
import { getDb } from "@ecom/db";
import { cn, filterChipClass } from "@ecom/ui";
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

export const metadata: Metadata = { title: m.returns.title };
export const dynamic = "force-dynamic";

const BASE = "/admin/rapoarte/retururi";

/** Raportul «Retururi»: numărul (cu `reports.read`) și valoarea (doar cu `reports.financial`) pe motiv și pe stare, în perioadă. */
export default async function ReturnsReportPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const subject = await requireAdmin({ permission: "reports.read" });
  const { params, regional, parsed, search } = await loadReportPage(subject, searchParams);
  const grouping: ReturnGrouping =
    RETURN_GROUPINGS.find((g) => g === one(params["grupare"])) ?? "reason";
  let table = null;
  let failed = false;
  if (parsed.period) {
    try {
      table = await returnsReport(getDb(), subject, { period: parsed.period, grouping });
    } catch {
      failed = true;
    }
  }
  const exportSearch = new URLSearchParams(search);
  exportSearch.set("raport", "returns");
  exportSearch.set("grupare", grouping);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.returns.title} description={m.returns.description} />
      <PeriodFilter
        basePath={BASE}
        parsed={parsed}
        keep={{ grupare: grouping }}
        timeZone={regional.timezone}
      />
      <nav aria-label={m.groupings.label} className="flex flex-wrap gap-2">
        {RETURN_GROUPINGS.map((g) => {
          const next = new URLSearchParams(search);
          next.set("grupare", g);
          return (
            <Link
              key={g}
              href={`${BASE}?${next.toString()}`}
              aria-current={g === grouping ? "true" : undefined}
              className={cn(
                filterChipClass,
                "min-h-11 md:min-h-8",
                g === grouping && "bg-surface-hover font-semibold text-ink",
              )}
            >
              {m.returns.groupings[g]}
            </Link>
          );
        })}
      </nav>
      {failed && (
        <p
          role="alert"
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {m.loadFailed}
        </p>
      )}
      {table && (
        <>
          <div className="flex justify-end">
            <ExportLink href={`/api/admin/rapoarte/export?${exportSearch.toString()}`} />
          </div>
          <ReportTableView
            table={table}
            caption={m.returns.title}
            columnLabel={(key) => columnLabel(key, "returns", grouping)}
            cellText={(column, cell) =>
              cellText(column, cell, {
                report: "returns",
                grouping,
                currency: regional.currency,
                locale: regional.locale,
                mode: "screen",
              })
            }
          />
        </>
      )}
    </div>
  );
}
