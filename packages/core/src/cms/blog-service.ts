import { Prisma } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { cmsBlogTextsRo } from "@ecom/shared/cms-texts-ro";
import { pluralRo } from "@ecom/shared/plural";
import { z } from "zod";
import type { AuditService } from "../audit/audit-service";
import { generateUniqueSlug, SLUG_MAX_LENGTH, SLUG_PATTERN } from "../catalog/slug";
import { inTx, type Db } from "../db-tx";
import { assertCan, type PermissionSubject } from "../rbac/can";
import { prepareBlogContent, syncBlogMedia } from "./blog-content";
import {
  BLOG_AUTHOR_MAX,
  BLOG_CATEGORY_NAME_MAX,
  BLOG_COVER_ALT_MAX,
  BLOG_EXCERPT_MAX,
  BLOG_SEO_DESCRIPTION_MAX,
  BLOG_SEO_TITLE_MAX,
  BLOG_TITLE_MAX,
  CMS_TAG,
} from "./constants";
import { CmsError, cmsValidationError, type CmsIssue } from "./errors";
import type { CmsDeps } from "./page-service";
import { canonicalJson, parseInput } from "./page-support";
import { formatStoreDateTime, parseStoreDateTime } from "./store-datetime";

/**
 * Articolele și categoriile blogului (Faza 16c). Citirea cere `content.read`, orice scriere `content.write`, verificate
 * AICI. Textul trece prin curățarea blogului, datele programării se scriu în ora magazinului și se păstrează în UTC.
 * Salvarea unui articol publicat se vede imediat. Jurnalul primește identificatori, stări și numele câmpurilor schimbate,
 * niciodată texte.
 */

export interface BlogDeps extends CmsDeps {
  /** Fusul orar al magazinului (`regional.timezone`). */
  getTimeZone: () => Promise<string>;
}

export type BlogStatus = "draft" | "scheduled" | "published";

export interface BlogListItem {
  id: string;
  title: string;
  slug: string;
  /** Un articol programat ajuns la termen apare «publicat». */
  status: BlogStatus;
  categoryName: string | null;
  /** Data publicării sau a programării, în ora magazinului; gol la ciorne. */
  date: string;
}

export interface BlogEditorData {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  categoryId: string | null;
  authorName: string;
  coverMediaId: string | null;
  coverAlt: string;
  seoTitle: string;
  seoDescription: string;
  noindex: boolean;
  status: BlogStatus;
  date: string;
}

export interface BlogCategoryItem {
  id: string;
  name: string;
  slug: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  postCount: number;
}

const SLUG_MESSAGE = "Adresa poate conține doar litere mici, cifre și cratime.";

const required = (max: number, message: string) =>
  z
    .string({ error: message })
    .trim()
    .min(1, { error: message })
    .max(max, { error: `Cel mult ${max} de caractere.` });
const plain = (max: number) =>
  z
    .string({ error: "Valoare invalidă." })
    .trim()
    .max(max, { error: `Cel mult ${max} de caractere.` });
/** Gol sau doar spații = lipsă. */
const optional = (max: number) => plain(max).transform((value) => (value === "" ? null : value));
const slug = z
  .string({ error: SLUG_MESSAGE })
  .trim()
  .max(SLUG_MAX_LENGTH, { error: `Adresa are cel mult ${SLUG_MAX_LENGTH} de caractere.` })
  .regex(SLUG_PATTERN, { error: SLUG_MESSAGE });
const newSlug = z.union([z.literal(""), slug]).optional();
const reference = z.string({ error: "Valoare invalidă." }).min(1).max(40).nullable();
const title = required(BLOG_TITLE_MAX, "Titlul este obligatoriu.");

const createSchema = z.strictObject({ title, slug: newSlug });
const saveSchema = z.strictObject({
  title,
  slug,
  excerpt: optional(BLOG_EXCERPT_MAX),
  content: z.string({ error: "Valoare invalidă." }),
  categoryId: reference,
  authorName: required(BLOG_AUTHOR_MAX, "Autorul este obligatoriu."),
  coverMediaId: reference,
  coverAlt: plain(BLOG_COVER_ALT_MAX),
  seoTitle: optional(BLOG_SEO_TITLE_MAX),
  seoDescription: optional(BLOG_SEO_DESCRIPTION_MAX),
  noindex: z.boolean({ error: "Valoare invalidă." }),
});
const scheduleSchema = z.strictObject({ publishAt: plain(40) });

