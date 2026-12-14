import type { Metadata } from "next";
import {
  SECURITY_SCREEN_SECTIONS,
  formatSecurityValue,
  proxyHopsWarning,
  securityField,
} from "@ecom/core";
import { PageHeader } from "@/components/admin/page-header";
import { SecurityForm } from "@/components/admin/security/security-form";
import { requireAdmin } from "@/lib/admin-page";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.security;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** Setările de securitate (autentificare, limite, proxy, importuri). Se văd și se scriu doar cu `settings.security.write`. */
export default async function SecuritySettingsPage() {
  await requireAdmin({ permission: "settings.security.write" });
  const settings = getSettings();
  const [auth, imports] = await Promise.all([
    settings.getGroup("auth"),
    settings.getGroup("import"),
  ]);
  const stored: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(auth)) stored[`auth.${name}`] = value;
  for (const [name, value] of Object.entries(imports)) stored[`import.${name}`] = value;

  const sections = SECURITY_SCREEN_SECTIONS.map((section) => ({
    id: section.id,
    fields: section.keys.map((key) => {
      const field = securityField(key);
      return { ...field, value: formatSecurityValue(field, stored[key]) };
    }),
  }));
  const warn =
    proxyHopsWarning({
      isProduction: process.env.NODE_ENV === "production",
      trustedProxyHops: auth.trustedProxyHops,
    }) !== null;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader title={m.title} description={m.description} />
      {warn ? (
        <div
          role="status"
          data-proxy-warning
          className="flex flex-col gap-1 rounded-lg bg-tone-warning-bg p-3 text-body text-tone-warning-fg"
        >
          <strong>{m.proxyWarning.title}</strong>
          <p>{m.proxyWarning.body}</p>
        </div>
      ) : null}
      <SecurityForm sections={sections} />
    </div>
  );
}
