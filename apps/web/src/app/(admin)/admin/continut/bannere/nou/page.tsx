import type { Metadata } from "next";
import { BannerForm } from "@/components/admin/content/banner-form";
import { requireAdmin } from "@/lib/admin-page";
import { bannerFormOptions } from "@/lib/banner-admin";
import { getBannerService } from "@/lib/cms-admin";
import { getMessages } from "@/messages";

const m = getMessages().admin.banners.form;

export const metadata: Metadata = { title: m.createTitle };
export const dynamic = "force-dynamic";

export default async function NewBannerPage() {
  const subject = await requireAdmin({ permission: "content.write" });
  return (
    <BannerForm
      {...bannerFormOptions(subject)}
      timeZone={await getBannerService().timeZone(subject)}
      thumbs={{}}
      initial={{
        name: "",
        placement: "announcement",
        title: "",
        text: "",
        href: "",
        tone: "brand",
        startsAt: "",
        endsAt: "",
        priority: "0",
        imageMediaId: null,
        imageMobileMediaId: null,
        imageAlt: "",
      }}
    />
  );
}