const categoryName = required(BLOG_CATEGORY_NAME_MAX, "Numele este obligatoriu.");
const categoryTexts = {
  description: optional(BLOG_SEO_DESCRIPTION_MAX).optional(),
  seoTitle: optional(BLOG_SEO_TITLE_MAX).optional(),
  seoDescription: optional(BLOG_SEO_DESCRIPTION_MAX).optional(),
};
const categoryCreateSchema = z.strictObject({
  name: categoryName,
  slug: newSlug,
  ...categoryTexts,
});
const categoryUpdateSchema = z.strictObject({
  name: categoryName.optional(),
  slug: slug.optional(),
  ...categoryTexts,
});

type PostRow = Prisma.BlogPostGetPayload<Record<string, never>>;

/** Starea de azi: un articol programat ajuns la termen e deja public. */
function effectiveStatus(row: Pick<PostRow, "status" | "publishAt">, now: Date): BlogStatus {
  if (row.status === "published") return "published";
  if (row.status !== "scheduled") return "draft";
  return row.publishAt && row.publishAt <= now ? "published" : "scheduled";
}

const postNotFound = () => new CmsError("CMS_BLOG_POST_NOT_FOUND", "Articolul nu există.");
const categoryNotFound = () => new CmsError("CMS_BLOG_CATEGORY_NOT_FOUND", "Categoria nu există.");
const slugTaken = (value: string, what: "articol" | "categorie") =>
  new CmsError(
    "CMS_BLOG_SLUG_TAKEN",
    `Adresa «${value}» e deja folosită de ${what === "articol" ? "alt articol" : "altă categorie"}. Alege altă adresă.`,
  );

export class BlogService {
  constructor(private readonly deps: BlogDeps) {}

  async timeZone(subject: PermissionSubject | null): Promise<string> {
    assertCan(subject, "content.read");
    return this.deps.getTimeZone();
  }

