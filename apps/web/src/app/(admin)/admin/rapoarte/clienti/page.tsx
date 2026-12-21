import type { Metadata } from "next";
import Link from "next/link";
import { customersReport } from "@ecom/core";
import { getDb } from "@ecom/db";
import { buttonVariants } from "@ecom/ui";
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

export const metadata: Metadata = { title: m.customers.title };
export const dynamic = "force-dynamic";

const BASE = "/admin/rapoarte/clienti";

/** Raportul «Clienți»: noi și recurenți în perioadă, DOAR agregate (fără nume, email, telefon sau adresă). */
export default async function CustomersReportPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const subject = await requireAdmin({ permission: "reports.read" });
  const { regional, parsed, search } = await loadReportPage(subject, searchParams);
  let table = null;
  let failed = false;
  if (parsed.period) {
    try {
      table = await customersReport(getDb(), subject, { period: parsed.period });
    } catch {
      failed = true;
    }
  }
  const exportSearch = new URLSearchParams(search);
  exportSearch.set("raport", "customers");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.customers.title} description={m.customers.description} />
      <PeriodFilter basePath={BASE} parsed={parsed} timeZone={regional.timezone} />
      <div>
        <Link href="/admin/clienti/vanzari" className={buttonVariants({ variant: "outline" })}>
          {m.customers.groupReport}
        </Link>
      </div>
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
            caption={m.customers.title}
            columnLabel={(key) => columnLabel(key, "customers")}
            cellText={(column, cell) =>
              cellText(column, cell, {
                report: "customers",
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
