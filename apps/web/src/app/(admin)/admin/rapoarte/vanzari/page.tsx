import type { Metadata } from "next";
import Link from "next/link";
import {
  SALES_GROUPINGS,
  can,
  dailySales,
  previousPeriod,
  salesReport,
  type SalesGrouping,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { cn, filterChipClass } from "@ecom/ui";
import { PageHeader } from "@/components/admin/page-header";
import { PeriodFilter } from "@/components/admin/reports/period-filter";
import { ExportLink, Indicator, VariationLine } from "@/components/admin/reports/report-bits";
import { ReportTableView } from "@/components/admin/reports/report-table-view";
import { SalesChart } from "@/components/admin/reports/sales-chart";
import { requireAdmin } from "@/lib/admin-page";
import { formatMoney } from "@/lib/money-input";
import { cellText, columnLabel } from "@/lib/report-cells";
import { one, parsePeriodParams, periodSearch, type SearchParams } from "@/lib/report-params";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.reports;

export const metadata: Metadata = { title: m.sales.title };
export const dynamic = "force-dynamic";

const BASE = "/admin/rapoarte/vanzari";

/**
 * Raportul «Vânzări»: comenzi, bucăți, vânzări și încasat, pe zi, lună, produs, categorie, brand sau județ. Cere `reports.read`; sumele
 * (și graficul) doar cu `reports.financial`: serviciul nu le trimite deloc fără el. Pagină dinamică, fără cache partajat.
 */
export default async function SalesReportPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const subject = await requireAdmin({ permission: "reports.read" });
  const params = await searchParams;
  const regional = await getSettings().getGroup("regional");
  const parsed = parsePeriodParams(params, regional.timezone, new Date());
  const grouping: SalesGrouping =
    SALES_GROUPINGS.find((g) => g === one(params["grupare"])) ?? "day";
  const page = Number.parseInt(one(params["pagina"]) ?? "1", 10) || 1;
  const financial = can(subject, "reports.financial");
  const money = (minor: number) => formatMoney(minor, regional.currency, regional.locale);

  let report: Awaited<ReturnType<typeof salesReport>> | null = null;
  let chart: {
    current: { day: string; sales: number }[];
    previous: { day: string; sales: number }[];
  } | null = null;
  let failed = false;
  if (parsed.period) {
    try {
      report = await salesReport(getDb(), subject, {
        period: parsed.period,
        grouping,
        timeZone: regional.timezone,
        page,
      });
      if (financial && grouping === "day" && parsed.period.days > 1) {
        const [current, previous] = await Promise.all([
          dailySales(getDb(), subject, parsed.period, regional.timezone),
          dailySales(
            getDb(),
            subject,
            previousPeriod(parsed.period, regional.timezone),
            regional.timezone,
          ),
        ]);
        chart = { current, previous };
      }
    } catch {
      failed = true;
    }
  }
  const keep = { grupare: grouping };
  const search = periodSearch(parsed);
  const exportSearch = new URLSearchParams(search);
  exportSearch.set("raport", "sales");
  exportSearch.set("grupare", grouping);
  const pageHref = (target: number) => {
    const next = new URLSearchParams(search);
    next.set("grupare", grouping);
    next.set("pagina", String(target));
    return `${BASE}?${next.toString()}`;
  };
  const summary = report?.summary;
  const detail = (tenths: number | null | undefined) =>
    tenths === undefined ? undefined : <VariationLine tenths={tenths} />;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.sales.title}
        description={financial ? m.sales.description : m.sales.descriptionNumbers}
      />
      <PeriodFilter basePath={BASE} parsed={parsed} keep={keep} timeZone={regional.timezone} />
      <nav aria-label={m.groupings.label} className="flex flex-wrap gap-2">
        {SALES_GROUPINGS.map((g) => {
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
              {m.groupings[g]}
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
      {summary && parsed.period && (
        <>
          <p className="text-label text-ink-secondary">
            {m.period.shown(parsed.period.firstDay, parsed.period.lastDay)}
          </p>
          <section
            aria-label={m.sales.title}
            className="grid grid-cols-2 gap-3 lg:grid-cols-4"
            data-report-cards
          >
            <Indicator
              label={m.sales.cards.orders}
              value={summary.current.orders.toLocaleString(regional.locale)}
              detail={detail(summary.variation.orders)}
              tone="indigo"
            />
            <Indicator label={m.sales.cards.pieces} value={summary.current.pieces} tone="cyan" />
            {summary.current.sales !== undefined && (
              <Indicator
                label={m.sales.cards.sales}
                value={money(summary.current.sales)}
                detail={detail(summary.variation.sales)}
                tone="green"
              />
            )}
            {summary.current.collected !== undefined && (
              <Indicator
                label={m.sales.cards.collected}
                value={money(summary.current.collected)}
                detail={detail(summary.variation.collected)}
                tone="peach"
              />
            )}
            {summary.current.average !== undefined && (
              <Indicator
                label={m.sales.cards.average}
                value={
                  summary.current.average === null
                    ? m.variation.none
                    : money(summary.current.average)
                }
                detail={detail(summary.variation.average)}
                tone="indigo"
              />
            )}
          </section>
          {financial && (
            <ul className="flex flex-col gap-1 text-label text-ink-secondary">
              <li>{m.sales.definitions.sales}</li>
              <li>{m.sales.definitions.collected}</li>
              {["product", "category", "brand"].includes(grouping) && (
                <li>{m.sales.definitions.lines}</li>
              )}
            </ul>
          )}
        </>
      )}
      {chart && <SalesChart current={chart.current} previous={chart.previous} money={money} />}
      {report && (
        <>
          <div className="flex justify-end">
            <ExportLink href={`/api/admin/rapoarte/export?${exportSearch.toString()}`} />
          </div>
          <ReportTableView
            table={report.table}
            caption={m.sales.title}
            columnLabel={(key) => columnLabel(key, "sales", grouping)}
            cellText={(column, cell) =>
              cellText(column, cell, {
                report: "sales",
                grouping,
                currency: regional.currency,
                locale: regional.locale,
                mode: "screen",
              })
            }
            hrefFor={grouping === "day" || grouping === "month" ? undefined : pageHref}
            emptyText={m.empty}
          />
        </>
      )}
    </div>
  );
}
