import { getDb } from "@ecom/db";
import { afterAll, describe, expect, it } from "vitest";
import {
  cmsWorld,
  makePage,
  pageInput,
  textBlock,
  type CmsWorld,
} from "../test-utils/cms-fixtures";
import { inRolledBackTransaction } from "../test-utils/rollback";

/** Cititorul public: citește DOAR varianta publicată; harta sitului respectă `noindex` și starea. */
const db = getDb();
afterAll(() => db.$disconnect());

const run = <T>(fn: (world: CmsWorld) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => fn(await cmsWorld(tx)));

const sitemap = async (world: CmsWorld) =>
  (await world.reader.listSitemapPages()).map((p) => p.slug);

describe("cititorul public al paginilor", () => {
  it("întoarce doar câmpurile publicate, niciodată pe cele ale ciornei", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world, { blocks: [textBlock("<p>public</p>")] });
      await world.pages.saveDraft(
        world.editor,
        id,
        pageInput({ slug: input.slug, title: "ascuns", blocks: [textBlock("<p>ascuns</p>")] }),
      );
      const live = await world.reader.getPublishedPage(input.slug);
      expect(Object.keys(live ?? {}).sort()).toEqual(
        [
          "blocks",
          "id",
          "noindex",
          "publishedAt",
          "seoDescription",
          "seoTitle",
          "slug",
          "title",
        ].sort(),
      );
      expect(JSON.stringify(live)).not.toContain("ascuns");
    });
  });

  it("o adresă cu formă greșită nu ajunge în bază; pagina de start nu se servește ca «/home»", async () => {
    await run(async (world) => {
      await world.pages.createHome(world.editor);
      for (const slug of ["", "home", "Despre", "a b", "x".repeat(81), "favicon.ico"]) {
        expect(await world.reader.getPublishedPage(slug), slug).toBeNull();
      }
      expect(await world.reader.getPublishedHome()).not.toBeNull();
    });
  });

  it("pagina de start în ciornă (scrisă direct) nu se servește", async () => {
    await run(async (world) => {
      await world.tx.page.create({
        data: {
          key: "home",
          slug: null,
          title: "Start",
          draftContent: [textBlock("<p>ciornă</p>")],
        },
      });
      expect(await world.reader.getPublishedHome()).toBeNull();
    });
  });
});

describe("harta sitului", () => {
  it("cuprinde doar paginile publicate și indexabile, cu data publicării", async () => {
    await run(async (world) => {
      const visible = await makePage(world);
      const hidden = await makePage(world, { noindex: true });
      const draft = await makePage(world, {}, { publish: false });
      await world.pages.createHome(world.editor);
      const listed = await sitemap(world);
      expect(listed).toContain(visible.input.slug);
      expect(listed).not.toContain(hidden.input.slug);
      expect(listed).not.toContain(draft.input.slug);
      expect(listed).not.toContain(null);
      const entry = (await world.reader.listSitemapPages()).find(
        (p) => p.slug === visible.input.slug,
      );
      expect(entry?.publishedAt).toBeInstanceOf(Date);
    });
  });

  it("noindex din ciornă contează abia după publicare; retragerea scoate pagina", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world);
      await world.pages.saveDraft(world.editor, id, { ...input, noindex: true });
      expect(await sitemap(world)).toContain(input.slug);
      await world.pages.publish(world.editor, id);
      expect(await sitemap(world)).not.toContain(input.slug);
      await world.pages.saveDraft(world.editor, id, { ...input, noindex: false });
      await world.pages.publish(world.editor, id);
      await world.pages.unpublish(world.editor, id);
      expect(await sitemap(world)).not.toContain(input.slug);
    });
  });
});
