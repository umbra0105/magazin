import { getDb } from "@ecom/db";
import { ForbiddenError, UnauthenticatedError, ValidationError } from "@ecom/shared";
import { afterAll, describe, expect, it } from "vitest";
import { listPreviewWorks, listPublicWorks } from "../portfolio/public";
import { cmsWorld, makePage, roleSubject, textBlock, uid } from "../test-utils/cms-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { cmsIssuesOf } from "./errors";

/**
 * Conținutul temelor de aspect pe Postgres real, în tranzacții anulate: locul unei pagini (lucrări, contact) cu
 * constrângerile lui, elementele de meniu ascunse, blocurile ascunse în varianta publică și lucrările-ciornă, care se văd
 * doar în previzualizare.
 */
const db = getDb();
afterAll(() => db.$disconnect());

type PageData = Parameters<TestTx["page"]["create"]>[0]["data"];

const draft = (over: Partial<PageData> = {}): PageData => ({
  slug: `loc-${uid()}`,
  title: "Pagină",
  ...over,
});

const published = (over: Partial<PageData> = {}): PageData => {
  const slug = `loc-${uid()}`;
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

/** O bază seed-uită sau folosită poate avea deja pagini așezate: le eliberăm în tranzacția anulată. */
const createPages = (...pages: PageData[]) =>
  inRolledBackTransaction(db, async (tx) => {
    await tx.page.updateMany({ data: { placement: null, publishedPlacement: null } });
    await tx.page.deleteMany({ where: { key: "home" } });
    for (const data of pages) await tx.page.create({ data });
  });

const rejects = (constraint: string, ...pages: PageData[]) =>
  expect(createPages(...pages)).rejects.toThrow(new RegExp(constraint));

describe("locul unei pagini: constrângerile din bază", () => {
  it("acceptă «works» și «contact» pe o pagină obișnuită, ca ciornă și publicată", async () => {
    await expect(createPages(draft({ placement: "works" }))).resolves.toBeUndefined();
    await expect(
      createPages(published({ placement: "contact", publishedPlacement: "contact" })),
    ).resolves.toBeUndefined();
    await expect(createPages(draft(), published())).resolves.toBeUndefined();
  });

  it("refuză alt loc și un loc pe pagina de start (ambele cazuri «una setată, una nulă»)", async () => {
    await rejects("page_placement_check", draft({ placement: "cos" }));
    await rejects("page_placement_check", draft({ key: "home", slug: null, placement: "works" }));
  });

  it("locul publicat cere o pagină publicată și o valoare cunoscută", async () => {
    await rejects("page_published_placement_check", draft({ publishedPlacement: "works" }));
    await rejects("page_published_placement_check", published({ publishedPlacement: "cos" }));
  });

  it("un loc are cel mult o pagină", async () => {
    await rejects("placement", draft({ placement: "works" }), draft({ placement: "works" }));
    await rejects(
      "publishedPlacement",
      published({ publishedPlacement: "contact" }),
      published({ publishedPlacement: "contact" }),
    );
  });
});

const run = <T>(fn: (world: Awaited<ReturnType<typeof cmsWorld>>) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => {
    await tx.page.updateMany({ data: { placement: null, publishedPlacement: null } });
    return fn(await cmsWorld(tx));
  });

describe("locul unei pagini: serviciul și cititorul public", () => {
  it("ciorna nu se vede; publicată, pagina apare doar la locul ei, nu și la adresa proprie", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world, { placement: "works" }, { publish: false });
      expect(await world.reader.getPublishedPlacement("works")).toBeNull();
      await world.pages.publish(world.editor, id);
      expect((await world.reader.getPublishedPlacement("works"))?.title).toBe(input.title);
      expect(await world.reader.getPublishedPage(input.slug)).toBeNull();
      expect((await world.reader.listSitemapPages()).map((page) => page.slug)).not.toContain(
        input.slug,
      );
      await world.pages.unpublish(world.editor, id);
      expect(await world.reader.getPublishedPlacement("works")).toBeNull();
      const row = await world.tx.page.findUniqueOrThrow({ where: { id } });
      expect([row.placement, row.publishedPlacement]).toEqual(["works", null]);
    });
  });

  it("a doua pagină pentru același loc e refuzată, cu mesaj la câmp", async () => {
    await run(async (world) => {
      await makePage(world, { placement: "contact" });
      const error = await makePage(world, { placement: "contact" }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ValidationError);
      expect(cmsIssuesOf(error).map((issue) => issue.path)).toEqual(["placement"]);
    });
  });

  it("blocurile ascunse nu ajung în varianta publică", async () => {
    await run(async (world) => {
      const { input } = await makePage(world, {
        blocks: [
          { ...textBlock("<p>nevăzut</p>", "text000001"), hidden: true },
          textBlock("<p>văzut</p>", "text000002"),
        ],
      });
      const page = await world.reader.getPublishedPage(input.slug);
      expect(page?.blocks.map((block) => block.id)).toEqual(["text000002"]);
    });
  });

  it("un element de meniu ascuns rămâne în admin și lipsește din magazin", async () => {
    await run(async (world) => {
      const item = (label: string, path: string, hidden: boolean) => ({
        label,
        linkType: "url",
        url: path,
        openInNewTab: false,
        hidden,
        children: [],
      });
      await world.menus.save(world.editor, "footer-services", [
        item("Văzut", "/contact", false),
        item("Nevăzut", "/lucrari", true),
      ]);
      const menus = await world.reader.getMenus();
      expect(menus["footer-services"].map((entry) => entry.label)).toEqual(["Văzut"]);
      expect(await world.tx.menuItem.count({ where: { hidden: true } })).toBe(1);
    });
  });
});

describe("lucrările-ciornă", () => {
  it("se văd doar cu content.read, marcate; publicul primește numai lucrările publicate", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await tx.portfolioWork.deleteMany({});
      const work = (title: string, over: Record<string, unknown> = {}) =>
        tx.portfolioWork.create({ data: { title, slug: `lucrare-${uid()}`, ...over } });
      await work("Ciornă");
      const storage = { getPublicUrl: (key: string) => `/media/${key}` } as never;
      const preview = await listPreviewWorks(tx, storage, roleSubject("editor"));
      expect(preview.map((entry) => [entry.title, entry.draft])).toEqual([["Ciornă", true]]);
      expect(await listPublicWorks(tx, storage)).toEqual([]);
      await expect(listPreviewWorks(tx, storage, roleSubject("support"))).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(listPreviewWorks(tx, storage, null)).rejects.toBeInstanceOf(
        UnauthenticatedError,
      );
    });
  });
});
