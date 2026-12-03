import { getDb } from "@ecom/db";
import { LocalStorageDriver, deriveSigningKey } from "@ecom/integrations";
import { DomainError, ValidationError } from "@ecom/shared";
import { afterAll, describe, expect, it } from "vitest";
import { AuditService } from "../audit/audit-service";
import { cmsMedia, roleSubject, uid } from "../test-utils/cms-fixtures";
import { MemoryAudit } from "../test-utils/memory-audit";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import {
  blogSitemapEntries,
  getPublicBlogPost,
  latestPublicBlogPosts,
  listPublicBlogCategories,
  listPublicBlogPosts,
} from "./blog-public";
import { BlogService, promoteDueBlogPosts } from "./blog-service";
import { CMS_TAG } from "./constants";
import { cmsIssuesOf } from "./errors";

/**
 * Blogul (Faza 16c), pe Postgres real, în tranzacție anulată: drepturi în serviciu, HTML curățat la scriere, programare
 * după ceas, ciorna și programatul care nu se văd nicăieri, audit fără texte. Toate momentele pleacă din `NOW`, injectat.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const storage = new LocalStorageDriver({
  rootDir: "unused-in-test",
  appUrl: "https://magazin.test",
  signingKey: deriveSigningKey(Buffer.alloc(32, 9).toString("base64")),
});
const NOW = new Date("2031-05-10T12:00:00Z");
const MINUTE = 60_000;
const later = (minutes: number) => new Date(NOW.getTime() + minutes * MINUTE);
/** Ora magazinului (București, vara: UTC+3), relativ la `NOW`. */
const local = (minutes: number): string => {
  const at = later(minutes + 180);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(at.getUTCDate())}.${two(at.getUTCMonth() + 1)}.${at.getUTCFullYear()} ${two(at.getUTCHours())}:${two(at.getUTCMinutes())}`;
};

async function world(tx: TestTx) {
  await tx.blogPost.deleteMany({});
  await tx.blogCategory.deleteMany({});
  const audit = new MemoryAudit();
  const invalidated: string[][] = [];
  const editor = roleSubject("editor");
  await tx.user.create({ data: { id: editor.userId, name: "Ana Redactor", email: editor.email } });
  return {
    tx,
    audit,
    invalidated,
    editor,
    reader: roleSubject("editor", ["admin.access", "content.read"]),
    manager: roleSubject("manager"),
    blog: new BlogService({
      db: tx,
      audit: new AuditService(audit),
      invalidate: (tags) => {
        invalidated.push([...tags]);
      },
      now: () => NOW,
      getTimeZone: async () => "Europe/Bucharest",
    }),
  };
}

type World = Awaited<ReturnType<typeof world>>;

const run = <T>(fn: (context: World) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => fn(await world(tx)));

const draft = (over: Record<string, unknown> = {}) => ({
  title: "Pregătirea piscinei",
  slug: `pregatire-${uid()}`,
  excerpt: "Pe scurt",
  content: "<p>Text</p>",
  categoryId: null,
  authorName: "Ana Redactor",
  coverMediaId: null,
  coverAlt: "",
  seoTitle: "",
  seoDescription: "",
  noindex: false,
  ...over,
});

async function article(c: World, over: Record<string, unknown> = {}) {
  const input = draft(over);
  const { id } = await c.blog.create(c.editor, { title: input.title, slug: input.slug });
  await c.blog.save(c.editor, id, input);
  return { id, slug: input.slug };
}

const codeOf = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
    return "ok";
  } catch (error) {
    if (error instanceof DomainError) return error.code;
    throw error;
  }
};

const issues = async (promise: Promise<unknown>): Promise<string[]> => {
  try {
    await promise;
    return [];
  } catch (error) {
    if (!(error instanceof ValidationError)) throw error;
    return cmsIssuesOf(error).map((issue) => issue.path);
  }
};

/** Tot ce vede un vizitator, la momentul `at`. */
async function visible(c: World, slug: string, at: Date) {
  const [post, list, latest, sitemap] = await Promise.all([
    getPublicBlogPost(c.tx, storage, slug, at),
    listPublicBlogPosts(c.tx, storage, { at, page: 1, perPage: 50 }),
    latestPublicBlogPosts(c.tx, storage, 6, at),
    blogSitemapEntries(c.tx, at),
  ]);
  return [
    post !== null,
    list.items.some((p) => p.slug === slug),
    latest.some((p) => p.slug === slug),
    sitemap.posts.some((p) => p.slug === slug),
  ];
}
const NOWHERE = [false, false, false, false];
const EVERYWHERE = [true, true, true, true];

describe("articolul: creare și salvare", () => {
  it("pornește ca ciornă, cu autorul numele utilizatorului; adresa se propune din titlu și e unică", async () => {
    await run(async (c) => {
      const title = `Vară ${uid()}`;
      const { id } = await c.blog.create(c.editor, { title });
      expect(await c.blog.get(c.editor, id)).toMatchObject({
        title,
        status: "draft",
        authorName: "Ana Redactor",
        content: "",
      });
      const second = await c.blog.create(c.editor, { title });
      expect((await c.blog.get(c.editor, second.id)).slug).toMatch(/-2$/);
      const { slug } = await c.blog.get(c.editor, id);
      expect(await codeOf(c.blog.create(c.editor, { title, slug }))).toBe("CMS_BLOG_SLUG_TAKEN");
    });
  });

  it("HTML-ul se curăță la scriere, o legătură nepermisă refuză salvarea, iar fișierele se țin la zi", async () => {
    await run(async (c) => {
      const [cover, inline] = [await cmsMedia(c.tx), await cmsMedia(c.tx)];
      const { id } = await article(c, {
        content: `<p onclick="x()">Bun<script>rau()</script></p><img data-media-id="${inline.id}" alt="Poză"><img data-media-id="cmedia0000000000000999" alt="x">`,
        coverMediaId: cover.id,
        coverAlt: "Coperta",
      });
      const row = await c.tx.blogPost.findUniqueOrThrow({ where: { id } });
      expect(row.content).toBe(`<p>Bun</p><img alt="Poză" data-media-id="${inline.id}" />`);
      const linked = async () =>
        (await c.tx.blogPostMedia.findMany({ where: { postId: id } })).map((l) => l.mediaId).sort();
      expect(await linked()).toEqual([cover.id, inline.id].sort());
      expect(
        await issues(c.blog.save(c.editor, id, draft({ content: '<a href="javascript:x">a</a>' }))),
      ).toContain("content");
      await c.blog.save(c.editor, id, draft({ content: "<p>fără</p>" }));
      expect(await linked()).toEqual([]);
    });
  });

  it("verifică fiecare câmp", async () => {
    await run(async (c) => {
      const { id } = await article(c);
      const save = (over: Record<string, unknown>) =>
        issues(c.blog.save(c.editor, id, draft(over)));
      const pdf = await cmsMedia(c.tx, { mime: "application/pdf" });
      expect(await save({ title: " " })).toContain("title");
      expect(await save({ slug: "Rău" })).toContain("slug");
      expect(await save({ authorName: "" })).toContain("authorName");
      expect(await save({ excerpt: "a".repeat(501) })).toContain("excerpt");
      expect(await save({ coverMediaId: pdf.id, coverAlt: "x" })).toContain("coverMediaId");
      expect(await save({ coverMediaId: (await cmsMedia(c.tx)).id })).toContain("coverAlt");
      expect(await save({ categoryId: "nu-exista" })).toContain("categoryId");
    });
  });
});

describe("publicarea și programarea", () => {
  it("ciorna nu se vede nicăieri; «Publică acum» o arată; «Retrage» o ascunde imediat", async () => {
    await run(async (c) => {
      const { id, slug } = await article(c);
      expect(await visible(c, slug, NOW)).toEqual(NOWHERE);
      await c.blog.publishNow(c.editor, id);
      expect(await visible(c, slug, NOW)).toEqual(EVERYWHERE);
      await c.blog.unpublish(c.editor, id);
      expect(await visible(c, slug, NOW)).toEqual(NOWHERE);
      expect(await c.tx.blogPost.findUniqueOrThrow({ where: { id } })).toMatchObject({
        status: "draft",
        publishedAt: null,
        publishAt: null,
      });
    });
  });

  it("programatul nu se vede înainte de oră și apare la oră fără nicio salvare și fără worker", async () => {
    await run(async (c) => {
      const { id, slug } = await article(c);
      await c.blog.schedule(c.editor, id, { publishAt: local(30) });
      expect((await c.blog.get(c.editor, id)).status).toBe("scheduled");
      expect(await visible(c, slug, NOW)).toEqual(NOWHERE);
      expect(await visible(c, slug, later(29))).toEqual(NOWHERE);
      expect(await visible(c, slug, later(30))).toEqual(EVERYWHERE);
      const post = await getPublicBlogPost(c.tx, storage, slug, later(31));
      expect(post?.date).toBe(later(30).toISOString());
    });
  });

  it("momentul programat trebuie să fie în viitor; un articol publicat se retrage întâi", async () => {
    await run(async (c) => {
      const { id } = await article(c);
      for (const publishAt of ["", "mâine", local(0), local(-5)]) {
        expect(await issues(c.blog.schedule(c.editor, id, { publishAt })), publishAt).toContain(
          "publishAt",
        );
      }
      await c.blog.publishNow(c.editor, id);
      expect(await codeOf(c.blog.schedule(c.editor, id, { publishAt: local(30) }))).toBe(
        "CMS_BLOG_ALREADY_PUBLISHED",
      );
    });
  });

  it("jobul trece la «publicat» doar programatele ajunse la termen, cu data lor, o singură dată", async () => {
    await run(async (c) => {
      const due = await article(c);
      const future = await article(c);
      const idle = await article(c);
      await c.blog.schedule(c.editor, due.id, { publishAt: local(10) });
      await c.blog.schedule(c.editor, future.id, { publishAt: local(100) });
      c.audit.rows.length = 0;
      const audit = new AuditService(c.audit);
      expect(await promoteDueBlogPosts(c.tx, audit, later(11))).toBe(1);
      expect(await promoteDueBlogPosts(c.tx, audit, later(11))).toBe(0);
      expect(await c.tx.blogPost.findUniqueOrThrow({ where: { id: due.id } })).toMatchObject({
        status: "published",
        publishAt: null,
        publishedAt: later(10),
      });
      expect((await c.tx.blogPost.findUniqueOrThrow({ where: { id: future.id } })).status).toBe(
        "scheduled",
      );
      expect((await c.tx.blogPost.findUniqueOrThrow({ where: { id: idle.id } })).status).toBe(
        "draft",
      );
      expect(c.audit.rows).toMatchObject([
        { action: "cms.blog.post.publish_scheduled", entityId: due.id, actorId: null },
      ]);
    });
  });
});

describe("listele publice", () => {
  it("cele mai noi întâi, pe pagini, și pe categorie", async () => {
    await run(async (c) => {
      const { id: categoryId } = await c.blog.createCategory(c.editor, {
        name: `Sfaturi ${uid()}`,
      });
      const first = await article(c, { categoryId });
      const second = await article(c);
      const third = await article(c, { categoryId });
      await c.blog.publishNow(c.editor, first.id);
      await c.blog.schedule(c.editor, second.id, { publishAt: local(5) });
      await c.blog.schedule(c.editor, third.id, { publishAt: local(8) });
      const page = async (n: number, category?: string) =>
        listPublicBlogPosts(c.tx, storage, {
          at: later(10),
          page: n,
          perPage: 2,
          ...(category && { categoryId: category }),
        });
      const one = await page(1);
      expect(one.total).toBe(3);
      expect(one.items.map((p) => p.slug)).toEqual([third.slug, second.slug]);
      expect((await page(2)).items.map((p) => p.slug)).toEqual([first.slug]);
      expect((await page(1, categoryId)).items.map((p) => p.slug)).toEqual([
        third.slug,
        first.slug,
      ]);
    });
  });

  it("categoriile din meniul blogului și din harta sitului sunt doar cele cu articole vizibile; «noindex» lipsește din hartă", async () => {
    await run(async (c) => {
      const used = await c.blog.createCategory(c.editor, { name: `Cu ${uid()}` });
      const empty = await c.blog.createCategory(c.editor, { name: `Fără ${uid()}` });
      const post = await article(c, { categoryId: used.id, noindex: true });
      await article(c, { categoryId: empty.id });
      await c.blog.publishNow(c.editor, post.id);
      expect((await listPublicBlogCategories(c.tx, NOW)).map((x) => x.id)).toEqual([used.id]);
      const sitemap = await blogSitemapEntries(c.tx, NOW);
      expect(sitemap.posts).toEqual([]);
      expect(sitemap.categories).toHaveLength(1);
      expect((await getPublicBlogPost(c.tx, storage, post.slug, NOW))?.noindex).toBe(true);
    });
  });
});

describe("categoriile", () => {
  it("o categorie cu articole nu se șterge (mesaj cu numărul); mutarea schimbă ordinea", async () => {
    await run(async (c) => {
      const a = await c.blog.createCategory(c.editor, { name: "Alfa" });
      const b = await c.blog.createCategory(c.editor, { name: "Beta" });
      const names = async () => (await c.blog.listCategories(c.editor)).map((x) => x.name);
      expect(await names()).toEqual(["Alfa", "Beta"]);
      await c.blog.moveCategory(c.editor, b.id, "up");
      expect(await names()).toEqual(["Beta", "Alfa"]);
      await article(c, { categoryId: a.id });
      await expect(c.blog.deleteCategory(c.editor, a.id)).rejects.toMatchObject({
        code: "CMS_BLOG_CATEGORY_IN_USE",
        message: expect.stringContaining("1 articol"),
      });
      await c.blog.deleteCategory(c.editor, b.id);
      expect(await names()).toEqual(["Alfa"]);
    });
  });
});

describe("drepturi, jurnal și invalidare", () => {
  it("cu `content.read` doar se citește; fără el nu se vede nimic din admin", async () => {
    await run(async (c) => {
      const { id } = await article(c);
      const category = await c.blog.createCategory(c.editor, { name: "Doar citire" });
      await c.blog.list(c.reader, {});
      await c.blog.get(c.reader, id);
      await c.blog.listCategories(c.reader);
      for (const write of [
        () => c.blog.create(c.reader, { title: "Nu" }),
        () => c.blog.save(c.reader, id, draft()),
        () => c.blog.publishNow(c.reader, id),
        () => c.blog.schedule(c.reader, id, { publishAt: local(5) }),
        () => c.blog.unpublish(c.reader, id),
        () => c.blog.delete(c.reader, id),
        () => c.blog.createCategory(c.reader, { name: "Nu" }),
        () => c.blog.updateCategory(c.reader, category.id, { name: "Nu" }),
        () => c.blog.moveCategory(c.reader, category.id, "up"),
        () => c.blog.deleteCategory(c.reader, category.id),
      ]) {
        expect(await codeOf(write())).toBe("AUTH_FORBIDDEN");
      }
      expect(await codeOf(c.blog.list(c.manager, {}))).toBe("AUTH_FORBIDDEN");
      expect(await codeOf(c.blog.get(c.manager, id))).toBe("AUTH_FORBIDDEN");
    });
  });

  it("fiecare scriere intră în jurnal fără texte și invalidează conținutul", async () => {
    await run(async (c) => {
      const { id } = await article(c, {
        title: "Titlu-santinelă",
        content: "<p>Conținut-santinelă</p>",
      });
      await c.blog.publishNow(c.editor, id);
      await c.blog.unpublish(c.editor, id);
      await c.blog.delete(c.editor, id);
      expect(c.audit.rows.map((row) => row.action)).toEqual([
        "cms.blog.post.create",
        "cms.blog.post.update",
        "cms.blog.post.publish",
        "cms.blog.post.unpublish",
        "cms.blog.post.delete",
      ]);
      expect(JSON.stringify(c.audit.rows)).not.toContain("santinelă");
      expect(c.invalidated.length).toBe(5);
      expect(c.invalidated.every((tags) => tags.includes(CMS_TAG))).toBe(true);
    });
  });

  it("o salvare fără nicio schimbare nu scrie nimic", async () => {
    await run(async (c) => {
      const input = draft();
      const { id } = await c.blog.create(c.editor, { title: input.title, slug: input.slug });
      await c.blog.save(c.editor, id, input);
      c.audit.rows.length = 0;
      await c.blog.save(c.editor, id, input);
      expect(c.audit.rows).toEqual([]);
    });
  });
});
