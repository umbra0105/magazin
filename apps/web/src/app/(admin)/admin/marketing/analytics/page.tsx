import type { Metadata } from "next";
import { can } from "@ecom/core";
import { AnalyticsForm } from "@/components/admin/marketing/analytics-form";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getAnalyticsAdmin } from "@/lib/analytics-admin";
import { getMessages } from "@/messages";

const m = getMessages().admin.analytics;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/**
 * «Analytics» (Faza 17d, docs/17 §13e). Cere `marketing.read`; cu funcția `analytics` oprită nu există (404). ID-ul de măsurare se
 * salvează cu `marketing.manage` (verificat în acțiune și în serviciu). Pagina nu încarcă nimic de la Google.
 */
export default async function AnalyticsPage() {
  const subject = await requireAdmin({ permission: "marketing.read", feature: "analytics" });
  const canSave = can(subject, "marketing.manage");
  const status = await getAnalyticsAdmin().status(subject);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.title} description={m.description} notes={canSave ? [] : [m.readOnly]} />
      <p className="max-w-3xl rounded-lg bg-tone-info-bg p-3 text-body text-tone-info-fg">
        {m.note}
      </p>
      <p className="text-body" data-analytics-state>
        <span className="font-medium">{m.state.label}:</span>{" "}
        {status.loads ? m.state.loads : status.enabled ? m.state.noId : m.state.off}
      </p>
      <AnalyticsForm initial={status.measurementId ?? ""} canSave={canSave} />
    </div>
  );
}
