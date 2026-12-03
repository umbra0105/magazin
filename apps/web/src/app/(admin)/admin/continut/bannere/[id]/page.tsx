import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BannerForm } from "@/components/admin/content/banner-form";
import { CrumbLabel } from "@/components/admin/crumb-labels";
import { requireAdmin } from "@/lib/admin-page";
import { bannerFormOptions, mediaThumbs } from "@/lib/banner-admin";
import { getBannerService } from "@/lib/cms-admin";
import { getMessages } from "@/messages";

const m = getMessages().admin.banners;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** Editorul unui banner: cere `content.read`; salvarea, dezactivarea și ștergerea cer `content.write`. */
export default async function BannerPage({ params }: { params: Promise<{ id: string }> }) {
  const subject = await requireAdmin({ permission: "content.read" });
  const { id } = await params;
  const service = getBannerService();
  const banner = await service.get(subject, id).catch((error: unknown) => {
    if ((error as { code?: string }).code === "CMS_BANNER_NOT_FOUND") notFound();
    throw error;
  });
  return (
    <>
      <CrumbLabel label={banner.name} />
      <BannerForm
        key={banner.id}
        {...bannerFormOptions(subject)}
        timeZone={await service.timeZone(subject)}
        thumbs={await mediaThumbs(subject, [banner.imageMediaId, banner.imageMobileMediaId])}
        banner={{
          id: banner.id,
          name: banner.name,
          status: banner.status,
          isActive: banner.isActive,
        }}
        initial={{
          name: banner.name,
          placement: banner.placement,
          title: banner.title,
          text: banner.text,
          href: banner.href,
          tone: banner.tone,
          startsAt: banner.startsAt,
          endsAt: banner.endsAt,
          priority: String(banner.priority),
          imageMediaId: banner.imageMediaId,
          imageMobileMediaId: banner.imageMobileMediaId,
          imageAlt: banner.imageAlt,
        }}
      />
    </>
  );
}
