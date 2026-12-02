import { getDb } from "@ecom/db";
import { afterAll, describe, expect, it } from "vitest";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { MENU_KEYS, MENU_LINK_TYPES, PAGE_STATUSES } from "./constants";

/**
 * Constrângerile tabelelor de conținut (Faza 16a), pe Postgres real. Fiecare CHECK compus are cazul «una setată, una nulă»
 * (un CHECK cu rezultat NULL trece). Fiecare caz își creează singur datele, într-o tranzacție anulată.
 */
const db = getDb();

afterAll(async () => {
  await db.$disconnect();
});

let counter = 0;
const unique = (prefix: string): string => `${prefix}-${Date.now().toString(36)}-${(counter += 1)}`;

type PageData = Parameters<TestTx["page"]["create"]>[0]["data"];

const draft = (over: Partial<PageData> = {}): PageData => ({
  slug: unique("schema"),
  title: "Pagină",
  ...over,
});

const published = (over: Partial<PageData> = {}): PageData => {
  const slug = unique("schema");
  return {
    slug,
    title: "Pagină",
    status: "published",
    publishedContent: [],
    publishedTitle: "Pagină",
    publishedSlug: slug,
    publishedNoindex: false,
    publishedAt: new Date(),
    ...over,
  };
};

const createPage = (data: PageData) =>
  inRolledBackTransaction(db, async (tx) => {
    // pagina de start există deja pe o bază seed-uită: o ștergem în tranzacția anulată
    await tx.page.deleteMany({ where: { key: "home" } });
    return tx.page.create({ data });
  });

const rejects = (data: PageData, constraint: string) =>
  expect(createPage(data)).rejects.toThrow(new RegExp(constraint));

describe("tabela page", () => {
  it("acceptă o ciornă, o pagină publicată și pagina de start (fără adresă)", async () => {
    await expect(createPage(draft())).resolves.toBeTruthy();
    await expect(createPage(published())).resolves.toBeTruthy();
    await expect(createPage(draft({ key: "home", slug: null }))).resolves.toBeTruthy();
    await expect(
      createPage(published({ key: "home", slug: null, publishedSlug: null })),
    ).resolves.toBeTruthy();
  });

  it("singura cheie permisă e «home»", async () => {
    await rejects(draft({ key: "altceva", slug: null }), "page_key_check");
  });

  it("pagina de start nu are adresă, iar celelalte au (ambele cazuri «una setată, una nulă»)", async () => {
    await rejects(draft({ key: "home" }), "page_address_check");
    await rejects(draft({ slug: null }), "page_address_check");
  });

  it("forma adresei e verificată și în bază", async () => {
    for (const slug of ["Despre", "a b", "-a", "a-", "a".repeat(81), ""]) {
      await rejects(draft({ slug }), "page_slug_format_check");
    }
  });

  it("titlul nu e gol și nu depășește 200 de caractere; lungimile SEO sunt mărginite", async () => {
    await rejects(draft({ title: "   " }), "page_title_check");
    await rejects(draft({ title: "a".repeat(201) }), "page_title_check");
    await rejects(draft({ seoTitle: "" }), "page_seo_check");
    await rejects(draft({ seoDescription: "a".repeat(501) }), "page_seo_check");
    await expect(createPage(draft({ seoTitle: "t", seoDescription: null }))).resolves.toBeTruthy();
  });

  it("starea e doar draft sau published", async () => {
    await rejects(draft({ status: "archived" }), "page_status_check|page_publication_check");
  });

  it("o ciornă NU poate avea nimic publicat (fiecare coloană, pe rând)", async () => {
    await rejects(draft({ publishedContent: [] }), "page_publication_check");
    await rejects(draft({ publishedTitle: "x" }), "page_publication_check");
    await rejects(draft({ publishedSlug: unique("ps") }), "page_publication_check");
    await rejects(draft({ publishedNoindex: false }), "page_publication_check");
    await rejects(draft({ publishedSeoTitle: "x" }), "page_publication_check");
    await rejects(draft({ publishedSeoDescription: "x" }), "page_publication_check");
    await rejects(draft({ publishedAt: new Date() }), "page_publication_check");
  });

  it("o pagină publicată are tot ce trebuie afișat (fiecare coloană lipsă, pe rând)", async () => {
    const withoutContent = published();
    delete withoutContent.publishedContent;
    await rejects(withoutContent, "page_publication_check");
    await rejects(published({ publishedTitle: null }), "page_publication_check");
    await rejects(published({ publishedNoindex: null }), "page_publication_check");
    await rejects(published({ publishedAt: null }), "page_publication_check");
    // pagină obișnuită publicată fără adresă publică; pagină de start publicată cu adresă publică
    await rejects(published({ publishedSlug: null }), "page_publication_check");
    await rejects(published({ key: "home", slug: null }), "page_publication_check");
  });

  it("conținutul e o listă JSON", async () => {
    await rejects(draft({ draftContent: { a: 1 } }), "page_content_check");
    await rejects(published({ publishedContent: "x" }), "page_content_check");
  });

  it("adresele sunt unice, și între variantele publicate", async () => {
    await expect(
      inRolledBackTransaction(db, async (tx) => {
        const first = published();
        await tx.page.create({ data: first });
        await tx.page.create({ data: draft({ slug: first.slug as string }) });
      }),
    ).rejects.toThrow(/Unique constraint/);
    await expect(
      inRolledBackTransaction(db, async (tx) => {
        const first = published();
        await tx.page.create({ data: first });
        await tx.page.create({ data: published({ publishedSlug: first.publishedSlug as string }) });
      }),
    ).rejects.toThrow(/Unique constraint/);
  });
});

