import type { DashboardIndicators } from "@ecom/core";
import { Indicator, VariationLine } from "@/components/admin/reports/report-bits";
import { SalesChart } from "@/components/admin/reports/sales-chart";
import { getMessages } from "@/messages";

const m = getMessages().admin.reports.dashboard;
const none = getMessages().admin.reports.variation.none;

/**
 * Indicatorii din Panou (docs/17 §3–4): cardurile de indicator ale ultimelor 7 zile, cu variația față de cele 7 dinainte, și graficul
 * vânzărilor pe zile. Fiecare card e o legătură spre raportul sau ecranul potrivit și apare DOAR dacă datele lui au ajuns aici (serviciul
 * nu le calculează fără permisiunea sursei). Un card care n-a putut fi încărcat spune asta; restul Panoului rămâne întreg.
 */
export function IndicatorCards({
  indicators,
  money,
  locale,
}: {
  indicators: DashboardIndicators;
  money: (minor: number) => string;
  locale: string;
}) {
  const number = (value: number) => value.toLocaleString(locale);
  const failed = (label: string, key: string, href: string) => (
    <li className="min-w-0" key={key}>
      <Indicator label={label} value={none} detail={m.cardFailed} tone="indigo" href={href} />
    </li>
  );
  const REPORT = "/admin/rapoarte/vanzari?perioada=last7";
  const cards: React.ReactNode[] = [];

  const sales = indicators.sales;
  if (sales) {
    if (!sales.ok) {
      cards.push(failed(m.cards.orders, "orders", REPORT));
    } else {
      const { current, variation } = sales.value;
      cards.push(
        <li className="min-w-0" key="orders">
          <Indicator
            label={m.cards.orders}
            value={number(current.orders)}
            detail={<VariationLine tenths={variation.orders} />}
            tone="indigo"
            href={REPORT}
          />
        </li>,
      );
      if (current.sales !== undefined && variation.sales !== undefined) {
        cards.push(
          <li className="min-w-0" key="sales">
            <Indicator
              label={m.cards.sales}
              value={money(current.sales)}
              detail={<VariationLine tenths={variation.sales} />}
              tone="green"
              href={REPORT}
            />
          </li>,
        );
      }
      if (current.average !== undefined && variation.average !== undefined) {
        cards.push(
          <li className="min-w-0" key="average">
            <Indicator
              label={m.cards.average}
              value={current.average === null ? none : money(current.average)}
              detail={<VariationLine tenths={variation.average} />}
              tone="cyan"
              href={REPORT}
            />
          </li>,
        );
      }
    }
  }
  const count = (
    result: DashboardIndicators["paymentsAttention"],
    key: string,
    label: string,
    href: string,
    tone: "peach" | "indigo",
  ) => {
    if (!result) return;
    cards.push(
      result.ok ? (
        <li className="min-w-0" key={key}>
          <Indicator
            label={label}
            value={number(result.value)}
            tone={result.value > 0 ? tone : "green"}
            href={href}
          />
        </li>
      ) : (
        failed(label, key, href)
      ),
    );
  };
  count(
    indicators.paymentsAttention,
    "payments",
    m.cards.paymentsAttention,
    "/admin/comenzi/plati?vedere=atentie",
    "peach",
  );
  count(
    indicators.openReturns,
    "returns",
    m.cards.openReturns,
    "/admin/comenzi/retururi",
    "indigo",
  );
  count(
    indicators.lateShipments,
    "late",
    m.cards.lateShipments,
    "/admin/rapoarte/colete-intarziate",
    "peach",
  );
  count(
    indicators.invoiceProblems,
    "invoices",
    m.cards.invoiceProblems,
    "/admin/comenzi/facturi",
    "peach",
  );

  const chart = indicators.chart;
  if (cards.length === 0 && !chart) return null;
  return (
    <section
      aria-labelledby="indicators-heading"
      className="flex flex-col gap-4"
      data-dashboard-indicators
    >
      <div className="flex flex-col gap-1">
        <h2 id="indicators-heading" className="text-section">
          {m.cardsTitle}
        </h2>
        <p className="text-label text-ink-secondary">{m.cardsHelp}</p>
      </div>
      {cards.length > 0 && <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">{cards}</ul>}
      {chart && chart.ok && (
        <SalesChart current={chart.value.current} previous={chart.value.previous} money={money} />
      )}
      {chart && !chart.ok && (
        <p role="status" className="rounded-lg bg-surface-subtle p-3 text-body">
          {m.chart.title}: {m.cardFailed}
        </p>
      )}
    </section>
  );
}
