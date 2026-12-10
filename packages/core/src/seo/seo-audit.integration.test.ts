import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { ForbiddenError, UnauthenticatedError } from "@ecom/shared";
import { roleSubject } from "../test-utils/cms-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import {
  AUDIT_ISSUE_TYPES,
  AUDIT_PAGE_SIZE,
  SeoAuditService,
  extractInternalPaths,
  type AuditIssue,
  type AuditIssueType,
} from "./seo-audit";

/**
 * Faza 17d, auditul SEO intern, pe Postgres real (tranzacție anulată, fără seed): fiecare tip de problemă pe date construite aici,
 * permisiuni verificate în serviciu, nicio scriere, limite de rânduri și de timp. Calculul e din baza de date, fără cereri externe.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const owner = roleSubject("owner");
const reader = roleSubject("manager", ["admin.access", "marketing.read"]);
const denied = ["support", "warehouse", "editor", "accountant"].map(
  (role) => [role, roleSubject(role)] as const,
);
const NOW = new Date("2031-03-10T12:00:00Z");
const uid = (): string => randomUUID().replaceAll("-", "").slice(0, 10);

const service = (tx: TestTx, over: { clock?: () => number; maxRows?: number } = {}) =>
  new SeoAuditService({
    db: tx,
    now: () => NOW,
    ...(over.clock && { clock: over.clock }),
    ...(over.maxRows !== undefined && { maxRowsPerCheck: over.maxRows }),
  });

async function product(
  tx: TestTx,
  over: {
    title?: string;
    seoTitle?: string | null;
    seoDescription?: string | null;
    description?: string | null;
    status?: string;
    slug?: string;
    deletedAt?: Date | null;
    mediaAlt?: string | null;
  } = {},
) {
  const slug = over.slug ?? `sa-${uid()}`;
  const created = await tx.product.create({
    data: {
      slug,
      title: over.title ?? `Produs ${slug}`,
      status: over.status ?? "active",
      deletedAt: over.deletedAt ?? null,
      seoTitle: over.seoTitle === undefined ? `Titlu SEO ${slug}` : over.seoTitle,
      seoDescription:
        over.seoDescription === undefined ? `Descriere SEO ${slug}` : over.seoDescription,
      description:
        over.description === undefined
          ? `<p>${"O descriere suficient de lungă pentru un produs. ".repeat(4)}</p>`
          : over.description,
      manageStock: false,
      variants: {
        create: { sku: `SKU-${uid()}`, price: 10_000, isDefault: true, manageStock: false },
      },
    },
  });
  if (over.mediaAlt !== undefined && over.mediaAlt !== null) {
    const tag = uid();
    const media = await tx.media.create({
      data: {
        mime: "image/png",
        sizeBytes: 5,
        checksum: tag.padEnd(64, "0"),
        originalName: `${tag}.png`,
        storageKey: `public/media/${tag}/original.png`,
        status: "ready",
        alt: over.mediaAlt,
      },
    });
    await tx.productMedia.create({ data: { productId: created.id, mediaId: media.id } });
  }
  return created;
}

/** Tipurile problemelor întoarse pentru o entitate anume. */
async function issuesOf(tx: TestTx, entityId: string, type?: AuditIssueType) {
  const result = await service(tx).run(owner, { ...(type && { type }), pageSize: 1000 });
  return result.items.filter((item) => item.entityId === entityId).map((item) => item.type);
}

