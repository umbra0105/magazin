import { getDb } from "@ecom/db";
import { ForbiddenError, UnauthenticatedError, ValidationError } from "@ecom/shared";
import { afterAll, describe, expect, it } from "vitest";
import { DEFAULT_ROLES } from "../rbac/catalog";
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
import { inRolledBackTransaction } from "../test-utils/rollback";
import { CMS_TAG } from "./constants";
import { cmsIssuesOf, CmsError } from "./errors";

/**
 * Serviciul paginilor pe Postgres real, în tranzacție anulată: permisiuni pe server, ciorna separată de varianta publicată,
 * adrese rezervate și duplicate, pagina de start protejată, fișiere media, sanitizare și jurnal de audit fără conținut.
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

const links = async (world: CmsWorld, pageId: string): Promise<string[]> =>
  (await world.tx.pageMedia.findMany({ where: { pageId } })).map((row) => row.mediaId).sort();

describe("permisiuni (matricea rolurilor)", () => {
  const writers = ["owner", "admin", "editor"];

  it("citirea cere content.read, orice scriere cere content.write; un refuz nu modifică nimic", async () => {
    await run(async (world) => {
      const { id } = await makePage(world);
      const before = await world.tx.page.findUniqueOrThrow({ where: { id } });
      const rows = world.audit.rows.length;
      for (const role of DEFAULT_ROLES) {
        const subject = roleSubject(role.key);
        const allowed = writers.includes(role.key);
        const read = allowed ? "ok" : "AUTH_FORBIDDEN";
        expect(await codeOf(world.pages.list(subject)), `${role.key} list`).toBe(read);
        expect(await codeOf(world.pages.get(subject, id)), `${role.key} get`).toBe(read);
        if (allowed) continue;
        for (const [name, action] of writes(world, subject, id)) {
          expect(await codeOf(action()), `${role.key} ${name}`).toBe("AUTH_FORBIDDEN");
        }
      }
      expect(await world.tx.page.findUniqueOrThrow({ where: { id } })).toEqual(before);
      expect(world.audit.rows).toHaveLength(rows);
    });
  });

  it("cine are doar content.read vede, dar nu scrie nimic; fără utilizator, nimic", async () => {
    await run(async (world) => {
      const { id } = await makePage(world);
      const viewer = roleSubject("editor", ["admin.access", "content.read"]);
      expect(await codeOf(world.pages.list(viewer))).toBe("ok");
      for (const [name, action] of writes(world, viewer, id)) {
        expect(await codeOf(action()), name).toBe("AUTH_FORBIDDEN");
      }
      expect(await codeOf(world.pages.editorOptions(viewer))).toBe("ok");
      expect(await codeOf(world.pages.editorOptions(roleSubject("support")))).toBe(
        "AUTH_FORBIDDEN",
      );
      expect(await codeOf(world.pages.list(null))).toBe("AUTH_UNAUTHENTICATED");
      for (const [name, action] of writes(world, null, id)) {
        expect(await codeOf(action()), name).toBe("AUTH_UNAUTHENTICATED");
      }
    });
  });

  function writes(
    world: CmsWorld,
    subject: PermissionSubject | null,
    id: string,
  ): [string, () => Promise<unknown>][] {
    return [
      ["create", () => world.pages.create(subject, { title: "x", slug: `x-${uid()}` })],
      ["saveDraft", () => world.pages.saveDraft(subject, id, pageInput())],
      ["publish", () => world.pages.publish(subject, id)],
      ["unpublish", () => world.pages.unpublish(subject, id)],
      ["delete", () => world.pages.delete(subject, id)],
      ["createHome", () => world.pages.createHome(subject)],
    ];
  }
});

describe("ciorna și varianta publicată sunt separate", () => {
  it("o pagină nouă e ciornă: publicul nu o vede în nicio formă", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world, {}, { publish: false });
      expect(await world.reader.getPublishedPage(input.slug)).toBeNull();
      const row = await world.tx.page.findUniqueOrThrow({ where: { id } });
      expect(row).toMatchObject({
        status: "draft",
        publishedContent: null,
        publishedSlug: null,
        publishedTitle: null,
      });
    });
  });

  it("după publicare, o modificare a ciornei (titlu, adresă, SEO, blocuri) nu schimbă ce vede publicul până la «Publică»", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world, {
        title: "Vechi",
        blocks: [textBlock("<p>vechi</p>")],
      });
      const changed = pageInput({
        title: "Nou",
        slug: `nou-${uid()}`,
        seoTitle: "SEO nou",
        seoDescription: "descriere nouă",
        noindex: true,
        blocks: [textBlock("<p>nou</p>")],
      });
      await world.pages.saveDraft(world.editor, id, changed);
      const live = await world.reader.getPublishedPage(input.slug);
      expect(live).toMatchObject({
        title: "Vechi",
        seoTitle: null,
        seoDescription: null,
        noindex: false,
      });
      expect(JSON.stringify(live)).toContain("vechi");
      expect(JSON.stringify(live)).not.toMatch(/Nou|nou/);
      expect(await world.reader.getPublishedPage(changed.slug)).toBeNull();
      expect((await world.pages.get(world.editor, id)).hasUnpublishedChanges).toBe(true);

      await world.pages.publish(world.editor, id);
      expect(await world.reader.getPublishedPage(input.slug)).toBeNull();
      expect(await world.reader.getPublishedPage(changed.slug)).toMatchObject({
        title: "Nou",
        noindex: true,
      });
      expect((await world.pages.get(world.editor, id)).hasUnpublishedChanges).toBe(false);
    });
  });

  it("retragerea scoate tot ce era publicat, din bază și din vitrină", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world);
      await world.pages.unpublish(world.editor, id);
      expect(await world.reader.getPublishedPage(input.slug)).toBeNull();
      expect(await world.reader.listSitemapPages()).not.toContainEqual(
        expect.objectContaining({ slug: input.slug }),
      );
      const row = await world.tx.page.findUniqueOrThrow({ where: { id } });
      expect(row).toMatchObject({
        status: "draft",
        publishedContent: null,
        publishedTitle: null,
        publishedSlug: null,
        publishedAt: null,
      });
      // ciorna rămâne
      expect((await world.pages.get(world.editor, id)).blocks).toHaveLength(1);
    });
  });

  it("publicarea, retragerea și ștergerea invalidează cache-ul; salvarea ciornei nu", async () => {
    await run(async (world) => {
      const { id } = await makePage(world, {}, { publish: false });
      expect(world.invalidated).toEqual([]);
      await world.pages.publish(world.editor, id);
      await world.pages.unpublish(world.editor, id);
      await world.pages.delete(world.editor, id);
      expect(world.invalidated).toEqual([[CMS_TAG], [CMS_TAG], [CMS_TAG]]);
    });
  });

  it("o invalidare care eșuează nu anulează scrierea", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world, {}, { publish: false });
      const { PageService } = await import("./page-service");
      const { AuditService } = await import("../audit/audit-service");
      const pages = new PageService({
        identity: async () => CMS_TEST_IDENTITY,
        db: world.tx,
        audit: new AuditService(world.audit),
        invalidate: () => {
          throw new Error("redis indisponibil");
        },
      });
      await pages.publish(world.editor, id);
      expect(await world.reader.getPublishedPage(input.slug)).not.toBeNull();
    });
  });
});

describe("adresele", () => {
  it("o adresă rezervată sau greșită se refuză la creare și la salvare, fără nicio scriere", async () => {
    await run(async (world) => {
      const { id } = await makePage(world, {}, { publish: false });
      const count = await world.tx.page.count();
      expect(await codeOf(world.pages.create(world.editor, { title: "x", slug: "cos" }))).toBe(
        "CMS_SLUG_RESERVED",
      );
      expect(await codeOf(world.pages.create(world.editor, { title: "x", slug: "Cos!" }))).toBe(
        "CMS_SLUG_INVALID",
      );
      expect(
        await codeOf(world.pages.saveDraft(world.editor, id, pageInput({ slug: "admin" }))),
      ).toBe("CMS_SLUG_RESERVED");
      expect(await world.tx.page.count()).toBe(count);
    });
  });

  it("o adresă folosită de altă pagină (în ciornă sau publicată) se refuză", async () => {
    await run(async (world) => {
      const first = await makePage(world);
      expect(
        await codeOf(world.pages.create(world.editor, { title: "x", slug: first.input.slug })),
      ).toBe("CMS_SLUG_TAKEN");
      // prima își schimbă adresa doar în ciornă: cea veche e încă publică, deci tot ocupată
      const moved = pageInput();
      await world.pages.saveDraft(world.editor, first.id, moved);
      expect(
        await codeOf(world.pages.create(world.editor, { title: "x", slug: first.input.slug })),
      ).toBe("CMS_SLUG_TAKEN");
      expect(await codeOf(world.pages.create(world.editor, { title: "x", slug: moved.slug }))).toBe(
        "CMS_SLUG_TAKEN",
      );
    });
  });

  it("titlul e obligatoriu; SEO gol se salvează ca lipsă; erorile ajung la câmp", async () => {
    await run(async (world) => {
      const { id } = await makePage(world, {}, { publish: false });
      const error = await world.pages
        .saveDraft(world.editor, id, pageInput({ title: "  ", seoDescription: "a".repeat(501) }))
        .catch((e: unknown) => e);
      expect(
        cmsIssuesOf(error)
          .map((i) => i.path)
          .sort(),
      ).toEqual(["seoDescription", "title"]);
      await world.pages.saveDraft(world.editor, id, pageInput({ seoTitle: "  " }));
      expect((await world.tx.page.findUniqueOrThrow({ where: { id } })).seoTitle).toBeNull();
    });
  });
});

describe("pagina de start", () => {
  it("se creează publicată cu compoziția implicită, o singură dată", async () => {
    await run(async (world) => {
      expect(await world.reader.getPublishedHome()).toBeNull();
      const home = await world.pages.createHome(world.editor);
      expect((await world.pages.createHome(world.editor)).id).toBe(home.id);
      expect(await world.tx.page.count({ where: { key: "home" } })).toBe(1);
      expect((await world.reader.getPublishedHome())?.blocks.map((b) => b.type)).toEqual([
        "hero",
        "benefitsBar",
        "featuredCategories",
        "products",
        "brands",
      ]);
      expect((await world.pages.list(world.editor))[0]).toMatchObject({ key: "home", slug: null });
    });
  });

  it("nu se șterge și nu se retrage; nu primește adresă", async () => {
    await run(async (world) => {
      const home = await world.pages.createHome(world.editor);
      expect(await codeOf(world.pages.delete(world.editor, home.id))).toBe("CMS_HOME_PROTECTED");
      expect(await codeOf(world.pages.unpublish(world.editor, home.id))).toBe("CMS_HOME_PROTECTED");
      await world.pages.saveDraft(
        world.editor,
        home.id,
        pageInput({ slug: "acasa", title: "Start" }),
      );
      await world.pages.publish(world.editor, home.id);
      const row = await world.tx.page.findUniqueOrThrow({ where: { id: home.id } });
      expect(row).toMatchObject({
        slug: null,
        publishedSlug: null,
        status: "published",
        title: "Start",
      });
    });
  });
});

describe("fișierele media ale paginii", () => {
  it("legăturile sunt reuniunea ciornei și a variantei publicate, ținută la zi la fiecare scriere", async () => {
    await run(async (world) => {
      const a = (await cmsMedia(world.tx)).id;
      const b = (await cmsMedia(world.tx)).id;
      const { id, input } = await makePage(world, { blocks: [heroBlock(a)] });
      expect(await links(world, id)).toEqual([a]);
      await world.pages.saveDraft(world.editor, id, { ...input, blocks: [heroBlock(b)] });
      expect(await links(world, id)).toEqual([a, b].sort());
      await world.pages.publish(world.editor, id);
      expect(await links(world, id)).toEqual([b]);
      await world.pages.saveDraft(world.editor, id, { ...input, blocks: [heroBlock(null)] });
      expect(await links(world, id)).toEqual([b]);
      await world.pages.unpublish(world.editor, id);
      expect(await links(world, id)).toEqual([]);
    });
  });

  it("un fișier inexistent, care nu e imagine sau a eșuat se refuză, cu mesaj la bloc", async () => {
    await run(async (world) => {
      const pdf = (await cmsMedia(world.tx, { mime: "application/pdf" })).id;
      const failed = (await cmsMedia(world.tx, { status: "failed" })).id;
      const { id } = await makePage(world, {}, { publish: false });
      for (const mediaId of ["nuexista00000", pdf, failed]) {
        const error = await world.pages
          .saveDraft(world.editor, id, pageInput({ blocks: [heroBlock(mediaId)] }))
          .catch((e: unknown) => e);
        expect(
          cmsIssuesOf(error).map((i) => i.path),
          mediaId,
        ).toEqual(["blocks.0.data.image"]);
      }
      expect(await links(world, id)).toEqual([]);
    });
  });

  it("ștergerea paginii eliberează fișierele", async () => {
    await run(async (world) => {
      const a = (await cmsMedia(world.tx)).id;
      const { id } = await makePage(world, { blocks: [heroBlock(a)] });
      await world.pages.delete(world.editor, id);
      expect(await world.tx.pageMedia.count({ where: { mediaId: a } })).toBe(0);
    });
  });
});

describe("sanitizare și conținut stricat în bază", () => {
  const hostile = "<p>ok</p><script>alert(1)</script><img src=x onerror=alert(1)>";

  it("HTML-ul ostil nu ajunge în bază, nici în ciornă, nici în varianta publicată", async () => {
    await run(async (world) => {
      const { id } = await makePage(world, { blocks: [textBlock(hostile)] });
      const row = await world.tx.page.findUniqueOrThrow({ where: { id } });
      for (const stored of [row.draftContent, row.publishedContent]) {
        expect(JSON.stringify(stored)).not.toMatch(/script|javascript|onerror|<img/i);
      }
    });
  });

  it("publicarea re-validează ciorna: ce s-a scris direct în bază se curăță", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world, {}, { publish: false });
      await world.tx.page.update({ where: { id }, data: { draftContent: [textBlock(hostile)] } });
      await world.pages.publish(world.editor, id);
      const row = await world.tx.page.findUniqueOrThrow({ where: { id } });
      expect(JSON.stringify(row.publishedContent)).not.toMatch(/script|javascript|onerror|<img/i);
      expect(await world.reader.getPublishedPage(input.slug)).not.toBeNull();
    });
  });

  it("un bloc stricat în varianta publicată se sare; restul paginii se citește", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world);
      await world.tx.page.update({
        where: { id },
        data: {
          publishedContent: [
            { id: "x00001", type: "necunoscut", data: {} },
            textBlock("<p>rămâne</p>"),
          ],
        },
      });
      const live = await world.reader.getPublishedPage(input.slug);
      expect(live?.blocks.map((b) => b.type)).toEqual(["richText"]);
      expect((await world.pages.get(world.editor, id)).skipped).toEqual([]);
    });
  });
});

describe("legăturile din «Text liber»", () => {
  it("o legătură în afară de https sau cale internă refuză salvarea și publicarea, fără nicio scriere", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world, {}, { publish: false });
      const before = await world.tx.page.findUniqueOrThrow({ where: { id } });
      const rows = world.audit.rows.length;
      for (const href of ["mailto:a@exemplu.test", "javascript:alert(1)", "http://exemplu.test"]) {
        const bad = { ...input, blocks: [textBlock(`<p><a href="${href}">x</a></p>`)] };
        expect(await codeOf(world.pages.saveDraft(world.editor, id, bad)), href).toBe(
          "VALIDATION_ERROR",
        );
      }
      expect(await world.tx.page.findUniqueOrThrow({ where: { id } })).toEqual(before);
      await world.tx.page.update({
        where: { id },
        data: { draftContent: [textBlock('<p><a href="javascript:alert(1)">x</a></p>')] },
      });
      expect(await codeOf(world.pages.publish(world.editor, id))).toBe("VALIDATION_ERROR");
      expect(await world.reader.getPublishedPage(input.slug)).toBeNull();
      expect(world.audit.rows).toHaveLength(rows);
    });
  });
});

describe("jurnalul de audit", () => {
  const SECRET = "continut-care-nu-ajunge-in-jurnal";

  it("fiecare scriere are acțiunea ei, cu id, tipuri de blocuri și numere, fără conținut", async () => {
    await run(async (world) => {
      const media = (await cmsMedia(world.tx)).id;
      const { id } = await makePage(world, {
        title: SECRET,
        seoDescription: SECRET,
        blocks: [heroBlock(media, SECRET), textBlock(`<p>${SECRET}</p>`)],
      });
      await world.pages.unpublish(world.editor, id);
      await world.pages.delete(world.editor, id);
      const rows = world.audit.rows.filter((row) => row.entityId === id);
      expect(rows.map((row) => row.action)).toEqual([
        "cms.page.create",
        "cms.page.update",
        "cms.page.publish",
        "cms.page.unpublish",
        "cms.page.delete",
      ]);
      for (const row of rows) {
        expect(row).toMatchObject({ entity: "page", actorId: world.editor.userId });
      }
      expect(rows[2]?.after).toMatchObject({
        status: "published",
        blockTypes: ["hero", "richText"],
        blockCount: 2,
        mediaCount: 1,
      });
      expect(JSON.stringify(rows)).not.toContain(SECRET);
    });
  });

  it("o salvare fără nicio schimbare nu scrie nimic", async () => {
    await run(async (world) => {
      const { id, input } = await makePage(world, {}, { publish: false });
      const rows = world.audit.rows.length;
      await world.pages.saveDraft(world.editor, id, input);
      expect(world.audit.rows).toHaveLength(rows);
    });
  });
});