  async list(
    subject: PermissionSubject | null,
    filter: { categoryId?: string; q?: string },
  ): Promise<BlogListItem[]> {
    assertCan(subject, "content.read");
    const q = filter.q?.trim().slice(0, 120);
    const rows = await this.deps.db.blogPost.findMany({
      where: {
        ...(filter.categoryId && { categoryId: filter.categoryId }),
        ...(q && { title: { contains: q, mode: "insensitive" as const } }),
      },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: 500,
      include: { category: { select: { name: true } } },
    });
    const zone = await this.deps.getTimeZone();
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      slug: row.slug,
      status: effectiveStatus(row, this.now()),
      categoryName: row.category?.name ?? null,
      date: this.date(row, zone),
    }));
  }

  async get(subject: PermissionSubject | null, id: string): Promise<BlogEditorData> {
    assertCan(subject, "content.read");
    const row = await this.deps.db.blogPost.findUnique({ where: { id } });
    if (!row) throw postNotFound();
    return {
      id: row.id,
      title: row.title,
      slug: row.slug,
      excerpt: row.excerpt ?? "",
      content: row.content ?? "",
      categoryId: row.categoryId,
      authorName: row.authorName,
      coverMediaId: row.coverMediaId,
      coverAlt: row.coverAlt ?? "",
      seoTitle: row.seoTitle ?? "",
      seoDescription: row.seoDescription ?? "",
      noindex: row.noindex,
      status: effectiveStatus(row, this.now()),
      date: this.date(row, await this.deps.getTimeZone()),
    };
  }

  /** Un articol nou, ciornă; autorul pornește cu numele celui care îl creează. */
  async create(subject: PermissionSubject | null, input: unknown): Promise<{ id: string }> {
    assertCan(subject, "content.write");
    const data = parseInput(createSchema, input);
    const taken = async (value: string) =>
      (await this.deps.db.blogPost.findUnique({ where: { slug: value }, select: { id: true } })) !==
      null;
    if (data.slug && (await taken(data.slug))) throw slugTaken(data.slug, "articol");
    const address = data.slug || (await generateUniqueSlug(data.title, taken));
    const user = await this.deps.db.user.findUnique({
      where: { id: subject.userId },
      select: { name: true },
    });
    const authorName = user?.name.trim().slice(0, BLOG_AUTHOR_MAX) || cmsBlogTextsRo.defaultAuthor;
    const row = await this.unique(address, "articol", () =>
      this.deps.db.blogPost.create({
        data: { title: data.title, slug: address, authorName, authorId: subject.userId },
        select: { id: true },
      }),
    );
    await this.record(subject, "cms.blog.post.create", "blog_post", row.id, {
      after: { status: "draft" },
    });
    await this.refresh();
    return row;
  }

  async save(subject: PermissionSubject | null, id: string, input: unknown): Promise<void> {
    assertCan(subject, "content.write");
    const data = parseInput(saveSchema, input);
    const change = await this.unique(data.slug, "articol", () =>
      inTx(this.deps.db, async (tx) => {
        const row = await this.lock(tx, id);
        const issues: CmsIssue[] = [];
        if (data.coverMediaId !== null) {
          if (data.coverAlt === "") {
            issues.push({
              path: "coverAlt",
              message: "Textul alternativ este obligatoriu când există o copertă.",
            });
          }
          const usable = await tx.media.count({
            where: {
              id: data.coverMediaId,
              mime: { startsWith: "image/" },
              status: { not: "failed" },
            },
          });
          if (usable === 0) {
            issues.push({
              path: "coverMediaId",
              message: "Imaginea aleasă nu mai există sau nu poate fi folosită.",
            });
          }
        }
        if (
          data.categoryId !== null &&
          (await tx.blogCategory.count({ where: { id: data.categoryId } })) === 0
        ) {
          issues.push({ path: "categoryId", message: "Categoria aleasă nu mai există." });
        }
        if (issues.length > 0) throw cmsValidationError(issues);
        const content = await prepareBlogContent(tx, data.content);
        const next = {
          title: data.title,
          slug: data.slug,
          excerpt: data.excerpt,
          content: content.html,
          categoryId: data.categoryId,
          authorName: data.authorName,
          coverMediaId: data.coverMediaId,
          coverAlt: data.coverMediaId === null ? null : data.coverAlt,
          seoTitle: data.seoTitle,
          seoDescription: data.seoDescription,
          noindex: data.noindex,
        };
        const changed = (Object.keys(next) as (keyof typeof next)[]).filter(
          (field) => canonicalJson(row[field]) !== canonicalJson(next[field]),
        );
        if (changed.length === 0) return null;
        if (next.slug !== row.slug) {
          const other = await tx.blogPost.findUnique({
            where: { slug: next.slug },
            select: { id: true },
          });
          if (other) throw slugTaken(next.slug, "articol");
        }
        await tx.blogPost.update({ where: { id }, data: next });
        await syncBlogMedia(tx, id, [next.coverMediaId, ...content.mediaIds]);
        return {
          status: effectiveStatus(row, this.now()),
          changed,
          mediaCount: content.mediaIds.length + (next.coverMediaId ? 1 : 0),
        };
      }),
    );
    if (!change) return;
    await this.record(subject, "cms.blog.post.update", "blog_post", id, { after: change });
    await this.refresh();
  }

  async publishNow(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "content.write");
    const before = await inTx(this.deps.db, async (tx) => {
      const row = await this.lock(tx, id);
      if (row.status === "published") return null;
      const due = effectiveStatus(row, this.now()) === "published";
      // textul se curăță din nou la publicare: nu avem încredere în ce e în bază
      const content = await prepareBlogContent(tx, row.content ?? "");
      await tx.blogPost.update({
        where: { id },
        data: {
          status: "published",
          publishedAt: due ? row.publishAt : this.now(),
          publishAt: null,
          content: content.html,
        },
      });
      await syncBlogMedia(tx, id, [row.coverMediaId, ...content.mediaIds]);
      return row.status;
    });
    if (before === null) return;
    await this.record(subject, "cms.blog.post.publish", "blog_post", id, {
      before: { status: before },
      after: { status: "published" },
    });
    await this.refresh();
  }

  async schedule(subject: PermissionSubject | null, id: string, input: unknown): Promise<void> {
    assertCan(subject, "content.write");
    const { publishAt } = parseInput(scheduleSchema, input);
    const moment = parseStoreDateTime(publishAt, await this.deps.getTimeZone());
    const problem = (message: string) => cmsValidationError([{ path: "publishAt", message }]);
    if (!moment) throw problem("Scrie data ca zz.ll.aaaa oo:mm, de exemplu 05.12.2026 08:00.");
    if (moment <= this.now()) throw problem("Data programării trebuie să fie în viitor.");
    const before = await inTx(this.deps.db, async (tx) => {
      const row = await this.lock(tx, id);
      if (effectiveStatus(row, this.now()) === "published") {
        throw new CmsError(
          "CMS_BLOG_ALREADY_PUBLISHED",
          "Articolul e publicat. Retrage-l întâi, apoi programează-l.",
        );
      }
      await tx.blogPost.update({
        where: { id },
        data: { status: "scheduled", publishAt: moment, publishedAt: null },
      });
      return row.status;
    });
    await this.record(subject, "cms.blog.post.schedule", "blog_post", id, {
      before: { status: before },
      after: { status: "scheduled", publishAt: moment.toISOString() },
    });
    await this.refresh();
  }

  /** «Retrage»: articolul redevine ciornă și dispare din vitrină. */
  async unpublish(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "content.write");
    const before = await inTx(this.deps.db, async (tx) => {
      const row = await this.lock(tx, id);
      if (row.status === "draft") return null;
      await tx.blogPost.update({
        where: { id },
        data: { status: "draft", publishAt: null, publishedAt: null },
      });
      return row.status;
    });
    if (before === null) return;
    await this.record(subject, "cms.blog.post.unpublish", "blog_post", id, {
      before: { status: before },
      after: { status: "draft" },
    });
    await this.refresh();
  }

  async delete(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "content.write");
    const status = await inTx(this.deps.db, async (tx) => {
      const row = await this.lock(tx, id);
      await tx.blogPost.delete({ where: { id } });
      return row.status;
    });
    await this.record(subject, "cms.blog.post.delete", "blog_post", id, { before: { status } });
    await this.refresh();
  }

  // ---------------------------------------------------------------- categorii

  async listCategories(subject: PermissionSubject | null): Promise<BlogCategoryItem[]> {
    assertCan(subject, "content.read");
    const rows = await this.deps.db.blogCategory.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
      include: { _count: { select: { posts: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description ?? "",
      seoTitle: row.seoTitle ?? "",
      seoDescription: row.seoDescription ?? "",
      postCount: row._count.posts,
    }));
  }

  async createCategory(subject: PermissionSubject | null, input: unknown): Promise<{ id: string }> {
    assertCan(subject, "content.write");
    const data = parseInput(categoryCreateSchema, input);
    const taken = async (value: string) =>
      (await this.deps.db.blogCategory.findUnique({
        where: { slug: value },
        select: { id: true },
      })) !== null;
    if (data.slug && (await taken(data.slug))) throw slugTaken(data.slug, "categorie");
    const address = data.slug || (await generateUniqueSlug(data.name, taken));
    const last = await this.deps.db.blogCategory.aggregate({ _max: { sortOrder: true } });
    const row = await this.unique(address, "categorie", () =>
      this.deps.db.blogCategory.create({
        data: {
          name: data.name,
          slug: address,
          description: data.description ?? null,
          seoTitle: data.seoTitle ?? null,
          seoDescription: data.seoDescription ?? null,
          sortOrder: (last._max.sortOrder ?? -1) + 1,
        },
        select: { id: true },
      }),
    );
    await this.record(subject, "cms.blog.categories.create", "blog_category", row.id, {});
    await this.refresh();
    return row;
  }

  async updateCategory(
    subject: PermissionSubject | null,
    id: string,
    input: unknown,
  ): Promise<void> {
    assertCan(subject, "content.write");
    const patch = parseInput(categoryUpdateSchema, input);
    const changed = await this.unique(patch.slug ?? "", "categorie", () =>
      inTx(this.deps.db, async (tx) => {
        const row = await tx.blogCategory.findUnique({ where: { id } });
        if (!row) throw categoryNotFound();
        const changes = Object.fromEntries(
          Object.entries(patch).filter(
            ([key, value]) => value !== undefined && value !== row[key as keyof typeof row],
          ),
        );
        if (Object.keys(changes).length === 0) return null;
        await tx.blogCategory.update({ where: { id }, data: changes });
        return Object.keys(changes);
      }),
    );
    if (!changed) return;
    await this.record(subject, "cms.blog.categories.update", "blog_category", id, {
      after: { changed },
    });
    await this.refresh();
  }

  async moveCategory(
    subject: PermissionSubject | null,
    id: string,
    direction: "up" | "down",
  ): Promise<void> {
    assertCan(subject, "content.write");
    const position = await inTx(this.deps.db, async (tx) => {
      // toate categoriile blocate: două mutări simultane se fac pe rând
      await tx.$queryRaw`SELECT id FROM blog_category ORDER BY id FOR UPDATE`;
      const rows = await tx.blogCategory.findMany({
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
        select: { id: true },
      });
      const order = rows.map((row) => row.id);
      const from = order.indexOf(id);
      if (from < 0) throw categoryNotFound();
      const to = from + (direction === "up" ? -1 : 1);
      if (to < 0 || to >= order.length) return null;
      order.splice(from, 1);
      order.splice(to, 0, id);
      for (const [sortOrder, categoryId] of order.entries()) {
        await tx.blogCategory.update({ where: { id: categoryId }, data: { sortOrder } });
      }
      return to;
    });
    if (position === null) return;
    await this.record(subject, "cms.blog.categories.move", "blog_category", id, {
      after: { position },
    });
    await this.refresh();
  }

  async deleteCategory(subject: PermissionSubject | null, id: string): Promise<void> {
    assertCan(subject, "content.write");
    await inTx(this.deps.db, async (tx) => {
      const row = await tx.blogCategory.findUnique({
        where: { id },
        include: { _count: { select: { posts: true } } },
      });
      if (!row) throw categoryNotFound();
      if (row._count.posts > 0) throw inUse(row.name, row._count.posts);
      await tx.blogCategory.delete({ where: { id } });
    });
    await this.record(subject, "cms.blog.categories.delete", "blog_category", id, {});
    await this.refresh();
  }

  // ---------------------------------------------------------------- interne

  private date(row: Pick<PostRow, "publishAt" | "publishedAt">, zone: string): string {
    const at = row.publishedAt ?? row.publishAt;
    return at ? formatStoreDateTime(at, zone) : "";
  }

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  private async lock(tx: Prisma.TransactionClient, id: string): Promise<PostRow> {
    await tx.$queryRaw`SELECT id FROM blog_post WHERE id = ${id} FOR UPDATE`;
    const row = await tx.blogPost.findUnique({ where: { id } });
    if (!row) throw postNotFound();
    return row;
  }

  /** Unicitatea impusă de bază (două cereri simultane) iese cu același mesaj ca verificarea de dinainte. */
  private async unique<T>(
    address: string,
    what: "articol" | "categorie",
    write: () => Promise<T>,
  ): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw slugTaken(address, what);
      }
      throw error;
    }
  }

  private record(
    subject: PermissionSubject,
    action: string,
    entity: "blog_post" | "blog_category",
    id: string,
    data: { before?: unknown; after?: unknown },
  ): Promise<void> {
    return this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action,
      entity,
      entityId: id,
      ...data,
    });
  }

  private async refresh(): Promise<void> {
    try {
      await this.deps.invalidate?.([CMS_TAG]);
    } catch (error) {
      // scrierea e deja făcută; paginile au și un timp de reîmprospătare propriu
      getLogger().warn({ err: error }, "invalidarea cache-ului blogului a eșuat");
    }
  }
}

function inUse(name: string, count: number): CmsError {
  return new CmsError(
    "CMS_BLOG_CATEGORY_IN_USE",
    `Categoria «${name}» nu se poate șterge: are ${pluralRo(count, "articol", "articole", "de articole")}. Mută sau șterge întâi articolele.`,
  );
}

/**
 * Trece la «publicat» articolele programate ajunse la termen, cu momentul programat ca dată a publicării. Idempotent (o
 * singură comandă condiționată). Vitrina le arată și fără această trecere; ea ține starea la zi.
 */
export async function promoteDueBlogPosts(db: Db, audit: AuditService, at: Date): Promise<number> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    UPDATE blog_post SET status = 'published', "publishedAt" = "publishAt", "publishAt" = NULL, "updatedAt" = ${at}
    WHERE status = 'scheduled' AND "publishAt" <= ${at}
    RETURNING id`;
  for (const row of rows) {
    await audit.record({
      actorId: null,
      actorLabel: "sistem",
      action: "cms.blog.post.publish_scheduled",
      entity: "blog_post",
      entityId: row.id,
      before: { status: "scheduled" },
      after: { status: "published" },
    });
  }
  return rows.length;
}