describe("produse: titlu și descriere SEO, descriere, adresă", () => {
  it("fără titlu SEO sau fără descriere SEO (gol, doar spații sau lipsă)", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const a = await product(tx, { seoTitle: null });
      const b = await product(tx, { seoTitle: "   " });
      const c = await product(tx, { seoDescription: null });
      const ok = await product(tx);
      expect(await issuesOf(tx, a.id)).toContain("no_seo_title");
      expect(await issuesOf(tx, b.id)).toContain("no_seo_title");
      expect(await issuesOf(tx, c.id)).toContain("no_seo_description");
      expect(await issuesOf(tx, ok.id)).toEqual([]);
    });
  });

  it("titluri și descrieri SEO duplicate între produse (fără diferență de majuscule sau spații)", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const tag = uid();
      const a = await product(tx, { seoTitle: `Pompă ${tag}`, seoDescription: `Descriere ${tag}` });
      const b = await product(tx, {
        seoTitle: `  pompă ${tag.toUpperCase()}  `,
        seoDescription: `descriere ${tag}`,
      });
      const alone = await product(tx, { seoTitle: `Unic ${tag}`, seoDescription: `Altă ${tag}` });
      for (const id of [a.id, b.id]) {
        const types = await issuesOf(tx, id);
        expect(types).toContain("duplicate_seo_title");
        expect(types).toContain("duplicate_seo_description");
      }
      expect(await issuesOf(tx, alone.id)).toEqual([]);
    });
  });

  it("fără descriere sau cu descriere foarte scurtă (textul simplu, nu etichetele)", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const none = await product(tx, { description: null });
      const empty = await product(tx, { description: "<p> </p>" });
      const short = await product(tx, { description: "<p><b>Scurt</b></p>" });
      expect(await issuesOf(tx, none.id)).toContain("no_description");
      expect(await issuesOf(tx, empty.id)).toContain("no_description");
      const shortTypes = await issuesOf(tx, short.id);
      expect(shortTypes).toContain("short_description");
      expect(shortTypes).not.toContain("no_description");
    });
  });

  it("adrese lungi", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const long = await product(tx, { slug: `l-${"a".repeat(70)}` });
      const normal = await product(tx, { slug: `n-${uid()}` });
      expect(await issuesOf(tx, long.id)).toContain("long_url");
      expect(await issuesOf(tx, normal.id)).not.toContain("long_url");
    });
  });

  it("doar produsele active și nesterse: ciorna, arhivatul și cel din coșul de gunoi nu se raportează", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const draft = await product(tx, { status: "draft", seoTitle: null });
      const archived = await product(tx, { status: "archived", seoTitle: null });
      const trashed = await product(tx, { deletedAt: NOW, seoTitle: null });
      for (const p of [draft, archived, trashed]) expect(await issuesOf(tx, p.id)).toEqual([]);
    });
  });
});

describe("imagini fără text alternativ", () => {
  it("imaginea produsului și a categoriei din biblioteca media; cu text alternativ, nu", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const noAlt = await product(tx, { mediaAlt: "" });
      const withAlt = await product(tx, { mediaAlt: "Pompă albastră" });
      const media = await tx.media.create({
        data: {
          mime: "image/png",
          sizeBytes: 5,
          checksum: uid().padEnd(64, "0"),
          originalName: "c.png",
          storageKey: `public/media/${uid()}/original.png`,
          status: "ready",
          alt: "",
        },
      });
      const category = await tx.category.create({
        data: {
          slug: `c-${uid()}`,
          name: "Cat",
          path: `c-${uid()}`,
          depth: 0,
          imageMediaId: media.id,
          description: "Text propriu al categoriei.",
        },
      });
      expect(await issuesOf(tx, noAlt.id)).toContain("image_no_alt");
      expect(await issuesOf(tx, withAlt.id)).not.toContain("image_no_alt");
      expect(await issuesOf(tx, category.id)).toContain("image_no_alt");
    });
  });
});

describe("categorii și pagini", () => {
  it("categorie fără text propriu; cu text, nu", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const bare = await tx.category.create({
        data: { slug: `c-${uid()}`, name: "Goală", path: `c-${uid()}`, depth: 0 },
      });
      const blank = await tx.category.create({
        data: {
          slug: `c-${uid()}`,
          name: "Spații",
          path: `c-${uid()}`,
          depth: 0,
          description: "   ",
        },
      });
      const ok = await tx.category.create({
        data: {
          slug: `c-${uid()}`,
          name: "Cu text",
          path: `c-${uid()}`,
          depth: 0,
          description: "Un text propriu.",
        },
      });
      expect(await issuesOf(tx, bare.id)).toContain("category_no_text");
      expect(await issuesOf(tx, blank.id)).toContain("category_no_text");
      expect(await issuesOf(tx, ok.id)).not.toContain("category_no_text");
    });
  });

  it("pagini și articole marcate noindex (doar cele publicate)", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const page = await tx.page.create({
        data: {
          title: "Pagină",
          slug: `p-${uid()}`,
          status: "published",
          publishedSlug: `p-${uid()}`,
          publishedTitle: "Pagină",
          publishedContent: [],
          publishedNoindex: true,
          publishedAt: NOW,
        },
      });
      const draftPage = await tx.page.create({
        data: { title: "Ciornă", slug: `d-${uid()}`, status: "draft", noindex: true },
      });
      const post = await tx.blogPost.create({
        data: {
          slug: `n-${uid()}`,
          title: "Art",
          authorName: "Ion",
          status: "published",
          publishedAt: new Date(NOW.getTime() - 1000),
          noindex: true,
        },
      });
      expect(await issuesOf(tx, page.id)).toContain("noindex_page");
      expect(await issuesOf(tx, draftPage.id)).toEqual([]);
      expect(await issuesOf(tx, post.id)).toContain("noindex_page");
    });
  });
});

