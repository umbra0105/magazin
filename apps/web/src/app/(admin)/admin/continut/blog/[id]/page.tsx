import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { can } from "@ecom/core";
import { PostEditor } from "@/components/admin/blog/post-editor";
import { CrumbLabel } from "@/components/admin/crumb-labels";
import { requireAdmin } from "@/lib/admin-page";
import { mediaThumbs } from "@/lib/banner-admin";
import { getBlogService } from "@/lib/cms-admin";
import { renderDescriptionForEditor } from "@/lib/rich-text";
import { getMessages } from "@/messages";

const m = getMessages().admin.blog;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** Editorul unui articol: cere `content.read` și flag-ul `blog`; scrierile cer `content.write`. */
export default async function BlogPostPage({ params }: { params: Promise<{ id: string }> }) {
  const subject = await requireAdmin({ permission: "content.read", feature: "blog" });
  const { id } = await params;
  const service = getBlogService();
  const post = await service.get(subject, id).catch((error: unknown) => {
    if ((error as { code?: string }).code === "CMS_BLOG_POST_NOT_FOUND") notFound();
    throw error;
  });
  const [categories, timeZone, thumbs, content] = await Promise.all([
    service.listCategories(subject),
    service.timeZone(subject),
    mediaThumbs(subject, [post.coverMediaId]),
    renderDescriptionForEditor(post.content),
  ]);
  return (
    <>
      <CrumbLabel label={post.title} />
      <PostEditor
        key={post.id}
        id={post.id}
        saved={{ title: post.title, slug: post.slug }}
        status={post.status}
        date={post.date}
        initial={{
          title: post.title,
          slug: post.slug,
          excerpt: post.excerpt,
          content,
          categoryId: post.categoryId,
          authorName: post.authorName,
          coverMediaId: post.coverMediaId,
          coverAlt: post.coverAlt,
          seoTitle: post.seoTitle,
          seoDescription: post.seoDescription,
          noindex: post.noindex,
        }}
        categories={categories.map((category) => ({ id: category.id, name: category.name }))}
        timeZone={timeZone}
        thumbs={thumbs}
        canWrite={can(subject, "content.write")}
        canPickMedia={can(subject, "media.read")}
      />
    </>
  );
}
