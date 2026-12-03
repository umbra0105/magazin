import type { Metadata } from "next";
import { can } from "@ecom/core";
import { BannerList } from "@/components/admin/content/banner-list";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getBannerService } from "@/lib/cms-admin";
import { getMessages } from "@/messages";

const m = getMessages().admin.banners;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** Bannerele. Cere `content.read`; scrierile cer `content.write` (verificat pe server la fiecare acțiune). */
export default async function BannersPage() {
  const subject = await requireAdmin({ permission: "content.read" });
  const rows = await getBannerService().list(subject);
  const canWrite = can(subject, "content.write");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.title}
        count={rows.length}
        description={m.description}
        notes={canWrite ? [] : [m.readOnly]}
      />
      <BannerList rows={rows} canWrite={canWrite} />
    </div>
  );
}