describe("linkuri interne rupte", () => {
  it("în meniuri: ținta ștearsă, ținta ascunsă și adresa internă către ceva inexistent; ținta bună nu", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const good = await product(tx);
      const draft = await product(tx, { status: "draft" });
      const menu = await tx.menu.upsert({
        where: { key: "footer-info" },
        create: { key: "footer-info" },
        update: {},
      });
      const make = (label: string, linkType: string, extra: { targetId?: string; url?: string }) =>
        tx.menuItem.create({ data: { menuId: menu.id, position: 0, label, linkType, ...extra } });
      const missing = await make("Șters", "product", { targetId: "nu-exista" });
      const hidden = await make("Ciornă", "product", { targetId: draft.id });
      const ok = await make("Bun", "product", { targetId: good.id });
      const badUrl = await make("Adresă", "url", { url: `/produs/inexistent-${uid()}` });
      const goodUrl = await make("Adresă bună", "url", { url: `/produs/${good.slug}` });
      const external = await make("Extern", "url", { url: "https://exemplu.test/oriunde" });
      expect(await issuesOf(tx, missing.id)).toContain("broken_link");
      expect(await issuesOf(tx, hidden.id)).toContain("broken_link");
      expect(await issuesOf(tx, badUrl.id)).toContain("broken_link");
      for (const fine of [ok, goodUrl, external])
        expect(await issuesOf(tx, fine.id), fine.label).toEqual([]);
    });
  });

  it("în bannere, articole, întrebări frecvente și blocuri de pagină", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const good = await product(tx);
      const draft = await product(tx, { status: "draft" });
      const banner = await tx.banner.create({
        data: {
          name: "B",
          title: "T",
          placement: "home-top",
          href: `/categorie/nu-exista-${uid()}`,
        },
      });
      const post = await tx.blogPost.create({
        data: {
          slug: `lp-${uid()}`,
          title: "Art",
          authorName: "Ion",
          status: "published",
          publishedAt: new Date(NOW.getTime() - 1000),
          content: `<p><a href="/produs/${draft.slug}">ciornă</a> <a href="/produs/${good.slug}">bun</a></p>`,
        },
      });
      const faq = await tx.faq.create({
        data: {
          question: "Q?",
          answer: `<p><a href="/blog/nu-exista-${uid()}">x</a></p>`,
          status: "published",
        },
      });
      const page = await tx.page.create({
        data: {
          title: "Pagină",
          slug: `pg-${uid()}`,
          status: "published",
          publishedSlug: `pg-${uid()}`,
          publishedTitle: "Pagină",
          publishedNoindex: false,
          publishedAt: NOW,
          publishedContent: [
            {
              id: "b1",
              type: "hero",
              data: { ctaHref: `/produs/nu-exista-${uid()}`, title: "Salut" },
            },
          ],
        },
      });
      const okPage = await tx.page.create({
        data: {
          title: "Pagină bună",
          slug: `pgb-${uid()}`,
          status: "published",
          publishedSlug: `pgb-${uid()}`,
          publishedTitle: "Pagină bună",
          publishedNoindex: false,
          publishedAt: NOW,
          publishedContent: [
            {
              id: "b1",
              type: "hero",
              data: {
                ctaHref: `/produs/${good.slug}`,
                other: "https://exemplu.test/x",
                note: "/ nu e adresă",
              },
            },
          ],
        },
      });
      for (const entity of [banner, post, faq, page])
        expect(await issuesOf(tx, entity.id)).toContain("broken_link");
      expect(await issuesOf(tx, okPage.id)).toEqual([]);
      // articolul are două adrese interne, una ruptă: o singură problemă pe adresă ruptă
      const postIssues = (
        await service(tx).run(owner, { type: "broken_link", pageSize: 1000 })
      ).items.filter((i) => i.entityId === post.id);
      expect(postIssues).toHaveLength(1);
      expect(postIssues[0]?.detail).toContain(draft.slug);
    });
  });

  it("un slug vechi (redirecționare permanentă) nu e legătură ruptă", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const current = await product(tx);
      const oldSlug = `vechi-${uid()}`;
      await tx.slugRedirect.create({
        data: { kind: "product", oldKey: oldSlug, targetId: current.id },
      });
      const banner = await tx.banner.create({
        data: { name: "B", title: "T", placement: "home-top", href: `/produs/${oldSlug}` },
      });
      expect(await issuesOf(tx, banner.id)).toEqual([]);
    });
  });
});

