import { getDb } from "@ecom/db";
import { ForbiddenError, UnauthenticatedError, ValidationError } from "@ecom/shared";
import { afterAll, describe, expect, it } from "vitest";
import { AuditService } from "../audit/audit-service";
import type { PermissionSubject } from "../rbac/can";
import {
  CMS_TEST_IDENTITY,
  cmsMedia,
  cmsWorld,
  heroBlock,
  makePage,
  pageInput,
  roleSubject,
  textBlock,
  uid,
  type CmsWorld,
} from "../test-utils/cms-fixtures";
import { MemoryAudit } from "../test-utils/memory-audit";
import { inRolledBackTransaction } from "../test-utils/rollback";
import { CmsError } from "./errors";
import { PageService } from "./page-service";

/**
 * Editarea direct pe site, partea de nucleu: ciorna cu detectarea editărilor simultane, variantele publicate (ultimele 20),
 * renunțarea și revenirea, inclusiv cu o fotografie ștearsă între timp.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const run = <T>(fn: (world: CmsWorld) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => fn(await cmsWorld(tx)));

const codeOf = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
    return "ok";
  } catch (error) {
    if (error instanceof CmsError || error instanceof ForbiddenError) return error.code;
    if (error instanceof UnauthenticatedError || error instanceof ValidationError)
      return error.code;
    throw error;
  }
};

const row = (world: CmsWorld, id: string) => world.tx.page.findUniqueOrThrow({ where: { id } });

const draftText = async (world: CmsWorld, id: string): Promise<string> => {
  const page = await world.pages.get(world.editor, id);
  return page.blocks
    .map((block) => (block.type === "richText" ? block.data.html : block.type))
    .join("|");
};

const publicText = async (world: CmsWorld, slug: string): Promise<string | null> => {
  const page = await world.reader.getPublishedPage(slug);
  if (!page) return null;
  return page.blocks
    .map((block) => (block.type === "richText" ? block.data.html : block.type))
    .join("|");
};

/** Publică o variantă cu textul dat (și titlul `Varianta <text>`). */
async function publishVersion(
  world: CmsWorld,
  id: string,
  slug: string,
  text: string,
): Promise<void> {
  await world.pages.saveDraft(world.editor, id, {
    ...pageInput({ slug, title: `Varianta ${text}` }),
    blocks: [textBlock(`<p>${text}</p>`)],
  });
  await world.pages.publish(world.editor, id);
}

