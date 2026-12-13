import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@ecom/core";
import { loadEnv } from "@ecom/config";
import { KpiCard } from "@ecom/ui";
import { FeedAddress } from "@/components/admin/feed/feed-address";
import { FEED_BASE, FeedHeader } from "@/components/admin/feed/feed-header";
import { FeedRefreshButton } from "@/components/admin/feed/feed-refresh-button";
import { requireAdmin } from "@/lib/admin-page";
import { getFeedAdmin } from "@/lib/feed-admin";
import { formatDateTime } from "@/lib/format-date";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.feed;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/**
 * «Feed Merchant» → «Stare» (Faza 17d, docs/17 §13a). Cere `marketing.read`; cu funcția `merchantFeed` oprită nu există (404).
 * Cifrele, adresa, alerta de plafon și previzualizarea vin din același feed pe care îl citește Google; nimic nu se modifică aici,
 * în afară de «Regenerează acum» (cu `marketing.manage`).
 */
export default async function FeedStatusPage() {
  const subject = await requireAdmin({ permission: "marketing.read", feature: "merchantFeed" });
  const canManage = can(subject, "marketing.manage");
  const admin = getFeedAdmin();
  const [overview, preview, regional] = await Promise.all([
    admin.overview(subject),
    admin.preview(subject),
    getSettings().getGroup("regional"),
  ]);
  const url = `${loadEnv().APP_URL.replace(/\/+$/, "")}/feed/google.xml`;

  return (
    <div className="flex flex-col gap-6">
      <FeedHeader
        active="status"
        excludedCount={overview.excludedCount}
        warningsCount={overview.barcodeWarningCount}
        canManage={canManage}
      />
      <section aria-label={m.cards.label}>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3" data-feed-figures>
          <KpiCard
            tone="green"
            label={m.cards.included}
            value={overview.includedCount}
            data-figure="included"
          />
          <KpiCard
            tone="peach"
            label={m.cards.excluded}
            value={overview.excludedCount}
            data-figure="excluded"
          />
          <KpiCard
            tone="indigo"
            label={m.cards.noCategory}
            value={overview.warningCount}
            data-figure="no-category"
          />
        </div>
      </section>
      {overview.overCapCount > 0 ? (
        <p
          role="alert"
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
          data-feed-over-cap
        >
          {m.overCap.text(overview.overCapCount)}{" "}
          <Link href={`${FEED_BASE}/excluse?motiv=over_cap`} className="underline">
            {m.overCap.link}
          </Link>
        </p>
      ) : null}
      {[
        { code: "no_gtin", count: overview.noGtinCount, text: m.barcode.missing },
        { code: "invalid_gtin", count: overview.invalidGtinCount, text: m.barcode.invalid },
      ].map(({ code, count, text }) =>
        count > 0 ? (
          <p
            key={code}
            className="rounded-lg bg-tone-info-bg p-3 text-body text-tone-info-fg"
            data-feed-barcode={code}
          >
            {text(count)}{" "}
            <Link href={`${FEED_BASE}/avertizari?tip=${code}`} className="underline">
              {m.barcode.link}
            </Link>
          </p>
        ) : null,
      )}
      <FeedAddress url={url} />
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-body text-ink-secondary" data-feed-generated>
          {m.address.generatedAt(
            formatDateTime(overview.generatedAt, regional.locale, regional.timezone),
          )}
        </p>
        {canManage ? <FeedRefreshButton /> : null}
      </div>
      <section aria-labelledby="feed-preview-title" className="flex flex-col gap-3">
        <h2 id="feed-preview-title" className="text-section">
          {m.preview.title}
        </h2>
        {preview.length === 0 ? (
          <p className="text-body text-ink-secondary">{m.preview.empty}</p>
        ) : (
          <ol
            aria-label={m.preview.label}
            className="flex flex-col gap-1 rounded-lg bg-surface-subtle p-3 text-label"
            data-feed-preview
          >
            {preview.map((line, index) => (
              <li key={index} className="break-words">
                {line}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
