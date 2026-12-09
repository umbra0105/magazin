import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@ecom/core";
import {
  MarketingSettingsForm,
  type SectionSpec,
} from "@/components/admin/marketing/marketing-settings-form";
import { minorToLei } from "@/lib/lei";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";
import { saveNewsletterSettings } from "../actions";

const m = getMessages().admin.marketing.settings;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

const SECTIONS: readonly SectionSpec[] = [
  {
    id: "newsletter-confirmation",
    title: m.sections.confirmation,
    fields: [
      { name: "confirmationDays", kind: "int", label: m.fields.confirmationDays },
      { name: "confirmationResendHours", kind: "int", label: m.fields.confirmationResendHours },
    ],
  },
  {
    id: "newsletter-welcome",
    title: m.sections.welcome,
    fields: [
      {
        name: "welcomeEnabled",
        kind: "bool",
        label: m.fields.welcomeEnabled,
        help: m.help.welcomeEnabled,
      },
      { name: "welcomePercentBps", kind: "int", label: m.fields.welcomePercentBps },
      { name: "welcomeValidityDays", kind: "int", label: m.fields.welcomeValidityDays },
      {
        name: "welcomeMinSubtotalMinor",
        kind: "lei",
        label: m.fields.welcomeMinSubtotalMinor,
        help: m.help.welcomeMinSubtotalMinor,
      },
    ],
  },
  {
    id: "newsletter-limits",
    title: m.sections.limits,
    fields: [
      { name: "signupPerIpPerHour", kind: "int", label: m.fields.signupPerIpPerHour },
      { name: "signupPerEmailPerDay", kind: "int", label: m.fields.signupPerEmailPerDay },
      { name: "signupUnknownIpPerHour", kind: "int", label: m.fields.signupUnknownIpPerHour },
    ],
  },
];

/** «Setări newsletter». Cere `marketing.read`; salvarea cere `marketing.manage` (verificat în acțiune și în serviciu). */
export default async function NewsletterSettingsPage() {
  const subject = await requireAdmin({ permission: "marketing.read", feature: "newsletter" });
  const canSave = can(subject, "marketing.manage");
  const s = await getSettings().getGroup("newsletter");
  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/admin/marketing/abonati"
        className="w-fit rounded text-body text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        {m.back}
      </Link>
      <PageHeader title={m.title} description={m.description} notes={canSave ? [] : [m.readOnly]} />
      <MarketingSettingsForm
        sections={SECTIONS}
        canSave={canSave}
        save={saveNewsletterSettings}
        texts={m}
        initial={{
          confirmationDays: String(s.confirmationDays),
          confirmationResendHours: String(s.confirmationResendHours),
          welcomeEnabled: s.welcomeEnabled,
          welcomePercentBps: String(s.welcomePercentBps),
          welcomeValidityDays: String(s.welcomeValidityDays),
          welcomeMinSubtotalMinor: minorToLei(s.welcomeMinSubtotalMinor),
          signupPerIpPerHour: String(s.signupPerIpPerHour),
          signupPerEmailPerDay: String(s.signupPerEmailPerDay),
          signupUnknownIpPerHour: String(s.signupUnknownIpPerHour),
        }}
      />
    </div>
  );
}
