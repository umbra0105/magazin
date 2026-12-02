import { getDb } from "@ecom/db";
import { afterAll, describe, expect, it } from "vitest";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";

/**
 * Constrângerile tabelelor blogului (Faza 16c) și extinderea APROBATĂ (utilizator, 2026-12-02) a constrângerii
 * `menu_item_link_type_check` cu legăturile spre articole și categorii de blog. Datele sunt relative la ora curentă;
 * fiecare caz are tranzacția lui anulată.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const uid = () => `b${Math.random().toString(36).slice(2, 12)}`;
const inDays = (days: number): Date => new Date(Date.now() + days * 86_400_000);

interface Post {
  slug: string | null;
  title: string | null;
  excerpt: string | null;
  content: string | null;
  coverMediaId: string | null;
  coverAlt: string | null;
  authorName: string | null;
  status: string | null;
  publishAt: Date | null;
  publishedAt: Date | null;
}

const draft = (over: Partial<Post> = {}): Post => ({
  slug: `articol-${uid()}`,
  title: "Cum pregătești piscina",
  excerpt: null,
  content: null,
  coverMediaId: null,
  coverAlt: null,
  authorName: "Redacția",
  status: "draft",
  publishAt: null,
  publishedAt: null,
  ...over,
});

const insert = (tx: TestTx, post: Post, id = uid()) =>
  tx.$executeRaw`INSERT INTO blog_post (id, slug, title, excerpt, content, "coverMediaId", "coverAlt", "authorName",
      status, "publishAt", "publishedAt", "updatedAt")
    VALUES (${id}, ${post.slug}, ${post.title}, ${post.excerpt}, ${post.content}, ${post.coverMediaId},
      ${post.coverAlt}, ${post.authorName}, ${post.status}, ${post.publishAt}, ${post.publishedAt}, now())`;

const attempt = (post: Post) => inRolledBackTransaction(db, (tx) => insert(tx, post));
const accepts = (post: Post) => expect(attempt(post)).resolves.toBe(1);
const refuses = (post: Post, constraint: string | RegExp) =>
  expect(attempt(post), JSON.stringify(post)).rejects.toThrow(constraint);

describe("tabela blog_post", () => {
  it("acceptă o ciornă, un articol programat și unul publicat", async () => {
    await accepts(draft());
    await accepts(draft({ status: "scheduled", publishAt: inDays(3) }));
    await accepts(draft({ status: "published", publishedAt: inDays(-1) }));
  });

  it.each(["slug", "title", "authorName", "status"] as const)(
    "refuză «%s» NULL cu restul setate",
    async (column) => {
      await refuses(draft({ [column]: null }), /null|blog_post/i);
    },
  );

  it("starea și datele ei merg împreună, în toate combinațiile «una setată, una nulă»", async () => {
    const when = inDays(1);
    await refuses(draft({ status: "arhivat" }), /blog_post_(status|schedule)_check/);
    await refuses(draft({ publishAt: when }), "blog_post_schedule_check");
    await refuses(draft({ publishedAt: when }), "blog_post_schedule_check");
    await refuses(draft({ status: "scheduled" }), "blog_post_schedule_check");
    await refuses(
      draft({ status: "scheduled", publishAt: when, publishedAt: when }),
      "blog_post_schedule_check",
    );
    await refuses(draft({ status: "published" }), "blog_post_schedule_check");
    await refuses(
      draft({ status: "published", publishedAt: when, publishAt: when }),
      "blog_post_schedule_check",
    );
  });

  it("adresa, lungimile și conținutul gol", async () => {
    for (const slug of ["", "Cu Spații", "-a", "a-", "a--b", "ă", "a".repeat(81)]) {
      await refuses(draft({ slug }), "blog_post_slug_check");
    }
    await refuses(draft({ title: "  " }), "blog_post_lengths_check");
    await refuses(draft({ title: "a".repeat(201) }), "blog_post_lengths_check");
    await refuses(draft({ excerpt: "" }), "blog_post_lengths_check");
    await refuses(draft({ excerpt: "a".repeat(501) }), "blog_post_lengths_check");
    await refuses(draft({ authorName: " " }), "blog_post_lengths_check");
    await refuses(draft({ content: "" }), "blog_post_content_check");
    await accepts(draft({ content: "<p>a</p>", excerpt: "Rezumat" }));
  });

  it("coperta și textul alternativ vin împreună", async () => {
    await accepts(draft({ coverMediaId: "m1", coverAlt: "O piscină" }));
    await refuses(draft({ coverMediaId: "m1" }), "blog_post_cover_check");
    await refuses(draft({ coverAlt: "Fără copertă" }), "blog_post_cover_check");
    await refuses(draft({ coverMediaId: "m1", coverAlt: "  " }), "blog_post_cover_check");
  });

  it("adresa e unică, iar o categorie cu articole nu se șterge din bază", async () => {
    await expect(
      inRolledBackTransaction(db, async (tx) => {
        const slug = `unic-${uid()}`;
        await insert(tx, draft({ slug }));
        await insert(tx, draft({ slug }));
      }),
    ).rejects.toThrow(/blog_post_slug_key|Unique|duplicate/i);
    await expect(
      inRolledBackTransaction(db, async (tx) => {
        const category = await tx.blogCategory.create({
          data: { slug: `cat-${uid()}`, name: "Sfaturi" },
        });
        const id = uid();
        await insert(tx, draft(), id);
        await tx.blogPost.update({ where: { id }, data: { categoryId: category.id } });
        await tx.blogCategory.delete({ where: { id: category.id } });
      }),
    ).rejects.toThrow(/blog_post_categoryId_fkey|Foreign key|violates/i);
  });

  it("un fișier folosit într-un articol nu se poate șterge din bază", async () => {
    await expect(
      inRolledBackTransaction(db, async (tx) => {
        const file = await tx.media.create({
          data: {
            mime: "image/jpeg",
            sizeBytes: 5,
            checksum: uid(),
            originalName: "p.jpg",
            storageKey: `public/media/${uid()}/original.jpg`,
          },
        });
        const id = uid();
        await insert(tx, draft(), id);
        await tx.blogPostMedia.create({ data: { postId: id, mediaId: file.id } });
        await tx.media.delete({ where: { id: file.id } });
      }),
    ).rejects.toThrow(/blog_post_media_mediaId_fkey|Foreign key|violates/i);
  });
});

describe("tabela blog_category", () => {
  const create = (data: { slug: string; name: string }) =>
    inRolledBackTransaction(db, async (tx) => {
      await tx.blogCategory.create({ data });
      return "ok";
    });

  it("adresa are forma de adresă, numele nu e gol", async () => {
    await expect(create({ slug: `bun-${uid()}`, name: "Sfaturi" })).resolves.toBe("ok");
    await expect(create({ slug: "Rău", name: "x" })).rejects.toThrow(/blog_category_slug_check/);
    await expect(create({ slug: `gol-${uid()}`, name: "  " })).rejects.toThrow(
      /blog_category_lengths_check/,
    );
  });
});

describe("legăturile de meniu (extinderea aprobată a constrângerii)", () => {
  const link = (linkType: string) =>
    inRolledBackTransaction(db, async (tx) => {
      await tx.menu.deleteMany({});
      const menu = await tx.menu.create({ data: { key: "footer-info" } });
      await tx.menuItem.create({
        data: {
          menuId: menu.id,
          position: 0,
          label: "Legătură",
          linkType,
          ...(linkType === "url" ? { url: "/magazin" } : { targetId: "t1" }),
        },
      });
      return "ok";
    });

  it.each(["page", "category", "collection", "brand", "product", "url"])(
    "tipul vechi «%s» trece",
    async (type) => {
      await expect(link(type)).resolves.toBe("ok");
    },
  );

  it.each(["blogPost", "blogCategory"])("tipul nou «%s» trece", async (type) => {
    await expect(link(type)).resolves.toBe("ok");
  });

  it.each(["blog", "blogpost", "faq", ""])("tipul inventat «%s» e respins", async (type) => {
    await expect(link(type)).rejects.toThrow(/menu_item_link_type_check/);
  });
});