describe("două editări ale aceleiași pagini", () => {
  it("salvarea cu o variantă veche a ciornei se refuză, fără nicio scriere", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world);
      const first = await world.pages.get(world.editor, id);

      const saved = await world.pages.saveDraft(world.editor, id, {
        ...input,
        title: "Din primul loc",
        baseStamp: first.stamp,
      });
      expect(saved.stamp).not.toBe(first.stamp);
      expect((await world.pages.get(world.editor, id)).stamp).toBe(saved.stamp);

      const before = await row(world, id);
      const audits = world.audit.rows.length;
      expect(
        await codeOf(
          world.pages.saveDraft(world.editor, id, {
            ...input,
            title: "Din al doilea loc",
            baseStamp: first.stamp,
          }),
        ),
      ).toBe("CMS_DRAFT_CONFLICT");
      expect(await row(world, id)).toEqual(before);
      expect(world.audit.rows).toHaveLength(audits);
    });
  });

  it("aceeași salvare trimisă de două ori nu e conflict: nu se suprascrie nimic", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world);
      const { stamp } = await world.pages.get(world.editor, id);
      const change = { ...input, title: "O singură dată", baseStamp: stamp };
      const first = await world.pages.saveDraft(world.editor, id, change);
      const second = await world.pages.saveDraft(world.editor, id, change);
      expect(second.stamp).toBe(first.stamp);
    });
  });

  it("editorul de pe pagină schimbă doar blocurile și cere varianta de la care a plecat", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world);
      const start = await world.pages.get(world.editor, id);
      const blocks = [textBlock("<p>Din editor</p>")];

      expect(await codeOf(world.pages.saveBlocks(world.editor, id, { blocks }))).toBe(
        "VALIDATION_ERROR",
      );
      const saved = await world.pages.saveBlocks(world.editor, id, {
        blocks,
        baseStamp: start.stamp,
      });
      expect(await draftText(world, id)).toBe("<p>Din editor</p>");
      const after = await world.pages.get(world.editor, id);
      expect(after).toMatchObject({ title: input.title, slug: input.slug, stamp: saved.stamp });
      // ciorna nu ajunge la vizitator
      expect(await publicText(world, input.slug)).toBe("<p>Salut</p>");

      expect(
        await codeOf(
          world.pages.saveBlocks(world.editor, id, {
            blocks: [textBlock("<p>Vechi</p>")],
            baseStamp: start.stamp,
          }),
        ),
      ).toBe("CMS_DRAFT_CONFLICT");
      expect(await draftText(world, id)).toBe("<p>Din editor</p>");
    });
  });

  it("editorul de pe pagină poate schimba și titlul; lipsa lui îl lasă neschimbat, iar unul gol e refuzat", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world);
      const start = await world.pages.get(world.editor, id);
      const blocks = start.blocks;

      const saved = await world.pages.saveBlocks(world.editor, id, {
        blocks,
        title: "Titlu nou",
        baseStamp: start.stamp,
      });
      expect(await world.pages.get(world.editor, id)).toMatchObject({
        title: "Titlu nou",
        slug: input.slug,
        stamp: saved.stamp,
      });
      expect(
        await codeOf(
          world.pages.saveBlocks(world.editor, id, {
            blocks,
            title: "  ",
            baseStamp: saved.stamp,
          }),
        ),
      ).toBe("VALIDATION_ERROR");
      await world.pages.saveBlocks(world.editor, id, {
        blocks: [textBlock("<p>Alt text</p>")],
        baseStamp: saved.stamp,
      });
      expect((await world.pages.get(world.editor, id)).title).toBe("Titlu nou");
    });
  });

  it("publicarea, șablonul, renunțarea și revenirea refuză și ele o variantă veche", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world);
      const stale = (await world.pages.get(world.editor, id)).stamp;
      await world.pages.saveDraft(world.editor, id, { ...input, title: "Între timp" });
      const before = await row(world, id);
      const [revision] = await world.pages.history(world.editor, id);
      for (const [name, action] of [
        ["publish", () => world.pages.publish(world.editor, id, { baseStamp: stale })],
        [
          "applyTemplate",
          () =>
            world.pages.applyTemplate(world.editor, id, {
              templateId: "classic",
              baseStamp: stale,
            }),
        ],
        ["discard", () => world.pages.discardDraft(world.editor, id, { baseStamp: stale })],
        [
          "restore",
          () =>
            world.pages.restoreRevision(world.editor, id, {
              number: revision!.number,
              baseStamp: stale,
            }),
        ],
      ] as const) {
        const code = await codeOf(action());
        expect(code, name).toBe("CMS_DRAFT_CONFLICT");
      }
      expect(await row(world, id)).toEqual(before);
    });
  });

  it("două salvări simultane de la aceeași variantă: una reușește, cealaltă e conflict", async () => {
    const page = await db.page.create({
      data: { title: "Concurență", slug: `concurenta-${uid()}`, draftContent: [] },
    });
    try {
      const pages = new PageService({
        db,
        audit: new AuditService(new MemoryAudit()),
        identity: async () => CMS_TEST_IDENTITY,
      });
      const editor = roleSubject("editor");
      const { stamp } = await pages.get(editor, page.id);
      const results = await Promise.all(
        ["Primul", "Al doilea", "Al treilea"].map((text) =>
          codeOf(
            pages.saveBlocks(editor, page.id, {
              blocks: [textBlock(`<p>${text}</p>`)],
              baseStamp: stamp,
            }),
          ),
        ),
      );
      expect(results.sort()).toEqual(["CMS_DRAFT_CONFLICT", "CMS_DRAFT_CONFLICT", "ok"]);
    } finally {
      await db.page.delete({ where: { id: page.id } });
    }
  });
});

