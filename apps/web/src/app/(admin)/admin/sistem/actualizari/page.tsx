import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/page-header";
import { UpdatesPanel } from "@/components/admin/system/updates-panel";
import { requireAdmin } from "@/lib/admin-page";
import { getSettings } from "@/lib/services";
import { loadUpdatesView } from "@/lib/system";
import { getMessages } from "@/messages";

const m = getMessages().admin.system.updates;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** «Sistem» → «Actualizări» (Faza 19): versiunea, jurnalul de modificări, istoricul și integritatea fișierelor. */
export default async function UpdatesPage() {
  await requireAdmin({ permission: "settings.security.write" });
  const [view, regional] = await Promise.all([
    loadUpdatesView(),
    getSettings().getGroup("regional"),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.title} description={m.description} />
      <UpdatesPanel view={view} timeZone={regional.timezone} />
    </div>
  );
}
