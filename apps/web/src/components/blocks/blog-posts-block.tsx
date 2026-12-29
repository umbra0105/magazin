import { SectionHeading, storeButtonVariants } from "@ecom/ui";
import Link from "@/components/store-link";
import { BlogCards } from "@/components/storefront/blog/blog-cards";
import { blogDateFormatter, blogEnabled, latestBlogPosts } from "@/lib/blog";
import { BLOG_PATH } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";
import type { BlockProps } from "./block-context";
import { blockText } from "./block-text";
import { marked } from "./edit-mark";

const m = getMessages().storefront.blog;

async function postsOf(count: number) {
  try {
    return (await blogEnabled()) ? await latestBlogPosts(count) : [];
  } catch {
    // o pană de citire nu strică pagina: blocul lipsește
    return [];
  }
}

/** «Din blog»: ultimele articole publicate. Cu blogul oprit sau fără articole nu desenează nimic. */
export async function BlogPostsBlock({ data, context }: BlockProps<"blogPosts">) {
  const posts = await postsOf(data.count);
  if (posts.length === 0) return null;
  const lede = blockText(data.text, context);
  return (
    <section className="flex flex-col gap-8">
      <SectionHeading
        title={marked(context, "title", blockText(data.title, context) ?? "")}
        {...(lede ? { lede: marked(context, "text", lede) } : {})}
        action={
          <Link href={BLOG_PATH} className={storeButtonVariants({ variant: "secondary" })}>
            {m.allPosts}
          </Link>
        }
      />
      <BlogCards posts={posts} formatDate={await blogDateFormatter()} headingLevel={3} />
    </section>
  );
}
