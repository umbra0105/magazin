import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadEnv } from "@ecom/config";
import { parseListingPage } from "@ecom/core";
import { Container } from "@ecom/ui";
import { BlogListing } from "@/components/storefront/blog/blog-listing";
import { Breadcrumbs } from "@/components/storefront/catalog/breadcrumbs";
import { JsonLdScript } from "@/components/storefront/json-ld";
import {
  blogDateFormatter,
  blogEnabled,
  getBlogCategory,
  listBlogCategories,
  listBlogPosts,
} from "@/lib/blog";
import { requireFeature } from "@/lib/features";
import { breadcrumbList } from "@/lib/structured-data";
import { BLOG_PATH, blogCategoryHref, blogPageHref } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";

const m = getMessages().storefront.blog;
const crumbs = getMessages().storefront.catalog.breadcrumbs;

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}): Promise<Metadata> {
  if (!(await blogEnabled())) return {};
  const category = await getBlogCategory((await params).slug);
  if (!category) return {};
  const page = parseListingPage((await searchParams)["pagina"]);
  const title = category.seoTitle || category.name;
  return {
    title: page > 1 ? `${title} - ${m.page(page)}` : title,
    description: category.seoDescription || category.description || undefined,
    alternates: { canonical: blogPageHref(blogCategoryHref(category.slug), page) },
  };
}

export default async function BlogCategoryPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  await requireFeature("blog");
  const category = await getBlogCategory((await params).slug);
  if (!category) notFound();
  const page = parseListingPage((await searchParams)["pagina"]);
  const [list, categories, formatDate] = await Promise.all([
    listBlogPosts(page, category.id),
    listBlogCategories(),
    blogDateFormatter(),
  ]);
  if (page > list.pageCount) notFound();
  const base = blogCategoryHref(category.slug);
  const trail = [
    { name: crumbs.home, href: "/" },
    { name: m.title, href: BLOG_PATH },
  ];
  return (
    <Container className="flex flex-col gap-8 py-8 sm:py-12">
      <JsonLdScript
        data={breadcrumbList(loadEnv().APP_URL, [...trail, { name: category.name, href: base }])}
      />
      <Breadcrumbs items={trail} current={category.name} />
      <header className="flex flex-col gap-3">
        <h1 className="heading-display text-headline text-balance">{category.name}</h1>
        {category.description ? (
          <p className="max-w-3xl text-lede text-ink-secondary">{category.description}</p>
        ) : null}
      </header>
      <BlogListing
        base={base}
        posts={list.items}
        categories={categories}
        currentCategory={category.slug}
        page={page}
        pageCount={list.pageCount}
        formatDate={formatDate}
        emptyText={m.emptyCategory}
      />
    </Container>
  );
}
