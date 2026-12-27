import { getDb } from "@ecom/db";
import { LocalStorageDriver, deriveSigningKey } from "@ecom/integrations";
import { DomainError, ValidationError } from "@ecom/shared";
import { afterAll, describe, expect, it } from "vitest";
import { AuditService } from "../audit/audit-service";
import { createMediaUsageRegistry } from "../catalog/media-usage";
import { CMS_TAG } from "../cms/constants";
import { cmsIssuesOf } from "../cms/errors";
import { publicItems, readMenus } from "../cms/menu-read";
import { MenuService } from "../cms/menu-service";
import { MediaInUseError, MediaLibraryService } from "../media/library";
import { createPrismaLibraryStore } from "../media/library-store";
import { createPrismaProcessingStore } from "../media/processing-store";
import { cmsMedia, roleSubject, uid } from "../test-utils/cms-fixtures";
import { MemoryAudit } from "../test-utils/memory-audit";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import {
  findPublicWorkRedirect,
  getPreviewWork,
  getPublicWork,
  getPublicWorkTitle,
  listPublicWorks,
  listPublicWorkTypes,
  portfolioSitemapEntries,
} from "./public";
import { PortfolioService } from "./service";

/**
 * Portofoliul (mini-faza `lucrari`), pe Postgres real, în tranzacție anulată: drepturi în serviciu, texte curățate la
 * scriere și la publicare, ciorna invizibilă public, redirecționări, fotografii care nu se pot șterge, jurnal fără texte.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const storage = new LocalStorageDriver({
  rootDir: "unused-in-test",
  appUrl: "https://magazin.test",
  signingKey: deriveSigningKey(Buffer.alloc(32, 9).toString("base64")),
});

async function world(tx: TestTx) {
  await tx.portfolioWork.deleteMany({});
  await tx.portfolioType.deleteMany({});
  const audit = new MemoryAudit();
  const invalidated: string[][] = [];
  const editor = roleSubject("editor");
  await tx.user.create({ data: { id: editor.userId, name: "Ana", email: editor.email } });
  return {
    tx,
    audit,
    invalidated,
    editor,
    reader: roleSubject("editor", ["admin.access", "content.read"]),
    outsider: roleSubject("editor", ["admin.access"]),
    works: new PortfolioService({
      db: tx,
      audit: new AuditService(audit),
      invalidate: (tags) => {
        invalidated.push([...tags]);
      },
    }),
  };
}

type World = Awaited<ReturnType<typeof world>>;

const run = <T>(fn: (context: World) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => fn(await world(tx)));

/** O imagine procesată: are o variantă, deci apare în vitrină. */
async function photo(tx: TestTx) {
  const media = await cmsMedia(tx);
  await tx.media.update({
    where: { id: media.id },
    data: {
      width: 1600,
      height: 900,
      variants: [
        {
          name: "large",
          format: "webp",
          key: `public/media/${media.id}/large.webp`,
          width: 1600,
          height: 900,
          sizeBytes: 5,
        },
      ],
    },
  });
  return media.id;
}

const content = (over: Record<string, unknown> = {}) => ({
  title: "Piscină în curte",
  slug: `lucrare-${uid()}`,
  typeId: null,
  locality: "Loc de probă",
  coverMediaId: null,
  coverAlt: "",
  gallery: [],
  clientRequest: "",
  steps: [],
  equipment: [],
  duration: "",
  suitedFor: "",
  costFactors: "",
  maintenance: "",
  faq: [],
  beforeMediaId: null,
  beforeAlt: "",
  afterMediaId: null,
  afterAlt: "",
  servicePageId: null,
  ctaText: "",
  seoTitle: "",
  seoDescription: "",
  noindex: false,
  ...over,
});

async function work(c: World, over: Record<string, unknown> = {}) {
  const input = content(over);
  const { id } = await c.works.create(c.editor, { title: input.title, slug: input.slug });
  await c.works.save(c.editor, id, input);
  return { id, slug: input.slug, input };
}