describe("tabelele page_media, menu și menu_item", () => {
  const withMenu = <T>(fn: (tx: TestTx, menuId: string) => Promise<T>) =>
    inRolledBackTransaction(db, async (tx) => {
      await tx.menu.deleteMany({ where: { key: "header-extra" } });
      const menu = await tx.menu.create({ data: { key: "header-extra" } });
      return fn(tx, menu.id);
    });

  const item = (menuId: string, over: Record<string, unknown>) => ({
    menuId,
    position: 0,
    label: "Element",
    linkType: "url",
    url: "/magazin",
    ...over,
  });

  const rejectsItem = (over: Record<string, unknown>, constraint: string) =>
    expect(withMenu((tx, id) => tx.menuItem.create({ data: item(id, over) }))).rejects.toThrow(
      new RegExp(constraint),
    );

  it("cheia meniului și adâncimea sunt mărginite", async () => {
    await expect(
      inRolledBackTransaction(db, (tx) => tx.menu.create({ data: { key: "sidebar" } })),
    ).rejects.toThrow(/menu_key_check/);
    for (const maxDepth of [0, 4]) {
      await expect(
        inRolledBackTransaction(db, async (tx) => {
          await tx.menu.deleteMany({ where: { key: "header-extra" } });
          await tx.menu.create({ data: { key: "header-extra", maxDepth } });
        }),
      ).rejects.toThrow(/menu_max_depth_check/);
    }
  });

  it("un element cu adresă proprie are DOAR url; unul cu țintă are DOAR targetId (toate combinațiile greșite)", async () => {
    await expect(
      withMenu((tx, id) => tx.menuItem.create({ data: item(id, {}) })),
    ).resolves.toBeTruthy();
    await expect(
      withMenu((tx, id) =>
        tx.menuItem.create({ data: item(id, { linkType: "page", url: null, targetId: "x" }) }),
      ),
    ).resolves.toBeTruthy();
    await rejectsItem({ url: null }, "menu_item_target_check");
    await rejectsItem({ targetId: "x" }, "menu_item_target_check");
    await rejectsItem({ url: null, targetId: "x" }, "menu_item_target_check");
    await rejectsItem({ linkType: "page", url: null }, "menu_item_target_check");
    await rejectsItem({ linkType: "page", targetId: "x" }, "menu_item_target_check");
    await rejectsItem({ linkType: "page" }, "menu_item_target_check");
  });

  it("adresa proprie e doar «https://» sau cale internă", async () => {
    for (const url of ["javascript:alert(1)", "http://x.ro", "//x.ro", "data:x", "magazin", ""]) {
      await rejectsItem({ url }, "menu_item_url_check");
    }
  });

  it("tipul de legătură, eticheta, poziția și părintele", async () => {
    await rejectsItem(
      { linkType: "script", url: null, targetId: "x" },
      "menu_item_link_type_check",
    );
    await rejectsItem({ label: "  " }, "menu_item_label_check");
    await rejectsItem({ label: "a".repeat(81) }, "menu_item_label_check");
    await rejectsItem({ position: -1 }, "menu_item_position_check");
    await expect(
      withMenu(async (tx, id) => {
        const row = await tx.menuItem.create({ data: item(id, {}) });
        await tx.menuItem.update({ where: { id: row.id }, data: { parentId: row.id } });
      }),
    ).rejects.toThrow(/menu_item_parent_check/);
  });

  it("un fișier legat de o pagină nu se poate șterge din bază; ștergerea paginii eliberează legătura", async () => {
    const media = {
      mime: "image/png",
      sizeBytes: 1,
      checksum: "x",
      originalName: "x.png",
    };
    await expect(
      inRolledBackTransaction(db, async (tx) => {
        const file = await tx.media.create({ data: { ...media, storageKey: unique("key") } });
        const page = await tx.page.create({ data: draft() });
        await tx.pageMedia.create({ data: { pageId: page.id, mediaId: file.id } });
        await tx.media.delete({ where: { id: file.id } });
      }),
    ).rejects.toThrow(/page_media_mediaId_fkey|Foreign key/);
    await expect(
      inRolledBackTransaction(db, async (tx) => {
        const file = await tx.media.create({ data: { ...media, storageKey: unique("key") } });
        const page = await tx.page.create({ data: draft() });
        await tx.pageMedia.create({ data: { pageId: page.id, mediaId: file.id } });
        await tx.page.delete({ where: { id: page.id } });
        await tx.media.delete({ where: { id: file.id } });
        return true;
      }),
    ).resolves.toBe(true);
  });

  it("listele din cod sunt exact cele din CHECK-uri", async () => {
    const rows = await db.$queryRaw<{ name: string; definition: string }[]>`
      SELECT conname AS name, pg_get_constraintdef(oid) AS definition FROM pg_constraint
      WHERE conname IN ('page_status_check', 'menu_key_check', 'menu_item_link_type_check')`;
    const values = (name: string): string[] =>
      [...(rows.find((r) => r.name === name)?.definition ?? "").matchAll(/'([^']+)'::text/g)]
        .map((m) => m[1] as string)
        .sort();
    expect(values("page_status_check")).toEqual([...PAGE_STATUSES].sort());
    expect(values("menu_key_check")).toEqual([...MENU_KEYS].sort());
    expect(values("menu_item_link_type_check")).toEqual([...MENU_LINK_TYPES].sort());
  });
});
