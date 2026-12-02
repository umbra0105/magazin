import { getDb } from "@ecom/db";
import { ForbiddenError, ValidationError } from "@ecom/shared";
import { afterAll, describe, expect, it } from "vitest";
import { DEFAULT_ROLES } from "../rbac/catalog";
import {
  CMS_TEST_IDENTITY,
  cmsWorld,
  makePage,
  pageInput,
  roleSubject,
  textBlock,
  uid,
  type CmsWorld,
} from "../test-utils/cms-fixtures";
import { inRolledBackTransaction } from "../test-utils/rollback";
import { HOME_PAGE_KEY } from "./constants";
import { CmsError, cmsIssuesOf } from "./errors";
import { PAGE_TEMPLATES } from "./templates/registry";

/**
 * Aplicarea șabloanelor (Faza 16b), pe Postgres real, în tranzacție anulată: doar ciorna se scrie, blocuri cu identificatori
 * noi, `content.write` verificat în serviciu, jurnal de audit fără conținut.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const run = <T>(fn: (world: CmsWorld) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => fn(await cmsWorld(tx)));

const row = (world: CmsWorld, id: string) => world.tx.page.findUniqueOrThrow({ where: { id } });
const blocksOf = (value: unknown) =>
  value as { id: string; type: string; data: Record<string, unknown> }[];
const classic = PAGE_TEMPLATES[0]!;

describe("pagină nouă dintr-un șablon", () => {
  it("ciorna primește blocurile șablonului, cu numele magazinului din setări; nimic public", async () => {
    await run(async (world) => {
      const { id } = await world.pages.create(world.editor, {
        title: "Despre noi",
        slug: `despre-${uid()}`,
        templateId: "classic",
      });
      const page = await row(world, id);
      expect(blocksOf(page.draftContent).map((block) => block.type)).toEqual(
        classic.blocks.map((block) => block.type),
      );
      expect(blocksOf(page.draftContent)[0]?.data["title"]).toBe(CMS_TEST_IDENTITY.storeName);
      expect(page.status).toBe("draft");
      expect(page.publishedContent).toBeNull();
      const actions = world.audit.rows.map((entry) => entry.action);
      expect(actions).toEqual(["cms.page.create", "cms.page.apply_template"]);
      expect(world.audit.rows[1]).toMatchObject({
        entity: "page",
        entityId: id,
        actorId: world.editor.userId,
        after: { templateId: "classic", replacedBlocks: 0 },
      });
    });
  });

  it("fără șablon (sau «gol»), pagina pornește goală și nu scrie audit de șablon", async () => {
    await run(async (world) => {
      for (const templateId of [undefined, ""]) {
        const { id } = await world.pages.create(world.editor, {
          title: "Goală",
          slug: `goala-${uid()}`,
          templateId,
        });
        expect((await row(world, id)).draftContent).toEqual([]);
      }
      expect(world.audit.rows.map((entry) => entry.action)).toEqual([
        "cms.page.create",
        "cms.page.create",
      ]);
    });
  });

  it("un șablon necunoscut refuză crearea: nicio pagină, niciun audit", async () => {
    await run(async (world) => {
      const before = await world.tx.page.count();
      const error = await world.pages
        .create(world.editor, { title: "X", slug: `x-${uid()}`, templateId: "nu-exista" })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ValidationError);
      expect(cmsIssuesOf(error).map((issue) => issue.path)).toEqual(["templateId"]);
      expect(await world.tx.page.count()).toBe(before);
      expect(world.audit.rows).toHaveLength(0);
    });
  });

  it("două pagini din același șablon nu împart identificatori de bloc", async () => {
    await run(async (world) => {
      const ids: string[] = [];
      for (let i = 0; i < 2; i++) {
        const { id } = await world.pages.create(world.editor, {
          title: "Pagina",
          slug: `pagina-${uid()}`,
          templateId: "catalog",
        });
        ids.push(...blocksOf((await row(world, id)).draftContent).map((block) => block.id));
      }
      expect(ids).toHaveLength(PAGE_TEMPLATES[2]!.blocks.length * 2);
      expect(new Set(ids).size).toBe(ids.length);
    });
  });
});

describe("aplicarea unui șablon peste o pagină", () => {
  it("înlocuiește DOAR ciorna: varianta publicată și cache-ul vitrinei rămân neatinse", async () => {
    await run(async (world) => {
      const { id } = await makePage(world, {
        blocks: [textBlock("<p>Unu</p>", "unu0000001"), textBlock("<p>Doi</p>", "doi0000001")],
      });
      const before = await row(world, id);
      const invalidations = world.invalidated.length;
      const audits = world.audit.rows.length;

      const result = await world.pages.applyTemplate(world.editor, id, { templateId: "catalog" });

      const after = await row(world, id);
      expect(blocksOf(after.draftContent).map((block) => block.type)).toEqual(
        PAGE_TEMPLATES[2]!.blocks.map((block) => block.type),
      );
      expect(result.blocks).toEqual(after.draftContent);
      expect({ ...after, draftContent: null, updatedAt: null }).toEqual({
        ...before,
        draftContent: null,
        updatedAt: null,
      });
      expect(after.publishedContent).toEqual(before.publishedContent);
      expect(world.invalidated).toHaveLength(invalidations);
      const page = await world.pages.get(world.editor, id);
      expect(page.hasUnpublishedChanges).toBe(true);
      expect((await world.reader.getPublishedPage(before.publishedSlug!))?.blocks).toEqual(
        before.publishedContent,
      );

      expect(world.audit.rows).toHaveLength(audits + 1);
      const entry = world.audit.rows[audits]!;
      expect(entry).toMatchObject({
        action: "cms.page.apply_template",
        entity: "page",
        entityId: id,
        actorId: world.editor.userId,
        after: { templateId: "catalog", replacedBlocks: 2 },
      });
      const text = JSON.stringify(entry);
      expect(text).not.toContain("Unu");
      expect(text).not.toContain(CMS_TEST_IDENTITY.storeName);
    });
  });

  it("aplicat de două ori, blocurile au de fiecare dată identificatori noi", async () => {
    await run(async (world) => {
      const { id } = await makePage(world);
      const first = await world.pages.applyTemplate(world.editor, id, { templateId: "classic" });
      const second = await world.pages.applyTemplate(world.editor, id, { templateId: "classic" });
      const ids = [...first.blocks, ...second.blocks].map((block) => block.id);
      expect(new Set(ids).size).toBe(ids.length);
    });
  });

  it("funcționează pentru pagina de start, care rămâne publicată cu blocurile de dinainte", async () => {
    await run(async (world) => {
      const { id } = await world.pages.createHome(world.editor);
      const before = await row(world, id);
      expect(before.key).toBe(HOME_PAGE_KEY);
      await world.pages.applyTemplate(world.editor, id, { templateId: "image-led" });
      const after = await row(world, id);
      expect(blocksOf(after.draftContent)[1]?.type).toBe("campaignBanner");
      expect(after.publishedContent).toEqual(before.publishedContent);
      expect(after.status).toBe("published");
    });
  });

  it("fără content.write nu se scrie nimic, nici în audit; pagina și șablonul greșite se refuză", async () => {
    await run(async (world) => {
      const { id } = await makePage(world);
      const before = await row(world, id);
      const audits = world.audit.rows.length;
      const writers = ["owner", "admin", "editor"];
      const subjects = [
        ...DEFAULT_ROLES.filter((role) => !writers.includes(role.key)).map((role) =>
          roleSubject(role.key),
        ),
        roleSubject("editor", ["admin.access", "content.read"]),
      ];
      for (const subject of subjects) {
        await expect(
          world.pages.applyTemplate(subject, id, { templateId: "catalog" }),
        ).rejects.toBeInstanceOf(ForbiddenError);
        await expect(
          world.pages.create(subject, { ...pageInput(), templateId: "catalog" }),
        ).rejects.toBeInstanceOf(ForbiddenError);
      }
      await expect(
        world.pages.applyTemplate(null, id, { templateId: "catalog" }),
      ).rejects.toThrow();
      await expect(
        world.pages.applyTemplate(world.editor, id, { templateId: "nu-exista" }),
      ).rejects.toBeInstanceOf(ValidationError);
      await expect(
        world.pages.applyTemplate(world.editor, "nu-exista", { templateId: "catalog" }),
      ).rejects.toBeInstanceOf(CmsError);
      expect(await row(world, id)).toEqual(before);
      expect(world.audit.rows).toHaveLength(audits);
    });
  });
});
