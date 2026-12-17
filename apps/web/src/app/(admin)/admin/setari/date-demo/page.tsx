import type { Metadata } from "next";
import { DemoDataPanel } from "@/components/admin/demo/demo-data-panel";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().install.demoScreen;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/**
 * «Setări» → «Date demo» (Faza 18c): elementul din meniu există doar cât există datele demo. Pagina nu dă 404 după ștergere:
 * acțiunea reîmprospătează pagina curentă, iar rezultatul (câte șterse, câte arhivate) trebuie să rămână pe ecran.
 */
export default async function DemoDataPage() {
  await requireAdmin({ permission: "products.write" });
  const exists = (await getSettings().get("install.demoData")) !== null;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.title} description={m.description} />
      <DemoDataPanel exists={exists} />
    </div>
  );
}