async function publishedWork(c: World, over: Record<string, unknown> = {}) {
  const made = await work(c, { coverMediaId: await photo(c.tx), ...over });
  await c.works.publish(c.editor, made.id);
  return made;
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

/** Tot ce vede un vizitator despre o lucrare. */
async function visible(c: World, slug: string) {
  const [page, listed, sitemap, title] = await Promise.all([
    getPublicWork(c.tx, storage, slug),
    listPublicWorks(c.tx, storage),
    portfolioSitemapEntries(c.tx),
    getPublicWorkTitle(c.tx, slug),
  ]);
  return [
    page !== null,
    listed.some((entry) => entry.slug === slug),
    sitemap.some((entry) => entry.slug === slug),
    title !== null,
  ];
}
const NOWHERE = [false, false, false, false];
const EVERYWHERE = [true, true, true, true];

describe("ciorna nu se vede public în niciun fel", () => {
  it("nici pagină, nici listă, nici sitemap, nici formular, nici filtrul de tipuri", async () => {
    await run(async (c) => {
      const type = await c.works.createType(c.editor, { name: "Saune" });
      const made = await work(c, { coverMediaId: await photo(c.tx), typeId: type.id });
      expect(await visible(c, made.slug)).toEqual(NOWHERE);
      expect(await listPublicWorkTypes(c.tx)).toEqual([]);

      await c.works.publish(c.editor, made.id);
      expect(await visible(c, made.slug)).toEqual(EVERYWHERE);
      expect(await listPublicWorkTypes(c.tx)).toEqual([{ slug: "saune", name: "Saune" }]);

      await c.works.unpublish(c.editor, made.id);
      expect(await visible(c, made.slug)).toEqual(NOWHERE);
      expect(await listPublicWorkTypes(c.tx)).toEqual([]);
    });
  });

  it("nici prin redirecționare: o adresă veche nu duce la o ciornă", async () => {
    await run(async (c) => {
      const made = await publishedWork(c);
      const renamed = `noua-${uid()}`;
      await c.works.save(c.editor, made.id, {
        ...made.input,
        slug: renamed,
        coverMediaId: (await c.works.get(c.editor, made.id)).coverMediaId,
      });
      expect(await findPublicWorkRedirect(c.tx, made.slug)).toBe(renamed);
      await c.works.unpublish(c.editor, made.id);
      expect(await findPublicWorkRedirect(c.tx, made.slug)).toBeNull();
    });
  });

  it("publicarea cere fotografia principală, iar o lucrare publicată nu o poate pierde", async () => {
    await run(async (c) => {
      const bare = await work(c);
      expect(await issues(c.works.publish(c.editor, bare.id))).toEqual(["coverMediaId"]);
      expect(await visible(c, bare.slug)).toEqual(NOWHERE);

      const made = await publishedWork(c);
      expect(
        await issues(c.works.save(c.editor, made.id, { ...made.input, coverMediaId: null })),
      ).toEqual(["coverMediaId"]);
    });
  });

  it("«nu apare în Google» scoate lucrarea din sitemap, nu din pagină", async () => {
    await run(async (c) => {
      const made = await publishedWork(c, { noindex: true });
      expect(await visible(c, made.slug)).toEqual([true, true, false, true]);
    });
  });
});

describe("drepturile se verifică în serviciu", () => {
  it("previzualizarea unei ciorne cere content.read", async () => {
    await run(async (c) => {
      const made = await work(c);
      expect(await getPreviewWork(c.tx, storage, c.reader, made.id)).toMatchObject({
        title: "Piscină în curte",
        status: "draft",
      });
      expect(await codeOf(getPreviewWork(c.tx, storage, c.outsider, made.id))).toBe(
        "AUTH_FORBIDDEN",
      );
      expect(await codeOf(getPreviewWork(c.tx, storage, null, made.id))).toBe(
        "AUTH_UNAUTHENTICATED",
      );
    });
  });

  it("fără content.write nu se scrie nimic; fără content.read nu se citește nimic", async () => {
    await run(async (c) => {
      const type = await c.works.createType(c.editor, { name: "Echipamente" });
      const made = await work(c);
      const before = await c.works.get(c.editor, made.id);
      const records = c.audit.rows.length;
      const writes = [
        () => c.works.create(c.reader, { title: "X" }),
        () => c.works.save(c.reader, made.id, { ...made.input, title: "Schimbat" }),
        () => c.works.publish(c.reader, made.id),
        () => c.works.unpublish(c.reader, made.id),
        () => c.works.delete(c.reader, made.id),
        () => c.works.move(c.reader, made.id, "up"),
        () => c.works.createType(c.reader, { name: "Alt tip" }),
        () => c.works.renameType(c.reader, type.id, { name: "Alt nume" }),
        () => c.works.moveType(c.reader, type.id, "up"),
        () => c.works.deleteType(c.reader, type.id),
      ];
      for (const write of writes) {
        expect(await codeOf(write())).toBe("AUTH_FORBIDDEN");
      }
      expect(await c.works.get(c.editor, made.id)).toEqual(before);
      expect((await c.works.listTypes(c.editor)).map((t) => t.name)).toEqual(["Echipamente"]);
      expect(c.audit.rows).toHaveLength(records);

      for (const read of [
        () => c.works.list(c.outsider),
        () => c.works.get(c.outsider, made.id),
        () => c.works.listTypes(c.outsider),
        () => c.works.listServicePages(c.outsider),
      ]) {
        expect(await codeOf(read())).toBe("AUTH_FORBIDDEN");
      }
    });
  });
});

describe("textele se curăță la scriere și la publicare", () => {
  const dirty = '<p onclick="x()">Bun<script>alert(1)</script><img src="x" onerror="y()"></p>';

  it("la salvare nu rămân scripturi, evenimente sau imagini străine", async () => {
    await run(async (c) => {
      const made = await work(c, {
        clientRequest: dirty,
        suitedFor: dirty,
        costFactors: dirty,
        maintenance: "<p>  </p>",
      });
      const row = await c.tx.portfolioWork.findUniqueOrThrow({ where: { id: made.id } });
      for (const value of [row.clientRequest, row.suitedFor, row.costFactors]) {
        expect(value).toBe("<p>Bun</p>");
      }
      expect(row.maintenance).toBeNull();
    });
  });

  it("un text pus direct în bază se curăță din nou la publicare", async () => {
    await run(async (c) => {
      const made = await work(c, { coverMediaId: await photo(c.tx) });
      await c.tx.portfolioWork.update({
        where: { id: made.id },
        data: { clientRequest: dirty },
      });
      await c.works.publish(c.editor, made.id);
      const row = await c.tx.portfolioWork.findUniqueOrThrow({ where: { id: made.id } });
      expect(row.clientRequest).toBe("<p>Bun</p>");
    });
  });

  it("o legătură nepermisă e refuzată la câmpul ei", async () => {
    await run(async (c) => {
      const made = await work(c);
      expect(
        await issues(
          c.works.save(c.editor, made.id, {
            ...made.input,
            costFactors: '<p><a href="http://exemplu.test">x</a></p>',
          }),
        ),
      ).toEqual(["costFactors"]);
    });
  });
});

describe("conținutul lucrării", () => {
  it("păstrează ordinea listelor și scoate rândurile goale", async () => {
    await run(async (c) => {
      const [first, second] = [await photo(c.tx), await photo(c.tx)];
      const made = await publishedWork(c, {
        gallery: [
          { mediaId: second, alt: "Al doilea" },
          { mediaId: first, alt: "" },
        ],
        steps: [
          { title: "Săpătură", text: "Cu utilaj." },
          { title: "", text: "" },
          { title: "Finisaj", text: "" },
        ],
        equipment: ["Pompă", "", "Filtru"],
        faq: [
          { question: "Cât durează?", answer: "Depinde." },
          { question: "", answer: "" },
        ],
      });
      const page = await getPublicWork(c.tx, storage, made.slug);
      expect(page?.steps.map((s) => s.title)).toEqual(["Săpătură", "Finisaj"]);
      expect(page?.equipment).toEqual(["Pompă", "Filtru"]);
      expect(page?.faq).toEqual([{ question: "Cât durează?", answer: "Depinde." }]);
      // fără text alternativ scris, pagina pune titlul și numărul fotografiei
      expect(page?.gallery.map((p) => p.alt)).toEqual(["Al doilea", "Piscină în curte (2)"]);
      expect(page?.beforeAfter).toBeNull();
    });
  });

  it("rândurile pe jumătate completate și perechea incompletă se refuză la câmpul lor", async () => {
    await run(async (c) => {
      const made = await work(c);
      const save = (over: Record<string, unknown>) =>
        issues(c.works.save(c.editor, made.id, { ...made.input, ...over }));
      expect(await save({ steps: [{ title: "", text: "Ceva" }] })).toEqual(["steps.0.title"]);
      expect(await save({ faq: [{ question: "Întreb?", answer: "" }] })).toEqual(["faq.0.answer"]);
      expect(await save({ beforeMediaId: await photo(c.tx) })).toEqual(["afterMediaId"]);
      expect(await save({ gallery: [{ mediaId: "nu-exista", alt: "" }] })).toEqual([
        "gallery.0.mediaId",
      ]);
      const video = await cmsMedia(c.tx, { mime: "application/pdf" });
      expect(await save({ coverMediaId: video.id })).toEqual(["coverMediaId"]);
      expect(await save({ typeId: "nu-exista" })).toEqual(["typeId"]);
      expect(await save({ servicePageId: "nu-exista" })).toEqual(["servicePageId"]);
    });
  });

  it("«înainte / după» apare cu texte de rezervă", async () => {
    await run(async (c) => {
      const made = await publishedWork(c, {
        beforeMediaId: await photo(c.tx),
        afterMediaId: await photo(c.tx),
      });
      const page = await getPublicWork(c.tx, storage, made.slug);
      expect(page?.beforeAfter?.before.alt).toBe("Înainte: Piscină în curte");
      expect(page?.beforeAfter?.after.alt).toBe("După: Piscină în curte");
    });
  });

  it("pagina de serviciu se arată doar cât e publicată", async () => {
    await run(async (c) => {
      const page = await c.tx.page.create({
        data: { title: "Serviciu", slug: `serviciu-${uid()}` },
      });
      const made = await publishedWork(c, { servicePageId: page.id });
      expect((await getPublicWork(c.tx, storage, made.slug))?.servicePage).toBeNull();
      await c.tx.page.update({
        where: { id: page.id },
        data: {
          status: "published",
          publishedContent: [],
          publishedTitle: "Serviciu",
          publishedSlug: page.slug,
          publishedNoindex: false,
          publishedAt: new Date(),
        },
      });
      expect((await getPublicWork(c.tx, storage, made.slug))?.servicePage).toEqual({
        slug: page.slug,
        title: "Serviciu",
      });
      // ștergerea paginii nu strică lucrarea
      await c.tx.page.delete({ where: { id: page.id } });
      expect((await c.works.get(c.editor, made.id)).servicePageId).toBeNull();
    });
  });

  it("lucrările noi apar primele și se pot reordona", async () => {
    await run(async (c) => {
      const a = await publishedWork(c, { title: "Prima" });
      const b = await publishedWork(c, { title: "A doua" });
      const titles = async () => (await listPublicWorks(c.tx, storage)).map((w) => w.title);
      expect(await titles()).toEqual(["A doua", "Prima"]);
      const stamp = async () =>
        (await c.tx.portfolioWork.findUniqueOrThrow({ where: { id: a.id } })).updatedAt;
      const before = await stamp();
      await c.works.move(c.editor, a.id, "up");
      expect(await titles()).toEqual(["Prima", "A doua"]);
      expect(await stamp()).toEqual(before);
      await c.works.move(c.editor, a.id, "up");
      await c.works.move(c.editor, b.id, "down");
      expect(await titles()).toEqual(["Prima", "A doua"]);
    });
  });
});

describe("adresele", () => {
  it("se propun din titlu, sunt unice, iar o adresă veche preluată de o lucrare nouă nu mai redirecționează", async () => {
    await run(async (c) => {
      const title = `Saună ${uid()}`;
      const first = await c.works.create(c.editor, { title });
      const second = await c.works.create(c.editor, { title });
      const { slug } = await c.works.get(c.editor, first.id);
      expect((await c.works.get(c.editor, second.id)).slug).toBe(`${slug}-2`);
      expect(await codeOf(c.works.create(c.editor, { title, slug }))).toBe(
        "CMS_PORTFOLIO_SLUG_TAKEN",
      );
      expect(await codeOf(c.works.save(c.editor, second.id, content({ title, slug })))).toBe(
        "CMS_PORTFOLIO_SLUG_TAKEN",
      );

      await c.works.save(c.editor, first.id, content({ title, slug: `${slug}-mutat` }));
      expect(await c.tx.slugRedirect.count({ where: { kind: "portfolio", oldKey: slug } })).toBe(1);
      await c.works.create(c.editor, { title, slug });
      expect(await c.tx.slugRedirect.count({ where: { kind: "portfolio", oldKey: slug } })).toBe(0);
    });
  });

  it("ștergerea lucrării îi șterge și redirecționările", async () => {
    await run(async (c) => {
      const made = await work(c);
      await c.works.save(c.editor, made.id, { ...made.input, slug: `alta-${uid()}` });
      await c.works.delete(c.editor, made.id);
      expect(await c.tx.slugRedirect.count({ where: { targetId: made.id } })).toBe(0);
      expect(await codeOf(c.works.get(c.editor, made.id))).toBe("CMS_PORTFOLIO_WORK_NOT_FOUND");
    });
  });
});

describe("tipurile de lucrări", () => {
  it("se adaugă, se redenumesc (adresa rămâne), se reordonează; cele folosite nu se șterg", async () => {
    await run(async (c) => {
      const a = await c.works.createType(c.editor, { name: "Construcție" });
      const b = await c.works.createType(c.editor, { name: "Recondiționare" });
      expect(await codeOf(c.works.createType(c.editor, { name: "CONSTRUCȚIE" }))).toBe(
        "CMS_PORTFOLIO_TYPE_NAME_TAKEN",
      );
      await c.works.moveType(c.editor, b.id, "up");
      await c.works.renameType(c.editor, a.id, { name: "Construcții noi" });
      expect(await c.works.listTypes(c.editor)).toMatchObject([
        { name: "Recondiționare", slug: "reconditionare", workCount: 0 },
        { name: "Construcții noi", slug: "constructie", workCount: 0 },
      ]);
      const made = await work(c, { typeId: a.id });
      expect(await codeOf(c.works.deleteType(c.editor, a.id))).toBe("CMS_PORTFOLIO_TYPE_IN_USE");
      await c.works.save(c.editor, made.id, { ...made.input, typeId: null });
      await c.works.deleteType(c.editor, a.id);
      expect((await c.works.listTypes(c.editor)).map((t) => t.id)).toEqual([b.id]);
    });
  });
});

describe("jurnalul și cache-ul", () => {
  it("fiecare scriere lasă o intrare cu autorul, fără textele lucrării, și invalidează conținutul", async () => {
    await run(async (c) => {
      const made = await publishedWork(c, {
        title: "Titlu foarte secret",
        clientRequest: "<p>Text secret</p>",
      });
      await c.works.unpublish(c.editor, made.id);
      await c.works.delete(c.editor, made.id);
      expect(c.audit.rows.map((entry) => entry.action)).toEqual([
        "cms.portfolio.work.create",
        "cms.portfolio.work.update",
        "cms.portfolio.work.publish",
        "cms.portfolio.work.unpublish",
        "cms.portfolio.work.delete",
      ]);
      expect(c.audit.rows.every((entry) => entry.actorId === c.editor.userId)).toBe(true);
      expect(JSON.stringify(c.audit.rows)).not.toContain("secret");
      expect(c.invalidated).toHaveLength(5);
      expect(c.invalidated.every((tags) => tags.includes(CMS_TAG))).toBe(true);
    });
  });

  it("o salvare fără schimbări nu scrie nimic", async () => {
    await run(async (c) => {
      const made = await work(c);
      const records = c.audit.rows.length;
      await c.works.save(c.editor, made.id, made.input);
      expect(c.audit.rows).toHaveLength(records);
    });
  });
});

describe("fotografiile din lucrări", () => {
  async function remover(c: World) {
    const library = new MediaLibraryService({
      store: createPrismaLibraryStore(c.tx),
      storage,
      audit: new AuditService(new MemoryAudit()),
      usage: createMediaUsageRegistry(c.tx),
      processing: createPrismaProcessingStore(c.tx),
      queue: { enqueueProcess: async () => undefined },
    });
    const owner = roleSubject("owner");
    return async (mediaId: string) => {
      try {
        await library.delete(owner, mediaId);
        return "deleted";
      } catch (error) {
        if (error instanceof MediaInUseError) return error.usages;
        throw error;
      }
    };
  }

  it("principala, galeria și «înainte / după» nu se pot șterge, nici la ciornă", async () => {
    await run(async (c) => {
      const ids = [await photo(c.tx), await photo(c.tx), await photo(c.tx), await photo(c.tx)];
      const [cover, inGallery, before, after] = ids as [string, string, string, string];
      const made = await work(c, {
        coverMediaId: cover,
        gallery: [{ mediaId: inGallery, alt: "" }],
        beforeMediaId: before,
        afterMediaId: after,
      });
      const remove = await remover(c);
      for (const id of ids) {
        expect(await remove(id)).toMatchObject([
          { label: "Lucrare: Piscină în curte", href: `/admin/continut/lucrari/${made.id}` },
        ]);
      }
      // scoasă din lucrare, se poate șterge
      await c.works.save(c.editor, made.id, { ...made.input, gallery: [] });
      expect(await remove(inGallery)).toBe("deleted");
      await c.works.delete(c.editor, made.id);
      expect(await remove(cover)).toBe("deleted");
    });
  });
});

describe("meniul", () => {
  it("o legătură spre /lucrari se desenează doar cu funcția pornită", async () => {
    await run(async (c) => {
      await c.tx.menu.deleteMany({});
      const menus = new MenuService({ db: c.tx, audit: new AuditService(new MemoryAudit()) });
      await menus.save(c.editor, "header-extra", [
        { label: "Lucrări", linkType: "url", url: "/lucrari?tip=saune", openInNewTab: false },
      ]);
      const hrefs = async (enabled: boolean) => {
        await c.tx.featureFlag.upsert({
          where: { key: "portfolio" },
          create: { key: "portfolio", enabled },
          update: { enabled },
        });
        const menu = (await readMenus(c.tx)).find((entry) => entry.key === "header-extra");
        return publicItems(menu?.items ?? []).map((item) => item.href);
      };
      expect(await hrefs(true)).toEqual(["/lucrari?tip=saune"]);
      expect(await hrefs(false)).toEqual([]);
    });
  });
});
