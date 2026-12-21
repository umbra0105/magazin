import type { Metadata } from "next";
import {
  LATE_REPORT_PERMISSION,
  SALES_REPORT_PERMISSION,
  can,
  reportRecipientCandidates,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { PageHeader } from "@/components/admin/page-header";
import { ScheduledReportsForm } from "@/components/admin/reports/scheduled-reports-form";
import { requireAdmin } from "@/lib/admin-page";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.reports.scheduled;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/**
 * Rapoartele programate pe email: «Vânzări» și «Colete întârziate». Se vede cu `settings.write` (configurarea nu e o citire a
 * datelor magazinului); lista destinatarilor e doar de conturi de personal care au permisiunea raportului.
 */
export default async function ScheduledReportsPage() {
  const subject = await requireAdmin({ permission: "settings.write" });
  const reports = await getSettings().getGroup("reports");
  const [salesCandidates, lateCandidates] = await Promise.all([
    reportRecipientCandidates(getDb(), SALES_REPORT_PERMISSION),
    reportRecipientCandidates(getDb(), LATE_REPORT_PERMISSION),
  ]);
  const canSave = can(subject, "settings.write");
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader title={m.title} description={m.description} notes={canSave ? [] : [m.readOnly]} />
      <ScheduledReportsForm
        canSave={canSave}
        initial={{
          salesEnabled: reports.salesEnabled,
          salesFrequency: reports.salesFrequency,
          salesRecipients: [...reports.salesRecipients],
          lateEnabled: reports.lateEnabled,
          lateRecipients: [...reports.lateRecipients],
        }}
        salesCandidates={salesCandidates}
        lateCandidates={lateCandidates}
      />
    </div>
  );
}
