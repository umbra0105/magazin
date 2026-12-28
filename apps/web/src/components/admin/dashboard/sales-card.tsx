import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { DashboardIndicators, SalesSummary } from "@ecom/core";
import { Indicator, VariationLine } from "@/components/admin/reports/report-bits";
import { SalesChart } from "@/components/admin/reports/sales-chart";
import { getMessages } from "@/messages";
import { HomeSection } from "./home-section";
import { PhoneDisclosure } from "./phone-disclosure";

const m = getMessages().admin.dashboard.sales30;
const reports = getMessages().admin.reports.dashboard;
const { none, noneHelp } = getMessages().admin.reports.variation;

const report = (preset: "last7" | "last30") => `/admin/rapoarte/vanzari?perioada=${preset}`;

/**
 * Vânzările din «Acasă»: cifra mare a ultimelor 30 de zile cu comparația, graficul pe zile și, dedesubt, ultimele 7 zile (ce
 * arăta Panoul și înainte). Fără `reports.financial` sumele nu ajung aici: cifra mare e numărul de comenzi.
 */
export function SalesCard({
  indicators,
  money,
  locale,
  className,
}: {
  indicators: DashboardIndicators;
  money: (minor: number) => string;
  locale: string;
  className?: string;
}) {
  const { sales30, sales, chart } = indicators;
  if (!sales30) return null;
  const number = (value: number) => value.toLocaleString(locale);
  const current = sales30.ok ? sales30.value.current : null;
  const hasMoney = current?.sales !== undefined;
  return (
    <HomeSection
      title={hasMoney || !sales30.ok ? m.heading : m.ordersHeading}
      className={className}
      action={
        <Link
          href={report("last30")}
          className="inline-flex min-h-11 items-center gap-1 text-label font-medium text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand md:min-h-0"
        >
          {m.report}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      }
    >
      {sales30.ok ? (
        <Month value={sales30.value} money={money} number={number} />
      ) : (
        <p role="status" className="text-body">
          {reports.cardFailed}
        </p>
      )}
      {chart?.ok && (
        <SalesChart
          current={chart.value.current}
          previous={chart.value.previous}
          money={money}
          titleHidden
        />
      )}
      {chart && !chart.ok && (
        <p role="status" className="text-body">
          {reports.chart.title}: {reports.cardFailed}
        </p>
      )}
      {sales && <Week sales={sales} money={money} number={number} />}
    </HomeSection>
  );
}

function Month({
  value,
  money,
  number,
}: {
  value: SalesSummary;
  money: (minor: number) => string;
  number: (value: number) => string;
}) {
  const { current, variation } = value;
  const amount = current.sales;
  return (
    <div className="flex flex-col gap-2" data-sales-month>
      <p className="text-figure tabular-nums">
        {amount !== undefined ? money(amount) : number(current.orders)}
      </p>
      <div className="flex flex-wrap items-start gap-x-6 gap-y-2 text-label">
        <p className="font-medium">
          <Change tenths={(amount !== undefined ? variation.sales : variation.orders) ?? null} />
        </p>
        {amount !== undefined && (
          <>
            <p className="flex flex-col">
              <span className="text-ink-secondary">{m.placed}</span>
              <span className="text-section tabular-nums">{number(current.orders)}</span>
            </p>
            {current.average !== undefined && (
              <p className="flex flex-col">
                <span className="text-ink-secondary">{m.average}</span>
                <span className="text-section tabular-nums">
                  {current.average === null ? none : money(current.average)}
                </span>
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** Variația lunii; fără date în perioada de dinainte, o spune în cuvinte. */
function Change({ tenths }: { tenths: number | null }) {
  if (tenths === null) return <span className="text-ink-secondary">{noneHelp}</span>;
  return <VariationLine tenths={tenths} />;
}

/** Ultimele 7 zile, comparate cu cele 7 dinainte: trei legături spre raportul lor. */
function Week({
  sales,
  money,
  number,
}: {
  sales: NonNullable<DashboardIndicators["sales"]>;
  money: (minor: number) => string;
  number: (value: number) => string;
}) {
  const href = report("last7");
  const cards: { key: string; label: string; value: string; tenths?: number | null }[] = [];
  if (!sales.ok) {
    cards.push({ key: "orders", label: reports.cards.orders, value: none });
  } else {
    const { current, variation } = sales.value;
    cards.push({
      key: "orders",
      label: reports.cards.orders,
      value: number(current.orders),
      tenths: variation.orders,
    });
    if (current.sales !== undefined && variation.sales !== undefined) {
      cards.push({
        key: "sales",
        label: reports.cards.sales,
        value: money(current.sales),
        tenths: variation.sales,
      });
    }
    if (current.average !== undefined && variation.average !== undefined) {
      cards.push({
        key: "average",
        label: reports.cards.average,
        value: current.average === null ? none : money(current.average),
        tenths: variation.average,
      });
    }
  }
  return (
    <PhoneDisclosure title={reports.cardsTitle} help={reports.cardsHelp}>
      <ul className="grid gap-2 sm:grid-cols-3">
        {cards.map((card) => (
          <li key={card.key} className="min-w-0">
            <Indicator
              label={card.label}
              value={card.value}
              detail={
                card.tenths === undefined ? (
                  reports.cardFailed
                ) : (
                  <VariationLine tenths={card.tenths} />
                )
              }
              href={href}
            />
          </li>
        ))}
      </ul>
    </PhoneDisclosure>
  );
}
