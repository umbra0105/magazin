import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@ecom/core";
import { PageHeader } from "@/components/admin/page-header";
import { ReviewsSettingsForm } from "@/components/admin/reviews/reviews-settings-form";
import { requireAdmin } from "@/lib/admin-page";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.reviews.settings;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** «Setări recenzii». Cere `reviews.read`; salvarea cere `settings.write` (verificat în acțiune). */
export default async function ReviewSettingsPage() {
  const subject = await requireAdmin({ permission: "reviews.read", feature: "reviews" });
  const canSave = can(subject, "settings.write");
  const s = await getSettings().getGroup("reviews");
  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/admin/marketing/recenzii"
        className="w-fit rounded text-body text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        {m.back}
      </Link>
      <PageHeader title={m.title} description={m.description} notes={canSave ? [] : [m.readOnly]} />
      <ReviewsSettingsForm
        canSave={canSave}
        initial={{
          pageSize: String(s.pageSize),
          minCountToShow: String(s.minCountToShow),
          defaultDisplayName: s.defaultDisplayName,
          bodyMinLength: String(s.bodyMinLength),
          bodyMaxLength: String(s.bodyMaxLength),
          maxPerCustomerPerDay: String(s.maxPerCustomerPerDay),
          maxPerIpPerHour: String(s.maxPerIpPerHour),
          requestsEnabled: s.requestsEnabled,
          requestDelayDays: String(s.requestDelayDays),
          requestMaxAgeDays: String(s.requestMaxAgeDays),
          unsubscribeValidDays: String(s.unsubscribeValidDays),
          infoText: s.infoText,
        }}
      />
    </div>
  );
}