describe("renunțarea la modificări", () => {
  it("ciorna revine la varianta publicată; publicul nu se schimbă", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world);
      await world.pages.saveDraft(world.editor, id, {
        ...input,
        title: "Modificat",
        slug: `alta-${uid()}`,
        noindex: true,
        blocks: [textBlock("<p>Ciornă</p>")],
      });
      const audits = world.audit.rows.length;

      const done = await world.pages.discardDraft(world.editor, id);

      const page = await world.pages.get(world.editor, id);
      expect(page).toMatchObject({
        title: input.title,
        slug: input.slug,
        noindex: false,
        hasUnpublishedChanges: false,
        stamp: done.stamp,
      });
      expect(await draftText(world, id)).toBe("<p>Salut</p>");
      expect(world.audit.rows.slice(audits).map((entry) => entry.action)).toEqual([
        "cms.page.discard",
      ]);
    });
  });

  it("o pagină nepublicată nu are la ce reveni", async () => {
    await run(async (world) => {
      const { id } = await makePage(world, {}, { publish: false });
      expect(await codeOf(world.pages.discardDraft(world.editor, id))).toBe(
        "CMS_NOTHING_PUBLISHED",
      );
    });
  });
});

describe("variantele publicate", () => {
  it("fiecare publicare cu schimbări lasă o variantă; cea mai nouă e cea live", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world);
      await publishVersion(world, id, input.slug, "doi");
      await publishVersion(world, id, input.slug, "trei");
      // publicare fără nicio schimbare: nicio variantă nouă
      await world.pages.publish(world.editor, id);

      const history = await world.pages.history(world.editor, id);
      expect(history.map((entry) => [entry.title, entry.current])).toEqual([
        ["Varianta trei", true],
        ["Varianta doi", false],
        [input.title, false],
      ]);
      expect(history[0]).toMatchObject({ author: "Test CMS", blockCount: 1 });
    });
  });

  it("o variantă veche se încarcă în ciornă, nu în pagină; apoi se publică", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world);
      await publishVersion(world, id, input.slug, "doi");
      const oldest = (await world.pages.history(world.editor, id)).at(-1)!;
      const audits = world.audit.rows.length;

      const restored = await world.pages.restoreRevision(world.editor, id, {
        number: oldest.number,
      });

      expect(restored).toMatchObject({ missing: [], skipped: 0 });
      expect(await draftText(world, id)).toBe("<p>Salut</p>");
      expect((await world.pages.get(world.editor, id)).title).toBe(input.title);
      expect(await publicText(world, input.slug)).toBe("<p>doi</p>");
      expect(world.audit.rows.slice(audits).map((entry) => entry.action)).toEqual([
        "cms.page.restore",
      ]);

      await world.pages.publish(world.editor, id);
      expect(await publicText(world, input.slug)).toBe("<p>Salut</p>");
      expect(await world.pages.history(world.editor, id)).toHaveLength(3);
    });
  });

  it("se păstrează ultimele 20 de variante ale paginii", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world);
      for (let version = 2; version <= 23; version += 1) {
        await publishVersion(world, id, input.slug, `v${version}`);
      }
      const history = await world.pages.history(world.editor, id);
      expect(history).toHaveLength(20);
      expect(history[0]!.title).toBe("Varianta v23");
      expect(history.at(-1)!.title).toBe("Varianta v4");
      expect(await world.tx.contentRevision.count({ where: { entityId: id } })).toBe(20);
    });
  }, 60_000);

  it("o pagină publicată înainte de istoric primește varianta live la următoarea publicare", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world);
      // ca pe o instalare veche: pagina publicată, fără nicio variantă păstrată
      await world.tx.contentRevision.deleteMany({ where: { entityId: id } });
      await publishVersion(world, id, input.slug, "doi");
      const history = await world.pages.history(world.editor, id);
      expect(history.map((entry) => entry.title)).toEqual(["Varianta doi", input.title]);
    });
  });

  it("o fotografie ștearsă între timp e numită, iar pagina rămâne întreagă", async () => {
    await run(async (world) => {
      const media = await cmsMedia(world.tx);
      const { id, input } = await makePage(world, {
        blocks: [heroBlock(media.id, "Cu fotografie")],
      });
      await publishVersion(world, id, input.slug, "fără");
      await world.tx.media.delete({ where: { id: media.id } });
      const oldest = (await world.pages.history(world.editor, id)).at(-1)!;
      expect(oldest.missing).toEqual([media.originalName]);

      const restored = await world.pages.restoreRevision(world.editor, id, {
        number: oldest.number,
      });

      expect(restored.missing).toEqual([{ blockType: "hero", filename: media.originalName }]);
      const page = await world.pages.get(world.editor, id);
      expect(page.blocks[0]).toMatchObject({
        type: "hero",
        data: { title: "Cu fotografie", image: null },
      });
      await world.pages.publish(world.editor, id);
      expect(await publicText(world, input.slug)).toBe("hero");
    });
  });

  it("o variantă inexistentă sau a altei pagini nu se poate încărca; ștergerea paginii ia variantele", async () => {
    await run(async (world) => {
      const first = await makePage(world);
      const second = await makePage(world);
      const [other] = await world.pages.history(world.editor, second.id);
      expect(
        await codeOf(
          world.pages.restoreRevision(world.editor, first.id, { number: other!.number }),
        ),
      ).toBe("CMS_REVISION_NOT_FOUND");
      await world.pages.delete(world.editor, second.id);
      expect(await world.tx.contentRevision.count({ where: { entityId: second.id } })).toBe(0);
      expect(await world.tx.contentRevision.count({ where: { entityId: first.id } })).toBe(1);
    });
  });
});

