import Link from "next/link";
import { FileWarning, CreditCard, Truck, Undo2, type LucideIcon } from "lucide-react";
import type { DashboardIndicators } from "@ecom/core";
import { Badge } from "@ecom/ui";
import { getMessages } from "@/messages";
import { HomeSection } from "./home-section";

const m = getMessages().admin.dashboard.watch;
const summary = getMessages().admin.dashboard.summary;
const reports = getMessages().admin.reports.dashboard;

interface Row {
  key: string;
  label: string;
  href: string;
  Icon: LucideIcon;
  /** `null`: cifra nu s-a putut încărca. */
  count: number | null;
  tone: "danger" | "warning" | "neutral";
  indicator: boolean;
}

/** «De urmărit»: plăți, retururi, facturi și comenzile la furnizor, doar cele permise; fiecare duce la lista filtrată. */
export function WatchCard({
  indicators,
  locale,
  className,
}: {
  indicators: DashboardIndicators;
  locale: string;
  className?: string;
}) {
  const rows: Row[] = [];
  const add = (
    result: DashboardIndicators["paymentsAttention"],
    row: Omit<Row, "count" | "indicator">,
  ) => {
    if (result) rows.push({ ...row, count: result.ok ? result.value : null, indicator: true });
  };
  add(indicators.paymentsAttention, {
    key: "payments",
    label: reports.cards.paymentsAttention,
    href: "/admin/comenzi/plati?vedere=atentie",
    Icon: CreditCard,
    tone: "danger",
  });
  add(indicators.openReturns, {
    key: "returns",
    label: reports.cards.openReturns,
    href: "/admin/comenzi/retururi?stare=deschise",
    Icon: Undo2,
    tone: "warning",
  });
  add(indicators.invoiceProblems, {
    key: "invoices",
    label: reports.cards.invoiceProblems,
    href: "/admin/comenzi/facturi?stare=probleme",
    Icon: FileWarning,
    tone: "danger",
  });
  if (indicators.orders) {
    rows.push({
      key: "supplier",
      label: m.supplier,
      href: "/admin/comenzi?vedere=furnizor",
      Icon: Truck,
      count: indicators.orders.ok ? indicators.orders.value.supplier : null,
      tone: "neutral",
      indicator: false,
    });
  }
  if (rows.length === 0) return null;
  const total = rows.reduce((sum, row) => sum + (row.count ?? 0), 0);
  return (
    <HomeSection
      title={m.heading}
      summary={summary.watch(total)}
      collapsible
      className={className}
      data={{ "data-watch": "" }}
    >
      <ul className="flex flex-col divide-y divide-line-subtle">
        {rows.map((row) => (
          <li key={row.key}>
            <Link
              href={row.href}
              data-watch-row={row.key}
              {...(row.indicator ? { "data-indicator": true } : {})}
              className="flex min-h-11 items-center gap-3 rounded text-body hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <row.Icon aria-hidden="true" className="size-4 shrink-0 text-ink-secondary" />
              <span className="min-w-0 flex-1">{row.label}</span>
              {row.count === null ? (
                <span className="text-label text-ink-secondary">{reports.cardFailed}</span>
              ) : (
                <Badge variant={row.count === 0 ? "success" : row.tone} dot data-count>
                  {row.count.toLocaleString(locale)}
                </Badge>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </HomeSection>
  );
}