describe("extractInternalPaths: adresele interne dintr-un text sau dintr-un JSON", () => {
  it("din HTML: doar href-urile care încep cu «/»; fără adrese externe, mailto, tel sau ancore", () => {
    const html = `<a href="/produs/a">1</a><a href='/blog/b?x=1#sus'>2</a><a href="https://x.test/c">3</a><a href="//cdn.test/d">4</a><a href="mailto:a@b.test">5</a><a href="#ancora">6</a>`;
    expect(extractInternalPaths(html)).toEqual(["/produs/a", "/blog/b"]);
  });

  it("din JSON: orice șir care e o cale internă, la orice adâncime; fără duplicate", () => {
    const json = {
      a: "/produs/x",
      b: [{ c: "/blog/y", d: "https://x.test" }],
      e: "/ nu e adresă",
      f: "/produs/x",
      g: 5,
    };
    expect(extractInternalPaths(json)).toEqual(["/produs/x", "/blog/y"]);
  });
});

describe("permisiuni, listă, limite", () => {
  it("doar marketing.read; nimeni altcineva; fără utilizator, neautentificat", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const s = service(tx);
      await expect(s.run(reader, {})).resolves.toBeDefined();
      await expect(s.run(owner, {})).resolves.toBeDefined();
      for (const [, subject] of denied)
        await expect(s.run(subject, {})).rejects.toBeInstanceOf(ForbiddenError);
      await expect(s.run(null, {})).rejects.toBeInstanceOf(UnauthenticatedError);
    });
  });

  it("contoare pe tip, filtru pe tip, pagini; un tip necunoscut nu filtrează", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const base = await service(tx).run(owner, {});
      for (let i = 0; i < 3; i += 1) await product(tx, { seoTitle: null });
      const result = await service(tx).run(owner, {});
      expect(result.counts.no_seo_title).toBe(base.counts.no_seo_title + 3);
      expect(Object.keys(result.counts).sort()).toEqual([...AUDIT_ISSUE_TYPES].sort());
      const filtered = await service(tx).run(owner, { type: "no_seo_title" });
      expect(filtered.items.every((item) => item.type === "no_seo_title")).toBe(true);
      expect(filtered.total).toBe(result.counts.no_seo_title);
      const unknown = await service(tx).run(owner, { type: "inventat" });
      expect(unknown.type).toBeNull();
      const overPage = await service(tx).run(owner, { page: 9999 });
      expect(overPage.page).toBe(overPage.pageCount);
      expect(AUDIT_PAGE_SIZE).toBeGreaterThan(0);
    });
  });

  it("nu scrie nimic: aceleași numere de rânduri înainte și după", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await product(tx, { seoTitle: null });
      const count = async () => [
        await tx.product.count(),
        await tx.page.count(),
        await tx.banner.count(),
        await tx.auditLog.count(),
        await tx.setting.count(),
      ];
      const before = await count();
      await service(tx).run(owner, {});
      expect(await count()).toEqual(before);
    });
  });

  it("limita de rânduri pe verificare: peste ea rezultatul spune că e trunchiat", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      for (let i = 0; i < 5; i += 1) await product(tx, { seoTitle: null });
      const small = await service(tx, { maxRows: 2 }).run(owner, { type: "no_seo_title" });
      expect(small.truncated).toBe(true);
      expect(small.total).toBeLessThanOrEqual(2);
    });
  });

  it("limita de timp: verificările rămase se sar, iar rezultatul spune care", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await product(tx, { seoTitle: null });
      let t = 0;
      // ceasul sare cu 60 de secunde la fiecare citire: după prima verificare, bugetul e depășit
      const result = await service(tx, { clock: () => (t += 60_000) }).run(owner, {});
      expect(result.truncated).toBe(true);
      expect(result.skipped.length).toBeGreaterThan(0);
    });
  });

  it("rândurile nu conțin date interne: nici prețuri, nici costuri, nici emailuri", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await product(tx, { seoTitle: null });
      const result = await service(tx).run(owner, { pageSize: 1000 });
      const text = JSON.stringify(result.items);
      expect(text).not.toMatch(/costPrice|price|email|@exemplu/i);
      const sample: AuditIssue | undefined = result.items[0];
      expect(sample && Object.keys(sample).sort()).toEqual([
        "detail",
        "entityId",
        "entityKind",
        "entityLabel",
        "type",
      ]);
    });
  });
});
