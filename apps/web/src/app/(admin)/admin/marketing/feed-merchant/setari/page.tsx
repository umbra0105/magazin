import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@ecom/core";
import {
  MarketingSettingsForm,
  type SectionSpec,
} from "@/components/admin/marketing/marketing-settings-form";
import { FEED_BASE } from "@/components/admin/feed/feed-header";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { minorToLei } from "@/lib/lei";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";
import { saveFeedSettings } from "../actions";

const m = getMessages().admin.feed.settings;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

const SECTIONS: readonly SectionSpec[] = [
  {
    id: "feed-cap",
    title: m.sections.cap,
    fields: [
      {
        name: "maxPriceMinor",
        kind: "lei",
        label: m.fields.maxPriceMinor,
        help: m.help.maxPriceMinor,
      },
    ],
  },
  {
    id: "feed-refresh",
    title: m.sections.refresh,
    fields: [
      {
        name: "cacheMinutes",
        kind: "int",
        label: m.fields.cacheMinutes,
        help: m.help.cacheMinutes,
      },
    ],
  },
  {
    id: "feed-digital",
    title: m.sections.digital,
    fields: [
      {
        name: "includeDigital",
        kind: "bool",
        label: m.fields.includeDigital,
        help: m.help.includeDigital,
      },
    ],
  },
];

/** «Setări feed» (docs/17 §13d). Cere `marketing.read`; salvarea cere `marketing.manage` (verificat în acțiune și în serviciu). */
export default async function FeedSettingsPage() {
  const subject = await requireAdmin({ permission: "marketing.read", feature: "merchantFeed" });
  const canSave = can(subject, "marketing.manage");
  const [s, company] = await Promise.all([
    getSettings().getGroup("feed"),
    getSettings().getGroup("company"),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <Link
        href={FEED_BASE}
        className="w-fit rounded text-body text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        {m.back}
      </Link>
      <PageHeader title={m.title} description={m.description} notes={canSave ? [] : [m.readOnly]} />
      <MarketingSettingsForm
        sections={
          company.isVatPayer
            ? SECTIONS
            : SECTIONS.map((section) => ({
                ...section,
                fields: section.fields.map((field) =>
                  field.name === "maxPriceMinor"
                    ? { ...field, label: m.fields.maxPriceMinorExempt }
                    : field,
                ),
              }))
        }
        canSave={canSave}
        save={saveFeedSettings}
        texts={m}
        initial={{
          maxPriceMinor: minorToLei(s.maxPriceMinor),
          cacheMinutes: String(s.cacheMinutes),
          includeDigital: s.includeDigital,
        }}
      />
    </div>
  );
}
