import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  BLOCK_DEFINITIONS,
  BLOCK_TYPES,
  HOME_PAGE_KEY,
  can,
  createDefaultBlockData,
} from "@ecom/core";
import { PageEditor, type EditorBlock } from "@/components/admin/content/page-editor";
import { CrumbLabel } from "@/components/admin/crumb-labels";
import { requireAdmin } from "@/lib/admin-page";
import { getPageService } from "@/lib/cms-admin";
import { templateViews } from "@/lib/cms-templates";
import { getFeatureFlags } from "@/lib/services";
import { blockThumbs } from "@/lib/cms-thumbs";
import { extensionBlockViews } from "@/lib/cms-extension-blocks";
import { getMessages } from "@/messages";

const m = getMessages().admin.content;

export const metadata: Metadata = { title: m.pages.title };
export const dynamic = "force-dynamic";

/** Editorul unei pagini: cere `content.read`; scrierile cer `content.write` (verificat pe server la fiecare acțiune). */
export default async function ContentEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const subject = await requireAdmin({ permission: "content.read" });
  const { id } = await params;
  const service = getPageService();
  const page = await service.get(subject, id).catch((error: unknown) => {
    if ((error as { code?: string }).code === "CMS_PAGE_NOT_FOUND") notFound();
    throw error;
  });
  const options = await service.editorOptions(subject);
  const canPickMedia = can(subject, "media.read");
  const thumbs = await blockThumbs(subject, page.blocks);
  const home = page.key === HOME_PAGE_KEY;
  const publishedPath =
    page.status !== "published" ? null : home ? "/" : `/${page.publishedSlug ?? ""}`;

  return (
    <>
      <CrumbLabel label={page.title} />
      <PageEditor
        key={page.id}
        canWrite={can(subject, "content.write")}
        canPickMedia={canPickMedia}
        thumbs={thumbs}
        options={options}
        templates={templateViews()}
        hiddenTypes={(await getFeatureFlags().isEnabled("blog")) ? [] : ["blogPosts"]}
        definitions={[
          ...BLOCK_TYPES.map((type) => ({
            type: type as string,
            fields: BLOCK_DEFINITIONS[type].fields,
            defaults: createDefaultBlockData(type) as Record<string, unknown>,
          })),
          // blocurile din extensii (Faza 19): formularul se desenează din câmpurile declarate, ca la cele de bază
          ...extensionBlockViews(),
        ]}
        page={{
          id: page.id,
          isHome: home,
          title: page.title,
          slug: page.slug ?? "",
          seoTitle: page.seoTitle ?? "",
          seoDescription: page.seoDescription ?? "",
          noindex: page.noindex,
          status: page.status,
          hasUnpublishedChanges: page.hasUnpublishedChanges,
          publishedPath,
          blocks: page.blocks as unknown as EditorBlock[],
          skippedCount: page.skipped.length,
        }}
      />
    </>
  );
}
