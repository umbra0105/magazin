import type { Metadata } from "next";
import { can } from "@ecom/core";
import { KpiCard } from "@ecom/ui";
import {
  MarketingSettingsForm,
  type SectionSpec,
} from "@/components/admin/marketing/marketing-settings-form";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getMarketingAdmin } from "@/lib/marketing";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";
import { saveAbandonedCartSettings } from "./actions";

const m = getMessages().admin.marketing.abandonedCart;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

const SECTIONS: readonly SectionSpec[] = [
  {
    id: "abandoned-cart-timing",
    title: m.settings.sections.timing,
    fields: [
      {
        name: "stepsMinutes",
        kind: "steps",
        label: m.settings.fields.stepsMinutes,
        help: m.settings.help.stepsMinutes,
      },
    ],
  },
  {
    id: "abandoned-cart-limits",
    title: m.settings.sections.limits,
    fields: [
      { name: "maxCartAgeDays", kind: "int", label: m.settings.fields.maxCartAgeDays },
      { name: "minDaysBetweenSeries", kind: "int", label: m.settings.fields.minDaysBetweenSeries },
    ],
  },
];

/**
 * «Coș abandonat» (Faza 17c). Cere `marketing.read`; cu funcția `abandonedCart` oprită nu există (404). Cifrele sunt calculate din
 * date (doar numere, fără sume); setările se salvează cu `marketing.manage`.
 */
export default async function AbandonedCartPage() {
  const subject = await requireAdmin({ permission: "marketing.read", feature: "abandonedCart" });
  const canSave = can(subject, "marketing.manage");
  const [overview, s] = await Promise.all([
    getMarketingAdmin().abandonedCartOverview(subject),
    getSettings().getGroup("abandonedCart"),
  ]);
  const skipped = Object.entries(overview.skippedByReason).sort(([a], [b]) => a.localeCompare(b));
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.title} description={m.description} notes={canSave ? [] : [m.readOnly]} />
      <section aria-label={m.figures.label} className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-abandoned-figures>
          {([1, 2, 3] as const).map((step) => (
            <KpiCard
              key={step}
              tone="indigo"
              label={m.figures.step(step)}
              value={overview.sentByStep[step]}
              data-figure={`step-${step}`}
            />
          ))}
          <KpiCard
            tone="cyan"
            label={m.figures.orders}
            value={overview.ordersAfterEmail}
            data-figure="orders"
          />
        </div>
        <div className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-3">
          <p className="text-label text-ink-secondary">
            <span className="font-medium text-ink">{m.figures.queued}:</span>{" "}
            <span className="tabular-nums" data-figure="queued">
              {overview.queued}
            </span>
          </p>
          <p className="text-label font-medium text-ink">{m.figures.skipped}</p>
          {skipped.length === 0 ? (
            <p className="text-label text-ink-secondary">{m.figures.noneSkipped}</p>
          ) : (
            <ul className="flex flex-col gap-1 text-label" data-abandoned-skipped>
              {skipped.map(([reason, count]) => (
                <li key={reason} className="flex justify-between gap-4" data-skip-reason={reason}>
                  <span>{m.skipReasons[reason] ?? m.unknownReason}</span>
                  <span className="tabular-nums">{count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      <h2 className="text-heading font-semibold">{m.settings.title}</h2>
      <MarketingSettingsForm
        sections={SECTIONS}
        canSave={canSave}
        save={saveAbandonedCartSettings}
        texts={m.settings}
        initial={{
          stepsMinutes: s.stepsMinutes.join(", "),
          maxCartAgeDays: String(s.maxCartAgeDays),
          minDaysBetweenSeries: String(s.minDaysBetweenSeries),
        }}
      />
    </div>
  );
}
