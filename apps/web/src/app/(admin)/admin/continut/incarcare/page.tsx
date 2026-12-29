import type { Metadata } from "next";
import { CONTENT_PACKAGE_PERMISSIONS } from "@ecom/core";
import { ContentPackageCard } from "@/components/admin/appearance/content-package-card";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getMessages } from "@/messages";

const m = getMessages().admin.appearance.package;

export const metadata: Metadata = { title: m.screenTitle };
export const dynamic = "force-dynamic";

/** «Încărcare conținut»: cere toate drepturile de care are nevoie un pachet (aceleași ca ruta de încărcare). */
export default async function ContentPackagePage({
  searchParams,
}: {
  searchParams: Promise<{ pachet?: string }>;
}) {
  const { pachet } = await searchParams;
  for (const permission of CONTENT_PACKAGE_PERMISSIONS) await requireAdmin({ permission });

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader title={m.screenTitle} />
      <ContentPackageCard done={pachet === "incarcat"} />
    </div>
  );
}
