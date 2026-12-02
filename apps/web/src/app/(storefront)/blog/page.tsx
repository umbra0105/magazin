import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { parseListingPage } from "@ecom/core";
import { Container } from "@ecom/ui";
import { BlogListing } from "@/components/storefront/blog/blog-listing";
import { blogDateFormatter, blogEnabled, listBlogCategories, listBlogPosts } from "@/lib/blog";
import { requireFeature } from "@/lib/features";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { BLOG_PATH, blogPageHref } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";

const m = getMessages().storefront.blog;

// flag-ul se verifică la fiecare cerere; datele vin din cache-ul blogului
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  if (!(await blogEnabled())) return {};
  const page = parseListingPage((await searchParams)["pagina"]);
  const { storeName } = await getStorefrontChrome();
  return {
    title: page > 1 ? `${m.title} - ${m.page(page)}` : m.title,
    description: m.description(storeName),
    alternates: { canonical: blogPageHref(BLOG_PATH, page) },
  };
}

export default async function BlogPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature("blog");
  const page = parseListingPage((await searchParams)["pagina"]);
  const [list, categories, formatDate] = await Promise.all([
    listBlogPosts(page),
    listBlogCategories(),
    blogDateFormatter(),
  ]);
  if (page > list.pageCount) notFound();
  return (
    <Container className="flex flex-col gap-8 py-8 sm:py-12">
      <h1 className="heading-display text-headline text-balance">{m.title}</h1>
      <BlogListing
        base={BLOG_PATH}
        posts={list.items}
        categories={categories}
        currentCategory={null}
        page={page}
        pageCount={list.pageCount}
        formatDate={formatDate}
        emptyText={m.empty}
      />
    </Container>
  );
}
