import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";
import type { StockAlerts } from "@ecom/core";
import { SegmentedBar } from "@ecom/ui";
import { alertCardsView } from "@/lib/stock-alerts";
import { stockHealthView } from "@/lib/stock-health";
import { getMessages } from "@/messages";
import { HomeSection } from "./home-section";

const m = getMessages().admin.dashboard.stock;
const summary = getMessages().admin.dashboard.summary;

/**
 * Cardul «Stoc» din «Acasă» (docs/17 §4.4): legătura «Stoc mic (N)» spre vederea ei, inelul (în stoc, sub prag, doar rest
 * nevandabil, epuizat) și rândul «Doar rest nevandabil», filtrat pe motiv. Se arată doar cu `inventory.read`: pagina nici nu
 * citește stocul fără acest drept.
 */
export function StockCard({
  alerts,
  className,
}: {
  alerts: Pick<StockAlerts, "lowStock" | "freshness" | "managedVariants">;
  className?: string;
}) {
  const view = alertCardsView(alerts);
  const health = stockHealthView(alerts.lowStock, alerts.managedVariants);
  return (
    <HomeSection
      title={m.heading}
      summary={summary.lowStock(view.lowStock.total)}
      collapsible
      className={className}
      data={{ "data-stock-alerts": "" }}
      action={
        <Link
          href={view.lowStock.href}
          data-alert="low-stock"
          className="inline-flex min-h-11 items-center gap-1 text-label font-medium text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand md:min-h-0"
        >
          <span>
            {m.lowStock.title} (<span data-value>{view.lowStock.total}</span>)
          </span>
          <ArrowRight aria-hidden="true" className="size-4" />
          <span className="sr-only">{m.seeVariants}</span>
        </Link>
      }
    >
      {health ? (
        <div
          role="group"
          aria-label={health.label}
          data-stock-health
          className="flex flex-col gap-3"
        >
          <SegmentedBar
            shape="ring"
            segments={health.segments}
            label={health.label}
            center={
              <>
                <span data-value className="text-kpi tabular-nums">
                  {view.lowStock.total}
                </span>
                <span className="text-label text-ink-secondary">{m.ringCaption}</span>
              </>
            }
          />
          <p className="text-label text-ink-secondary">{health.caption}</p>
        </div>
      ) : (
        <p className="text-body text-ink-secondary">{m.noManaged}</p>
      )}
      <p className="text-label text-ink-secondary">{m.lowStock.detail(view.lowStock.outOfStock)}</p>
      <Link
        href={view.remainder.href}
        data-alert="remainder"
        className="flex min-h-11 items-center gap-3 border-t border-line-subtle pt-2 text-body hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span>{m.remainder.title}</span>
          <span className="text-label text-ink-secondary">{m.remainder.detail}</span>
        </span>
        <span data-value className="text-section tabular-nums">
          {view.remainder.count}
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-ink-secondary" />
      </Link>
    </HomeSection>
  );
}
