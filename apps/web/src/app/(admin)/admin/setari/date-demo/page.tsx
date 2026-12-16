import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DemoDataPanel } from "@/components/admin/demo/demo-data-panel";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().install.demoScreen;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/**
 * «Setări» → «Date demo» (Faza 18c): există doar cât există datele demo. După ștergere pagina rămâne pe ecran cu rezultatul;
 * la următoarea încărcare dă 404 și dispare din meniu.
 */
export default async function DemoDataPage() {
  await requireAdmin({ permission: "products.write" });
  if ((await getSettings().get("install.demoData")) === null) notFound();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.title} description={m.description} />
      <DemoDataPanel />
    </div>
  );
}