describe("permisiunile editării pe pagină", () => {
  it("fără content.write nimic nu se scrie; istoricul cere content.read", async () => {
    await run(async (world) => {
      const { id } = await makePage(world);
      const [revision] = await world.pages.history(world.editor, id);
      const { stamp } = await world.pages.get(world.editor, id);
      const before = await row(world, id);
      const audits = world.audit.rows.length;
      const viewer = roleSubject("editor", ["admin.access", "content.read"]);
      const writes = (subject: PermissionSubject | null) =>
        [
          [
            "saveBlocks",
            () => world.pages.saveBlocks(subject, id, { blocks: [], baseStamp: stamp }),
          ],
          ["discard", () => world.pages.discardDraft(subject, id)],
          ["restore", () => world.pages.restoreRevision(subject, id, { number: revision!.number })],
        ] as const;
      expect(await codeOf(world.pages.history(viewer, id))).toBe("ok");
      expect(await codeOf(world.pages.history(roleSubject("support"), id))).toBe("AUTH_FORBIDDEN");
      expect(await codeOf(world.pages.history(null, id))).toBe("AUTH_UNAUTHENTICATED");
      for (const [name, action] of writes(viewer)) {
        expect(await codeOf(action()), name).toBe("AUTH_FORBIDDEN");
      }
      for (const [name, action] of writes(null)) {
        expect(await codeOf(action()), name).toBe("AUTH_UNAUTHENTICATED");
      }
      expect(await row(world, id)).toEqual(before);
      expect(world.audit.rows).toHaveLength(audits);
    });
  });
});

describe("aspectul secțiunii", () => {
  it("o variantă permisă se păstrează și ajunge în pagina publicată", async () => {
    await run(async (world) => {
      const style = { background: "tinted", spaceTop: "large" };
      const { input } = await makePage(world, {
        blocks: [{ ...textBlock("<p>Cu aspect</p>"), style }],
      });
      const page = await world.reader.getPublishedPage(input.slug);
      expect(page!.blocks[0]!.style).toEqual(style);
    });
  });

  it("o variantă care nu există sau nu e a acelui tip de secțiune se refuză", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world);
      const before = await row(world, id);
      for (const style of [
        { background: "roz" },
        { photo: "left" },
        { spaceTop: 4 },
        { culoare: "#fff" },
      ]) {
        expect(
          await codeOf(
            world.pages.saveDraft(world.editor, id, {
              ...input,
              blocks: [{ ...textBlock("<p>x</p>"), style }],
            }),
          ),
          JSON.stringify(style),
        ).toBe("VALIDATION_ERROR");
      }
      expect(await row(world, id)).toEqual(before);
    });
  });
});
