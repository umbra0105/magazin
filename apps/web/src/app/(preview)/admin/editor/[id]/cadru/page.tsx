import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FrameBridge } from "@/components/admin/editor/frame-bridge";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { requireAdmin } from "@/lib/admin-page";
import { getPageService } from "@/lib/cms-admin";
import { draftPageBody } from "@/lib/cms-draft-body";
import { itemIndexOf } from "@/lib/cms-preview";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { getMessages } from "@/messages";
import "@/components/admin/editor/frame.css";

const m = getMessages().admin.siteEditor;

/**
 * Pagina din CIORNĂ, așa cum o vede clientul, în cadrul editorului: aceeași carcasă și aceleași componente, fără bannerul de
 * cookie-uri și fără mișcările temei. Stă sub `/admin`: cere `content.read` la fiecare cerere și nu se pune în cache.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: m.title,
  robots: { index: false, follow: false, nocache: true },
};

export default async function EditorFrame({ params }: { params: Promise<{ id: string }> }) {
  const subject = await requireAdmin({ permission: "content.read" });
  const { id } = await params;
  const page = await getPageService()
    .get(subject, id)
    .catch((error: unknown) => {
      if ((error as { code?: string }).code === "CMS_PAGE_NOT_FOUND") notFound();
      throw error;
    });
  const chrome = await getStorefrontChrome();
  const body = await draftPageBody(
    page,
    chrome,
    { subject },
    { itemIndex: itemIndexOf(page), emptyText: m.emptySection },
  );

  return (
    <>
      <StorefrontShell
        chrome={chrome}
        year={new Date().getFullYear()}
        consent={false}
        effects={false}
      >
        {body}
      </StorefrontShell>
      <FrameBridge />
    </>
  );
}
