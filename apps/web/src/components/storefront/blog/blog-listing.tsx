import Link from "@/components/store-link";
import type { PublicBlogCard, PublicBlogCategory } from "@ecom/core";
import { blogCategoryHref, blogPageHref, BLOG_PATH } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";
import { BlogCards } from "./blog-cards";

const m = getMessages().storefront.blog;
const pages = getMessages().storefront.catalog.pagination;

const CHIP =
  "inline-flex h-11 items-center rounded-full px-5 text-sm font-medium transition-colors duration-(--motion) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";
const IDLE = `${CHIP} bg-card text-ink hover:bg-card-hover`;
const CURRENT = `${CHIP} bg-action text-action-fg`;

/** Lista blogului sau a unei categorii: categoriile cu articole, cardurile și paginarea cu legături reale. */
export function BlogListing({
  base,
  posts,
  categories,
  currentCategory,
  page,
  pageCount,
  formatDate,
  emptyText,
}: {
  base: string;
  posts: readonly PublicBlogCard[];
  categories: readonly PublicBlogCategory[];
  currentCategory: string | null;
  page: number;
  pageCount: number;
  formatDate: (iso: string) => string;
  emptyText: string;
}) {
  return (
    <>
      {categories.length > 0 ? (
        <nav aria-label={m.categories} className="flex flex-wrap gap-2">
          <Link
            href={BLOG_PATH}
            className={currentCategory === null ? CURRENT : IDLE}
            {...(currentCategory === null && { "aria-current": "page" as const })}
          >
            {m.all}
          </Link>
          {categories.map((category) => (
            <Link
              key={category.id}
              href={blogCategoryHref(category.slug)}
              className={currentCategory === category.slug ? CURRENT : IDLE}
              {...(currentCategory === category.slug && { "aria-current": "page" as const })}
            >
              {category.name}
            </Link>
          ))}
        </nav>
      ) : null}
      {posts.length === 0 ? (
        <p className="text-lede text-ink-secondary">{emptyText}</p>
      ) : (
        <BlogCards posts={posts} formatDate={formatDate} headingLevel={2} />
      )}
      {pageCount > 1 ? (
        <nav aria-label={pages.label} className="flex flex-wrap items-center justify-between gap-4">
          {page > 1 ? (
            <Link href={blogPageHref(base, page - 1)} rel="prev" className={IDLE}>
              {pages.previous}
            </Link>
          ) : (
            <span />
          )}
          <p className="text-sm text-ink-secondary">{pages.current(page, pageCount)}</p>
          {page < pageCount ? (
            <Link href={blogPageHref(base, page + 1)} rel="next" className={IDLE}>
              {pages.next}
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </>
  );
}
