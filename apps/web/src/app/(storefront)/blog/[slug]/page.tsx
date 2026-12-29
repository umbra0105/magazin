import type { Metadata } from "next";
import Link from "@/components/store-link";
import { notFound } from "next/navigation";
import { loadEnv } from "@ecom/config";
import { Container, StoreImage } from "@ecom/ui";
import { RichTextView } from "@/components/rich-text/rich-text";
import { Breadcrumbs } from "@/components/storefront/catalog/breadcrumbs";
import { JsonLdScript } from "@/components/storefront/json-ld";
import { blogDateFormatter, blogEnabled, getBlogPost } from "@/lib/blog";
import { renderBlogHtml } from "@/lib/blog-rich-text";
import { requireFeature } from "@/lib/features";
import { articleLd, breadcrumbList } from "@/lib/structured-data";
import { BLOG_PATH, blogCategoryHref, blogPostHref } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";

const m = getMessages().storefront.blog;
const crumbs = getMessages().storefront.catalog.breadcrumbs;

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  if (!(await blogEnabled())) return {};
  const post = await getBlogPost((await params).slug);
  if (!post) return {};
  const title = post.seoTitle || post.title;
  const description = post.seoDescription || post.excerpt || undefined;
  return {
    title,
    description,
    alternates: { canonical: blogPostHref(post.slug) },
    ...(post.noindex ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      type: "article",
      title,
      description,
      publishedTime: post.date,
      ...(post.cover ? { images: [{ url: post.cover.image.src, alt: post.cover.alt }] } : {}),
    },
  };
}

export default async function BlogPostPage({ params }: { params: Params }) {
  await requireFeature("blog");
  const post = await getBlogPost((await params).slug);
  if (!post) notFound();
  const [html, formatDate] = await Promise.all([renderBlogHtml(post.content), blogDateFormatter()]);
  const base = loadEnv().APP_URL;
  const href = blogPostHref(post.slug);
  const trail = [
    { name: crumbs.home, href: "/" },
    { name: m.title, href: BLOG_PATH },
  ];
  return (
    <Container className="flex flex-col gap-8 py-8 sm:py-12">
      <JsonLdScript
        data={[
          articleLd({
            base,
            href,
            headline: post.title,
            description: post.excerpt,
            published: post.date,
            modified: post.updatedAt,
            author: post.authorName,
            image: post.cover?.image.src ?? null,
          }),
          breadcrumbList(base, [...trail, { name: post.title, href }]),
        ]}
      />
      <Breadcrumbs items={trail} current={post.title} />
      <article className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <header className="flex flex-col gap-3">
          <h1 className="heading-display text-headline text-balance">{post.title}</h1>
          <p className="text-sm text-ink-secondary">
            <time dateTime={post.date}>{formatDate(post.date)}</time>
            {" · "}
            {m.by(post.authorName)}
            {post.category ? (
              <>
                {" · "}
                <Link
                  href={blogCategoryHref(post.category.slug)}
                  className="rounded-sm underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  {post.category.name}
                </Link>
              </>
            ) : null}
          </p>
        </header>
        {post.cover ? (
          <div className="overflow-hidden rounded-card bg-media">
            <StoreImage
              src={post.cover.image.src}
              {...(post.cover.image.srcSet ? { srcSet: post.cover.image.srcSet } : {})}
              alt={post.cover.alt}
              width={post.cover.image.width}
              height={post.cover.image.height}
              sizes="(min-width: 48rem) 48rem, 100vw"
              priority
              className="h-auto w-full"
            />
          </div>
        ) : null}
        {html ? <RichTextView html={html} /> : null}
      </article>
    </Container>
  );
}
