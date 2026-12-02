import { getDb } from "@ecom/db";
import { ForbiddenError, ValidationError } from "@ecom/shared";
import { afterAll, describe, expect, it } from "vitest";
import { AuditService } from "../audit/audit-service";
import { createMediaUsageRegistry } from "../catalog/media-usage";
import { DEFAULT_ROLES } from "../rbac/catalog";
import {
  cmsMedia,
  cmsWorld,
  heroBlock,
  makePage,
  roleSubject,
  textBlock,
  uid,
  type CmsWorld,
} from "../test-utils/cms-fixtures";
import { inRolledBackTransaction } from "../test-utils/rollback";
import { CmsError, cmsIssuesOf } from "./errors";
import { PresetService } from "./preset-service";

/**
 * Blocurile salvate (Faza 16b), pe Postgres real, în tranzacție anulată: copie independentă, re-validată la inserare,
 * permisiuni în serviciu, audit doar cu id, tip și nume, fișiere media protejate.
 */
const db = getDb();
afterAll(() => db.$disconnect());

type Context = CmsWorld & { presets: PresetService };

const run = <T>(fn: (context: Context) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => {
    const world = await cmsWorld(tx);
    await tx.blockPreset.deleteMany({});
    return fn({
      ...world,
      presets: new PresetService({ db: tx, audit: new AuditService(world.audit) }),
    });
  });

const text = (html = "<p>Livrăm în toată țara.</p>") => ({ type: "richText", data: { html } });

const save = (c: Context, name: string, block: { type: string; data: unknown } = text()) =>
  c.presets.create(c.editor, { name, block });

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "ok";
  } catch (error) {
    if (error instanceof CmsError || error instanceof ForbiddenError) return error.code;
    if (error instanceof ValidationError) return error.code;
    throw error;
  }
};

describe("salvarea unui bloc", () => {
  it("păstrează o copie curățată, cu autorul, și scrie în audit doar id, tip și nume", async () => {
    await run(async (c) => {
      const { id } = await save(c, "  Livrare  ", text('<p onclick="x()">Secret de pagină</p>'));
      const row = await c.tx.blockPreset.findUniqueOrThrow({ where: { id } });
      expect(row).toMatchObject({ name: "Livrare", type: "richText", authorId: c.editor.userId });
      expect(row.data).toEqual({ html: "<p>Secret de pagină</p>" });
      expect(c.audit.rows).toHaveLength(1);
      expect(c.audit.rows[0]).toMatchObject({
        action: "cms.preset.create",
        entity: "block_preset",
        entityId: id,
        actorId: c.editor.userId,
        after: { type: "richText", name: "Livrare" },
      });
      expect(JSON.stringify(c.audit.rows[0])).not.toContain("Secret");
    });
  });

  it("numele e obligatoriu, de cel mult 80 de caractere și unic pe tip", async () => {
    await run(async (c) => {
      for (const name of ["", "   ", "a".repeat(81)]) {
        const error = await save(c, name).catch((e: unknown) => e);
        expect(
          cmsIssuesOf(error).map((i) => i.path),
          name,
        ).toEqual(["name"]);
      }
      await save(c, "Livrare");
      expect(await codeOf(save(c, "Livrare"))).toBe("CMS_PRESET_NAME_TAKEN");
      expect(await codeOf(save(c, " Livrare "))).toBe("CMS_PRESET_NAME_TAKEN");
      await expect(save(c, "Livrare", heroBlock(null))).resolves.toBeTruthy();
      expect(await c.tx.blockPreset.count()).toBe(2);
    });
  });

  it("un bloc invalid, un tip necunoscut, un link nepermis sau o imagine inexistentă se refuză", async () => {
    await run(async (c) => {
      const cases = [
        { type: "hero", data: { ...heroBlock(null).data, title: "" } },
        { type: "necunoscut", data: {} },
        text('<a href="javascript:x()">x</a>'),
        heroBlock("nu-exista"),
      ];
      for (const block of cases) {
        expect(await codeOf(save(c, `N ${uid()}`, block)), block.type).toBe("VALIDATION_ERROR");
      }
      expect(await c.tx.blockPreset.count()).toBe(0);
      expect(c.audit.rows).toHaveLength(0);
    });
  });
});

describe("inserarea: o copie independentă", () => {
  it("blocul inserat are identificator nou de fiecare dată și aceleași date", async () => {
    await run(async (c) => {
      const { id } = await save(c, "Livrare");
      const first = await c.presets.instantiate(c.editor, id);
      const second = await c.presets.instantiate(c.editor, id);
      expect(first.type).toBe("richText");
      expect(first.data).toEqual({ html: "<p>Livrăm în toată țara.</p>" });
      expect(first.id).not.toBe(second.id);
      expect(first.id).not.toBe(id);
    });
  });

  it("schimbarea copiei nu atinge blocul salvat; ștergerea blocului salvat nu atinge pagina", async () => {
    await run(async (c) => {
      const { id } = await save(c, "Livrare");
      const copy = await c.presets.instantiate(c.editor, id);
      const page = await makePage(c, { blocks: [copy] });
      const other = await makePage(c, { blocks: [await c.presets.instantiate(c.editor, id)] });
      await c.pages.saveDraft(c.editor, page.id, {
        ...page.input,
        blocks: [textBlock("<p>Altceva</p>", copy.id)],
      });
      expect((await c.tx.blockPreset.findUniqueOrThrow({ where: { id } })).data).toEqual({
        html: "<p>Livrăm în toată țara.</p>",
      });
      const untouched = await c.pages.get(c.editor, other.id);
      expect(untouched.blocks[0]?.data).toEqual({ html: "<p>Livrăm în toată țara.</p>" });
      await c.presets.delete(c.editor, id);
      expect(await c.pages.get(c.editor, other.id)).toMatchObject({ blocks: untouched.blocks });
    });
  });

  it("dacă datele salvate nu mai trec schema de azi, inserarea se refuză cu mesaj clar", async () => {
    await run(async (c) => {
      const { id } = await save(c, "Livrare");
      // forma veche a unui bloc, ca după o schimbare de schemă
      await c.tx.blockPreset.update({ where: { id }, data: { data: { html: 5, vechi: true } } });
      const error = await c.presets.instantiate(c.editor, id).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(CmsError);
      expect((error as CmsError).code).toBe("CMS_PRESET_INVALID");
      expect((error as CmsError).message).toContain("Livrare");
      await c.tx.blockPreset.update({ where: { id }, data: { type: "disparut" } });
      expect(await codeOf(c.presets.instantiate(c.editor, id))).toBe("CMS_PRESET_INVALID");
    });
  });

  it("HTML-ul pus direct în bază se curăță și la inserare", async () => {
    await run(async (c) => {
      const { id } = await save(c, "Livrare");
      await c.tx.blockPreset.update({
        where: { id },
        data: { data: { html: "<p>Bun</p><script>rau()</script>" } },
      });
      const copy = await c.presets.instantiate(c.editor, id);
      expect(copy.data).toEqual({ html: "<p>Bun</p>" });
    });
  });
});

