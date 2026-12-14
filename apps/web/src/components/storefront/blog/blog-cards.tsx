import Link from "@/components/store-link";
import type { PublicBlogCard } from "@ecom/core";
import { StoreImage } from "@ecom/ui";
import { blogPostHref } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";

const m = getMessages().storefront.blog;

/** Cardurile articolelor: copertă (cu dimensiuni explicite), titlu ca legătură, data, autorul și rezumatul. */
export function BlogCards({
  posts,
  formatDate,
  headingLevel,
}: {
  posts: readonly PublicBlogCard[];
  formatDate: (iso: string) => string;
  headingLevel: 2 | 3;
}) {
  const Title = headingLevel === 2 ? "h2" : "h3";
  return (
    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {posts.map((post) => (
        <li key={post.id} data-blog-card={post.slug}>
          <article className="relative flex h-full flex-col overflow-hidden rounded-card bg-card">
            {post.cover ? (
              <div className="aspect-video bg-media">
                <StoreImage
                  src={post.cover.image.src}
                  {...(post.cover.image.srcSet ? { srcSet: post.cover.image.srcSet } : {})}
                  alt={post.cover.alt}
                  width={post.cover.image.width}
                  height={post.cover.image.height}
                  sizes="(min-width: 64rem) 33vw, (min-width: 40rem) 50vw, 100vw"
                  className="size-full object-cover"
                />
              </div>
            ) : null}
            <div className="flex flex-1 flex-col gap-2 p-5">
              <Title className="text-lg font-semibold text-balance">
                <Link
                  href={blogPostHref(post.slug)}
                  className="rounded-sm after:absolute after:inset-0 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  {post.title}
                </Link>
              </Title>
              <p className="text-sm text-ink-secondary">
                <time dateTime={post.date}>{formatDate(post.date)}</time>
                {" · "}
                {m.by(post.authorName)}
              </p>
              {post.excerpt ? <p className="text-ink-secondary">{post.excerpt}</p> : null}
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}
