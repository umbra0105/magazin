import Link from "next/link";
import { VIEW_LIST_CLASS, buttonVariants, tabClass } from "@ecom/ui";
import { PageHeader } from "@/components/admin/page-header";
import { getMessages } from "@/messages";

const m = getMessages().admin.feed;
export const FEED_BASE = "/admin/marketing/feed-merchant";

/** Antetul comun al ecranelor feed-ului: titlul, nota «doar citire», vederile ca legături și «Setări feed» (docs/17 §13a). */
export function FeedHeader({
  active,
  excludedCount,
  warningsCount,
  canManage,
}: {
  active: "status" | "excluded" | "categories" | "warnings";
  excludedCount: number;
  /** Rândurile din lista de avertizări de cod de bare. */
  warningsCount: number;
  canManage: boolean;
}) {
  const views = [
    { id: "status", href: FEED_BASE, label: m.views.status },
    { id: "excluded", href: `${FEED_BASE}/excluse`, label: m.views.excluded(excludedCount) },
    { id: "categories", href: `${FEED_BASE}/categorii`, label: m.views.categories },
    { id: "warnings", href: `${FEED_BASE}/avertizari`, label: m.views.warnings(warningsCount) },
  ] as const;
  return (
    <>
      <PageHeader
        title={m.title}
        description={m.description}
        notes={canManage ? [] : [m.readOnly]}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label={m.viewsLabel} className={VIEW_LIST_CLASS}>
          {views.map((view) => (
            <Link
              key={view.id}
              href={view.href}
              aria-current={view.id === active ? "page" : undefined}
              className={tabClass(view.id === active)}
            >
              {view.label}
            </Link>
          ))}
        </nav>
        <Link href={`${FEED_BASE}/setari`} className={buttonVariants({ variant: "outline" })}>
          {m.settingsLink}
        </Link>
      </div>
    </>
  );
}