describe("redenumire, ștergere, listă", () => {
  it("redenumirea și ștergerea scriu audit cu id, tip și nume", async () => {
    await run(async (c) => {
      const { id } = await save(c, "Vechi");
      await save(c, "Ocupat");
      expect(await codeOf(c.presets.rename(c.editor, id, { name: "Ocupat" }))).toBe(
        "CMS_PRESET_NAME_TAKEN",
      );
      await c.presets.rename(c.editor, id, { name: " Nou " });
      await c.presets.delete(c.editor, id);
      expect(c.audit.rows.slice(2)).toMatchObject([
        {
          action: "cms.preset.rename",
          entityId: id,
          before: { name: "Vechi" },
          after: { type: "richText", name: "Nou" },
        },
        { action: "cms.preset.delete", entityId: id, before: { type: "richText", name: "Nou" } },
      ]);
      expect(await codeOf(c.presets.delete(c.editor, id))).toBe("CMS_PRESET_NOT_FOUND");
      expect(await codeOf(c.presets.instantiate(c.editor, id))).toBe("CMS_PRESET_NOT_FOUND");
    });
  });

  it("lista spune numele, tipul, datele de afișat și autorul, în ordinea numelor", async () => {
    await run(async (c) => {
      await save(c, "Zeta");
      await save(c, "Alfa", heroBlock(null));
      const list = await c.presets.list(c.editor);
      expect(list.map((p) => [p.name, p.type])).toEqual([
        ["Alfa", "hero"],
        ["Zeta", "richText"],
      ]);
      expect(list[0]?.authorName).toBe("Test CMS");
      expect(list[0]?.block?.data).toMatchObject({ title: "Titlu hero" });
    });
  });

  it("un bloc salvat care nu mai trece schema rămâne în listă, marcat ca de neinserat", async () => {
    await run(async (c) => {
      const { id } = await save(c, "Vechi");
      await c.tx.blockPreset.update({ where: { id }, data: { type: "disparut" } });
      expect(await c.presets.list(c.editor)).toMatchObject([{ id, name: "Vechi", block: null }]);
    });
  });
});

describe("permisiuni", () => {
  it("lista cere content.read; salvare, inserare, redenumire și ștergere cer content.write", async () => {
    await run(async (c) => {
      const { id } = await save(c, "Livrare");
      const audits = c.audit.rows.length;
      const writers = ["owner", "admin", "editor"];
      const subjects = [
        ...DEFAULT_ROLES.filter((r) => !writers.includes(r.key)).map((r) => roleSubject(r.key)),
        roleSubject("editor", ["admin.access", "content.read"]),
      ];
      for (const subject of subjects) {
        const reads = subject.permissions.has("content.read");
        expect(await codeOf(c.presets.list(subject))).toBe(reads ? "ok" : "AUTH_FORBIDDEN");
        for (const write of [
          () => c.presets.create(subject, { name: "X", block: text() }),
          () => c.presets.instantiate(subject, id),
          () => c.presets.rename(subject, id, { name: "Y" }),
          () => c.presets.delete(subject, id),
        ]) {
          expect(await codeOf(write())).toBe("AUTH_FORBIDDEN");
        }
      }
      await expect(c.presets.list(null)).rejects.toThrow();
      expect(await c.tx.blockPreset.count()).toBe(1);
      expect(c.audit.rows).toHaveLength(audits);
    });
  });
});

describe("fișierele media din blocurile salvate", () => {
  it("nu se pot șterge cât sunt într-un bloc salvat; refuzul numește blocul; după ștergerea lui, da", async () => {
    await run(async (c) => {
      const media = await cmsMedia(c.tx);
      const { id } = await save(c, "Cu poză", heroBlock(media.id));
      const registry = createMediaUsageRegistry(c.tx);
      expect(registry.names).toContain("block-preset-media");
      expect((await registry.findUsages([media.id])).get(media.id)).toEqual([
        { kind: "block_preset", label: "Bloc salvat: Cu poză", href: "/admin/continut/blocuri" },
      ]);
      expect(await c.tx.blockPresetMedia.findMany({ where: { presetId: id } })).toHaveLength(1);
      await c.presets.delete(c.editor, id);
      expect((await registry.findUsages([media.id])).get(media.id)).toBeUndefined();
    });
  });
});
