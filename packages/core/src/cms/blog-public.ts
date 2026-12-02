import { Prisma } from "@ecom/db";
import type { StorageDriver } from "@ecom/integrations";
import type { Db } from "../db-tx";
import { resolvePageImages, type PageImage } from "./public-images";

/**
 * Cititorul PUBLIC al blogului (Faza 16c). Ce se vede se hotărăște după ceas, la momentul `at`: publicatele și cele
 * programate ajunse la termen (chiar dacă jobul care le trece la «publicat» încă n-a rulat). O ciornă sau un articol
 * programat în viitor nu iese de aici: nici în pagini, nici în liste, nici în harta sitului.
 */

export interface PublicBlogCard {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  authorName: string;
  /** Data publicării (ISO); trece prin cache-ul vitrinei. */
  date: string;
  cover: { alt: string; image: PageImage } | null;
  category: { slug: string; name: string } | null;
}

export interface PublicBlogPost extends PublicBlogCard {
  updatedAt: string;
  /** HTML-ul salvat; se re-curăță la afișare. */
  content: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  noindex: boolean;
}

export interface PublicBlogCategory {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
}

const visibleWhere = (at: Date): Prisma.BlogPostWhereInput => ({
  OR: [{ status: "published" }, { status: "scheduled", publishAt: { lte: at } }],
});

const CARD = {
  id: true,
  slug: true,
  title: true,
  excerpt: true,
  authorName: true,
  publishedAt: true,
  publishAt: true,
  coverMediaId: true,
  coverAlt: true,
  category: { select: { slug: true, name: true } },
} satisfies Prisma.BlogPostSelect;

type CardRow = Prisma.BlogPostGetPayload<{ select: typeof CARD }>;

function card(row: CardRow, images: Readonly<Record<string, PageImage>>): PublicBlogCard {
  const image = row.coverMediaId ? images[row.coverMediaId] : undefined;
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    authorName: row.authorName,
    date: (row.publishedAt ?? row.publishAt ?? new Date(0)).toISOString(),
    cover: image ? { alt: row.coverAlt ?? "", image } : null,
    category: row.category,
  };
}

const coverIds = (rows: readonly { coverMediaId: string | null }[]): string[] =>
  rows.flatMap((row) => (row.coverMediaId ? [row.coverMediaId] : []));

/** Articolele vizibile, cele mai noi întâi, pe pagini (de la 1). */
export async function listPublicBlogPosts(
  db: Db,
  storage: StorageDriver,
  options: { at: Date; page: number; perPage: number; categoryId?: string },
): Promise<{ items: PublicBlogCard[]; total: number }> {
  const { at, page, perPage, categoryId } = options;
  const where = Prisma.sql`(status = 'published' OR (status = 'scheduled' AND "publishAt" <= ${at}))
    ${categoryId === undefined ? Prisma.empty : Prisma.sql`AND "categoryId" = ${categoryId}`}`;
  const [counted, ids] = await Promise.all([
    db.$queryRaw<{ count: bigint }[]>(
      Prisma.sql`SELECT count(*) AS count FROM blog_post WHERE ${where}`,
    ),
    db.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT id FROM blog_post WHERE ${where}
        ORDER BY COALESCE("publishedAt", "publishAt") DESC, id
        LIMIT ${perPage} OFFSET ${(Math.max(1, page) - 1) * perPage}`,
    ),
  ]);
  const rows = await db.blogPost.findMany({
    where: { id: { in: ids.map((row) => row.id) } },
    select: CARD,
  });
  const images = await resolvePageImages(db, storage, coverIds(rows));
  const byId = new Map(rows.map((row) => [row.id, row]));
  return {
    total: Number(counted[0]?.count ?? 0n),
    items: ids.flatMap(({ id }) => {
      const row = byId.get(id);
      return row ? [card(row, images)] : [];
    }),
  };
}

export async function latestPublicBlogPosts(
  db: Db,
  storage: StorageDriver,
  count: number,
  at: Date,
): Promise<PublicBlogCard[]> {
  return (await listPublicBlogPosts(db, storage, { at, page: 1, perPage: count })).items;
}

export async function getPublicBlogPost(
  db: Db,
  storage: StorageDriver,
  slug: string,
  at: Date,
): Promise<PublicBlogPost | null> {
  const row = await db.blogPost.findFirst({
    where: { slug, ...visibleWhere(at) },
    select: {
      ...CARD,
      updatedAt: true,
      content: true,
      seoTitle: true,
      seoDescription: true,
      noindex: true,
    },
  });
  if (!row) return null;
  const images = await resolvePageImages(db, storage, coverIds([row]));
  return {
    ...card(row, images),
    updatedAt: row.updatedAt.toISOString(),
    content: row.content,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    noindex: row.noindex,
  };
}

const CATEGORY = {
  id: true,
  slug: true,
  name: true,
  description: true,
  seoTitle: true,
  seoDescription: true,
} satisfies Prisma.BlogCategorySelect;

export function getPublicBlogCategory(db: Db, slug: string): Promise<PublicBlogCategory | null> {
  return db.blogCategory.findUnique({ where: { slug }, select: CATEGORY });
}

/** Categoriile cu cel puțin un articol vizibil, în ordinea din admin. */
export function listPublicBlogCategories(db: Db, at: Date): Promise<PublicBlogCategory[]> {
  return db.blogCategory.findMany({
    where: { posts: { some: visibleWhere(at) } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: CATEGORY,
  });
}

/** Plafon tehnic al hărții sitului. */
const SITEMAP_LIMIT = 10_000;

export async function blogSitemapEntries(
  db: Db,
  at: Date,
): Promise<{ posts: { slug: string; updatedAt: Date }[]; categories: { slug: string }[] }> {
  const [posts, categories] = await Promise.all([
    db.blogPost.findMany({
      where: { noindex: false, ...visibleWhere(at) },
      orderBy: { slug: "asc" },
      take: SITEMAP_LIMIT,
      select: { slug: true, updatedAt: true },
    }),
    listPublicBlogCategories(db, at),
  ]);
  return { posts, categories: categories.map((category) => ({ slug: category.slug })) };
}
