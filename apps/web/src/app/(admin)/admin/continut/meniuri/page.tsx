import type { Metadata } from "next";
import { can } from "@ecom/core";
import { MenusEditor } from "@/components/admin/content/menu-editor";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getMenuService } from "@/lib/cms-admin";
import { getFeatureFlags } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.content.menus;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** Meniurile vitrinei: cer `content.read`; salvarea cere `content.write` (verificat pe server). */
export default async function ContentMenusPage() {
  const subject = await requireAdmin({ permission: "content.read" });
  const menus = await getMenuService().list(subject);
  const canWrite = can(subject, "content.write");
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <PageHeader
        title={m.title}
        description={m.description}
        notes={canWrite ? [] : [m.readOnly]}
      />
      <MenusEditor
        menus={menus}
        canWrite={canWrite}
        blog={await getFeatureFlags().isEnabled("blog")}
      />
    </div>
  );
}
