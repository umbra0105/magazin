import type { Metadata } from "next";
import { ExtensionsPanel } from "@/components/admin/system/extensions-panel";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { loadExtensionsView } from "@/lib/system";
import { getMessages } from "@/messages";

const m = getMessages().admin.system.extensions;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** «Sistem» → «Extensii» (Faza 19): lista extensiilor găsite pe server, doar de citit, plus modul sigur. */
export default async function ExtensionsPage() {
  await requireAdmin({ permission: "settings.security.write" });
  const view = await loadExtensionsView();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.title} description={m.description} notes={[m.trust]} />
      <ExtensionsPanel
        report={view.report}
        safeMode={view.safeMode}
        folderConfigured={view.folderConfigured}
        runtimeOff={[...view.runtimeOff]}
      />
    </div>
  );
}
