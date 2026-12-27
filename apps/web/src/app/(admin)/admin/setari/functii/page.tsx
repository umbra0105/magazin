import type { Metadata } from "next";
import { FEATURE_FLAGS, readFeatureImpact } from "@ecom/core";
import { getDb } from "@ecom/db";
import { FeatureList, type FeatureItem } from "@/components/admin/features/feature-list";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { formatMoney } from "@/lib/money-input";
import { getFeatureFlags, getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.features;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/**
 * Funcțiile opționale: ce face fiecare și comutatorul ei. Cere `settings.write` (verificat din nou în acțiune). Numerele din
 * confirmarea de oprire se citesc doar pentru funcțiile pornite; refuzul de oprire îl aplică serverul, nu ecranul.
 */
export default async function FeaturesPage() {
  await requireAdmin({ permission: "settings.write" });
  const [flags, regional] = await Promise.all([
    getFeatureFlags().list(),
    getSettings().getGroup("regional"),
  ]);
  const db = getDb();
  const now = new Date();
  const items: FeatureItem[] = [];
  for (const { key, enabled } of flags) {
    const impact = enabled ? await readFeatureImpact(db, key, now) : { blockers: [], notices: [] };
    items.push({
      key,
      name: FEATURE_FLAGS[key],
      enabled,
      ...m.features[key],
      blockers: impact.blockers.map((line) =>
        m.blockers[line.code]({
          count: line.count,
          points: line.points ?? 0,
          amount: formatMoney(line.amountMinor ?? 0, regional.currency, regional.locale),
        }),
      ),
      notices: impact.notices.map((line) => m.notices[line.code](line.count)),
    });
  }
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.title} description={m.description} />
      <FeatureList items={items} />
    </div>
  );
}
