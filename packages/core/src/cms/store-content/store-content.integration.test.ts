import { getDb } from "@ecom/db";
import { ForbiddenError, UnauthenticatedError, ValidationError } from "@ecom/shared";
import { afterAll, describe, expect, it } from "vitest";
import { createAdminWrites } from "../../admin/admin-writes";
import { AuditService } from "../../audit/audit-service";
import { BrandingService } from "../../branding/branding-service";
import { createPrismaBrandingStore } from "../../branding/prisma-store";
import { DEFAULT_THEME_CONTENT } from "../../branding/theme-style";
import { createPrismaSettingsStore } from "../../settings/prisma-store";
import { SettingsService } from "../../settings/settings-service";
import { cmsMedia, cmsWorld, roleSubject, type CmsWorld } from "../../test-utils/cms-fixtures";
import { createFakeCache } from "../../test-utils/fake-cache";
import { inRolledBackTransaction, type TestTx } from "../../test-utils/rollback";
import { CmsError } from "../errors";
import { createStoreAppearance } from "./appearance";
import { StoreContentService, type TextRule } from "./service";

/**
 * Ciorna magazinului (texte, meniuri, antet, subsol, logo): nimic public până la publicare, fără suprascrieri pe tăcute,
 * cu permisiune și jurnal la fiecare scriere, și cu revenire la variantele publicate.
 */
const db = getDb();
afterAll(() => db.$disconnect());

/** Reguli de texte de probă: catalogul adevărat e al aplicației. */
const RULES: Record<string, TextRule> = {
  "cart.title": { original: "Coșul tău", vars: [], locked: false },
  "cart.empty": { original: "Coșul e gol", vars: [], locked: false },
  "cart.count#few": { original: "{numar} produse", vars: ["numar"], locked: false },
  "cart.count#one": { original: "un produs", vars: ["numar"], locked: false },
  "legal.withdraw": { original: "Retrageți-vă din contract aici", vars: [], locked: true },
};

async function world(tx: TestTx) {
  const base = await cmsWorld(tx);
  await tx.storeContent.deleteMany({});
  await tx.contentRevision.deleteMany({ where: { scope: "store" } });
  await tx.setting.deleteMany({
    where: { key: { in: ["themeContent.values", "general.storeTagline"] } },
  });
  await tx.branding.deleteMany({});
  const settings = new SettingsService(
    createPrismaSettingsStore(tx as never),
    createFakeCache().cache,
  );
  const branding = new BrandingService(
    createPrismaBrandingStore(tx as never),
    createFakeCache().cache,
  );
  const audit = new AuditService(base.audit);
  const writes = createAdminWrites({
    audit,
    settings,
    branding,
    flags: {} as never,
    integrations: {} as never,
  });
  const store = new StoreContentService({
    db: tx,
    audit,
    menus: base.menus,
    appearance: createStoreAppearance({ settings, writes }),
    textRule: (key) => RULES[key],
    invalidate: (tags) => {
      base.invalidated.push([...tags]);
    },
  });
  const admin = await persisted(tx, roleSubject("admin"));
  return { ...base, settings, branding, writes, store, admin };
}

async function persisted<T extends { userId: string; email: string }>(tx: TestTx, subject: T) {
  await tx.user.create({ data: { id: subject.userId, name: "Test", email: subject.email } });
  return subject;
}

type World = Awaited<ReturnType<typeof world>>;

const run = <T>(fn: (w: World) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => fn(await world(tx)));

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

const messageOf = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
    return "ok";
  } catch (error) {
    return (error as Error).message;
  }
};

const version = async (w: World) => (await w.store.read(w.editor)).version;

const setText = async (w: World, key: string, value: string | null) =>
  w.store.saveText(w.editor, { key, value, version: await version(w) });

const publish = async (w: World, subject = w.editor, overwrite = false) =>
  w.store.publish(subject, { version: await version(w), overwrite });

const menuItem = (label: string, url = "/contact") => ({
  label,
  linkType: "url",
  url,
  openInNewTab: false,
});

const menuLabels = async (w: CmsWorld, key: string) =>
  (await w.menus.list(w.editor)).find((menu) => menu.key === key)?.items.map((item) => item.label);

describe("ciorna de texte", () => {
  it("nu schimbă nimic public până la publicare", async () => {
    await run(async (w) => {
      await setText(w, "cart.title", "Sacoșa ta");
      expect((await w.store.publicTexts()).texts).toEqual({});
      expect((await w.store.read(w.editor)).draft.texts).toEqual({ "cart.title": "Sacoșa ta" });
      expect((await w.store.preview(w.editor)).texts).toEqual({ "cart.title": "Sacoșa ta" });
      await publish(w);
      expect((await w.store.publicTexts()).texts).toEqual({ "cart.title": "Sacoșa ta" });
      expect((await w.store.read(w.editor)).draft.texts).toEqual({});
      expect(w.invalidated.at(-1)).toContain("store-texts");
    });
  });

  it("revine la textul original, iar originalul scris de mână nu rămâne ca schimbare", async () => {
    await run(async (w) => {
      await setText(w, "cart.title", "Sacoșa ta");
      await publish(w);
      await setText(w, "cart.title", null);
      expect((await w.store.preview(w.editor)).texts).toEqual({});
      expect((await w.store.publicTexts()).texts).toEqual({ "cart.title": "Sacoșa ta" });
      await publish(w);
      expect((await w.store.publicTexts()).texts).toEqual({});
      await setText(w, "cart.empty", "Coșul e gol");
      expect((await w.store.read(w.editor)).draft.texts).toEqual({});
    });
  });

  it("păstrează variabila: dacă lipsește sau e alta, spune care", async () => {
    await run(async (w) => {
      expect(await messageOf(setText(w, "cart.count#few", "multe produse"))).toContain("{numar}");
      expect(await messageOf(setText(w, "cart.count#few", "{numar} din {total}"))).toContain(
        "{total}",
      );
      expect(await messageOf(setText(w, "cart.title", "Coș {numar}"))).toContain("{numar}");
      // forma fără număr în original nu îl cere, dar îl poate folosi
      await setText(w, "cart.count#one", "un singur lucru");
      await setText(w, "cart.count#one", "{numar} lucru");
      await setText(w, "cart.count#few", "Ai {numar} lucruri");
    });
  });

  it("refuză textele cerute de lege, golirea, textele prea lungi și cheile necunoscute", async () => {
    await run(async (w) => {
      expect(await codeOf(setText(w, "legal.withdraw", "Altceva"))).toBe("VALIDATION_ERROR");
      expect(await codeOf(setText(w, "cart.title", "   "))).toBe("VALIDATION_ERROR");
      expect(await codeOf(setText(w, "cart.title", "\u200B\u200C"))).toBe("VALIDATION_ERROR");
      expect(await codeOf(setText(w, "cart.title", "x".repeat(2001)))).toBe("VALIDATION_ERROR");
      expect(await codeOf(setText(w, "nu.exista", "x"))).toBe("VALIDATION_ERROR");
      expect((await w.store.read(w.editor)).draft.texts).toEqual({});
      expect(w.audit.rows).toEqual([]);
    });
  });

  it("păstrează codul HTML ca text simplu, fără semnele invizibile ale previzualizării", async () => {
    await run(async (w) => {
      await setText(w, "cart.title", " \u2063\u200B\u2064<script>alert(1)</script> ");
      expect((await w.store.read(w.editor)).draft.texts["cart.title"]).toBe(
        "<script>alert(1)</script>",
      );
    });
  });
});

describe("meniurile din ciornă", () => {
  it("se văd doar după publicare, prin același serviciu ca ecranul «Meniuri»", async () => {
    await run(async (w) => {
      await w.menus.save(w.editor, "footer-info", [menuItem("Înainte")]);
      await w.store.saveMenu(w.editor, {
        key: "footer-info",
        items: [menuItem("După"), { ...menuItem("Ascuns"), hidden: true }],
        version: await version(w),
      });
      expect(await menuLabels(w, "footer-info")).toEqual(["Înainte"]);
      await publish(w);
      expect(await menuLabels(w, "footer-info")).toEqual(["După", "Ascuns"]);
      expect(w.audit.rows.map((row) => row.action)).toContain("cms.menu.update");
    });
  });

  it("un meniu schimbat între timp din «Meniuri» nu se suprascrie pe tăcute", async () => {
    await run(async (w) => {
      await w.menus.save(w.editor, "footer-info", [menuItem("Înainte")]);
      await w.store.saveMenu(w.editor, {
        key: "footer-info",
        items: [menuItem("Din editor")],
        version: await version(w),
      });
      await w.menus.save(w.editor, "footer-info", [menuItem("Din ecranul Meniuri")]);
      expect((await w.store.read(w.editor)).conflicts).toEqual(["menu:footer-info"]);
      expect(await codeOf(publish(w))).toBe("CMS_DRAFT_CONFLICT");
      expect(await menuLabels(w, "footer-info")).toEqual(["Din ecranul Meniuri"]);
      await publish(w, w.editor, true);
      expect(await menuLabels(w, "footer-info")).toEqual(["Din editor"]);
    });
  });

  it("refuză un element fără etichetă și o țintă care nu există, fără nicio publicare", async () => {
    await run(async (w) => {
      expect(
        await codeOf(
          w.store.saveMenu(w.editor, {
            key: "footer-info",
            items: [menuItem("  ")],
            version: 0,
          }),
        ),
      ).toBe("VALIDATION_ERROR");
      expect(
        await codeOf(
          w.store.saveMenu(w.editor, {
            key: "footer-info",
            items: [{ label: "X", linkType: "page", targetId: "nimic", openInNewTab: false }],
            version: 0,
          }),
        ),
      ).toBe("VALIDATION_ERROR");
    });
  });
});

describe("antetul, subsolul și logo-ul", () => {
  const chrome = async (w: World) => (await w.settings.getGroup("themeContent")).values;

  it("cer și permisiunea de setări, ca în ecranul «Aspect»", async () => {
    await run(async (w) => {
      const save = async (subject: typeof w.editor) =>
        w.store.saveChrome(subject, {
          field: "footerNavTitle",
          value: "Coloana mea",
          version: await version(w),
        });
      expect(await codeOf(save(w.editor))).toBe("AUTH_FORBIDDEN");
      await save(w.admin);
      expect((await chrome(w)).footerNavTitle).toBe(DEFAULT_THEME_CONTENT.footerNavTitle);
      expect(await codeOf(publish(w, w.editor))).toBe("AUTH_FORBIDDEN");
      expect((await chrome(w)).footerNavTitle).toBe(DEFAULT_THEME_CONTENT.footerNavTitle);
      await publish(w, w.admin);
      expect((await chrome(w)).footerNavTitle).toBe("Coloana mea");
    });
  });

  it("publicarea scrie setările temei și sloganul, cu jurnal; câmpurile neschimbate rămân", async () => {
    await run(async (w) => {
      const logo = await cmsMedia(w.tx);
      const actor = { id: w.admin.userId, label: w.admin.email };
      await w.writes.updateSetting(
        { key: "themeContent.values", value: { ...DEFAULT_THEME_CONTENT, footerIntro: "Intro" } },
        actor,
      );
      for (const [field, value] of [
        ["logoMediaId", logo.id],
        ["headerCtaLabel", "Cere ofertă"],
        ["headerCtaHref", "/contact"],
        ["tagline", "Slogan nou"],
      ] as const) {
        await w.store.saveChrome(w.admin, { field, value, version: await version(w) });
      }
      expect((await w.store.publicTexts()).logoMediaId).toBeNull();
      await publish(w, w.admin);
      expect(await chrome(w)).toMatchObject({
        logoMediaId: logo.id,
        headerCtaLabel: "Cere ofertă",
        headerCtaHref: "/contact",
        footerIntro: "Intro",
      });
      expect((await w.settings.getGroup("general")).storeTagline).toBe("Slogan nou");
      expect((await w.store.publicTexts()).logoMediaId).toBe(logo.id);
      expect(w.audit.rows.map((row) => row.action)).toEqual(
        expect.arrayContaining(["settings.update", "cms.store.publish", "cms.store.draft.save"]),
      );
    });
  });

  it("logo-ul deja pus din «Aspect», ales în editor, ajunge și la tema de bază", async () => {
    await run(async (w) => {
      const logo = await cmsMedia(w.tx);
      await w.writes.updateSetting(
        { key: "themeContent.values", value: { ...DEFAULT_THEME_CONTENT, logoMediaId: logo.id } },
        { id: w.admin.userId, label: w.admin.email },
      );
      const save = async () =>
        w.store.saveChrome(w.admin, {
          field: "logoMediaId",
          value: logo.id,
          version: await version(w),
        });
      await save();
      expect((await w.store.read(w.editor)).changes).toEqual(["chrome:logoMediaId"]);
      await publish(w, w.admin);
      expect((await w.store.publicTexts()).logoMediaId).toBe(logo.id);
      // a doua oară nu mai e nimic de schimbat
      await save();
      expect((await w.store.read(w.editor)).changes).toEqual([]);
    });
  });

  it("un câmp schimbat între timp din «Aspect» nu se suprascrie pe tăcute; celelalte nu contează", async () => {
    await run(async (w) => {
      const actor = { id: w.admin.userId, label: w.admin.email };
      const aspect = (patch: Record<string, string>) =>
        w.writes.updateSetting(
          { key: "themeContent.values", value: { ...DEFAULT_THEME_CONTENT, ...patch } },
          actor,
        );
      await w.store.saveChrome(w.admin, {
        field: "footerIntro",
        value: "Din editor",
        version: await version(w),
      });
      await aspect({ footerNavTitle: "Altă coloană" });
      expect((await w.store.read(w.admin)).conflicts).toEqual([]);
      await aspect({ footerIntro: "Din Aspect" });
      expect((await w.store.read(w.admin)).conflicts).toEqual(["chrome:footerIntro"]);
      expect(await codeOf(publish(w, w.admin))).toBe("CMS_DRAFT_CONFLICT");
      expect((await chrome(w)).footerIntro).toBe("Din Aspect");
      // renunțarea la partea în conflict lasă valoarea din «Aspect»
      await w.store.revert(w.admin, { part: "chrome:footerIntro", version: await version(w) });
      expect((await w.store.read(w.admin)).draft.chrome).toEqual({});
    });
  });

  it("refuză o legătură periculoasă, un text prea lung și o fotografie inexistentă", async () => {
    await run(async (w) => {
      const save = (field: "headerCtaHref" | "footerNavTitle" | "logoMediaId", value: string) =>
        codeOf(w.store.saveChrome(w.admin, { field, value, version: 0 }));
      expect(await save("headerCtaHref", "javascript:alert(1)")).toBe("VALIDATION_ERROR");
      expect(await save("footerNavTitle", "x".repeat(41))).toBe("VALIDATION_ERROR");
      expect(await save("logoMediaId", "nu-exista")).toBe("VALIDATION_ERROR");
    });
  });
});

describe("ciorna comună", () => {
  it("o salvare cu o versiune veche se refuză, fără nicio scriere", async () => {
    await run(async (w) => {
      const first = await version(w);
      await w.store.saveText(w.editor, { key: "cart.title", value: "Unu", version: first });
      const audits = w.audit.rows.length;
      expect(
        await codeOf(
          w.store.saveText(w.editor, { key: "cart.title", value: "Doi", version: first }),
        ),
      ).toBe("CMS_DRAFT_CONFLICT");
      expect(await codeOf(w.store.publish(w.editor, { version: first }))).toBe(
        "CMS_DRAFT_CONFLICT",
      );
      expect((await w.store.read(w.editor)).draft.texts["cart.title"]).toBe("Unu");
      expect(w.audit.rows.length).toBe(audits);
    });
  });

  it("renunțarea golește ciorna și lasă publicul neschimbat", async () => {
    await run(async (w) => {
      await setText(w, "cart.title", "Unu");
      await publish(w);
      await setText(w, "cart.title", "Doi");
      await w.store.discard(w.editor, { version: await version(w) });
      expect((await w.store.read(w.editor)).draft.texts).toEqual({});
      expect((await w.store.publicTexts()).texts).toEqual({ "cart.title": "Unu" });
    });
  });

  it("fără permisiune nu se citește și nu se scrie nimic", async () => {
    await run(async (w) => {
      const none = roleSubject("client", []);
      const reader = roleSubject("citire", ["content.read"]);
      expect(await codeOf(w.store.read(none))).toBe("AUTH_FORBIDDEN");
      expect(await codeOf(w.store.read(null))).toBe("AUTH_UNAUTHENTICATED");
      expect(await codeOf(w.store.preview(none))).toBe("AUTH_FORBIDDEN");
      expect(await codeOf(w.store.history(none))).toBe("AUTH_FORBIDDEN");
      for (const write of [
        () => w.store.saveText(reader, { key: "cart.title", value: "x", version: 0 }),
        () => w.store.saveMenu(reader, { key: "footer-info", items: [], version: 0 }),
        () => w.store.saveChrome(reader, { field: "tagline", value: "x", version: 0 }),
        () => w.store.revert(reader, { part: "text:cart.title", version: 0 }),
        () => w.store.discard(reader, { version: 0 }),
        () => w.store.publish(reader, { version: 0 }),
        () => w.store.restore(reader, { number: 1, version: 0 }),
      ]) {
        expect(await codeOf(write())).toBe("AUTH_FORBIDDEN");
      }
      expect(await w.tx.storeContent.count()).toBe(0);
      expect(w.audit.rows).toEqual([]);
    });
  });
});

describe("variantele publicate", () => {
  it("revenirea pune varianta aleasă în ciornă; publicul se schimbă abia la publicare", async () => {
    await run(async (w) => {
      await w.menus.save(w.editor, "footer-info", [menuItem("Original")]);
      await setText(w, "cart.title", "Unu");
      await w.store.saveMenu(w.editor, {
        key: "footer-info",
        items: [menuItem("Meniu unu")],
        version: await version(w),
      });
      await publish(w);
      await setText(w, "cart.title", "Doi");
      await setText(w, "cart.empty", "Nimic aici");
      await publish(w);

      const history = await w.store.history(w.editor);
      // starea dinaintea primei publicări, apoi cele două publicări (cele mai noi întâi)
      expect(history).toHaveLength(3);
      const original = history.at(-1)!;
      await w.store.restore(w.editor, { number: original.number, version: await version(w) });
      expect((await w.store.publicTexts()).texts).toEqual({
        "cart.title": "Doi",
        "cart.empty": "Nimic aici",
      });
      expect((await w.store.preview(w.editor)).texts).toEqual({});
      await publish(w);
      expect((await w.store.publicTexts()).texts).toEqual({});
      expect(await menuLabels(w, "footer-info")).toEqual(["Original"]);
      expect(w.audit.rows.map((row) => row.action)).toContain("cms.store.restore");
    });
  });

  it("păstrează ultimele 20 și spune când o variantă nu există", async () => {
    await run(async (w) => {
      for (let index = 1; index <= 22; index += 1) {
        await setText(w, "cart.title", `Varianta ${index}`);
        await publish(w);
      }
      expect(await w.store.history(w.editor)).toHaveLength(20);
      expect(
        await codeOf(w.store.restore(w.editor, { number: -1, version: await version(w) })),
      ).toBe("CMS_REVISION_NOT_FOUND");
    });
  }, 60_000);

  it("publicarea fără nimic în ciornă nu scrie nimic", async () => {
    await run(async (w) => {
      expect(await publish(w)).toEqual({ published: [] });
      expect(await w.store.history(w.editor)).toEqual([]);
      expect(w.audit.rows).toEqual([]);
    });
  });
});

describe("constrângerile tabelei", () => {
  const insert = (tx: TestTx, key: string, texts: string, draft: string | null, extra = "") =>
    tx.$executeRawUnsafe(
      `INSERT INTO store_content (key, texts, draft${extra ? ', "logoMediaId", version' : ""})
       VALUES ('${key}', '${texts}'::jsonb, ${draft === null ? "NULL" : `'${draft}'::jsonb`}${extra})`,
    );

  const refused = (write: (tx: TestTx) => Promise<unknown>) =>
    expect(
      inRolledBackTransaction(db, async (tx) => {
        await tx.storeContent.deleteMany({});
        await write(tx);
      }),
    ).rejects.toThrow(/store_content_/);

  it("un singur rând, texte și ciornă ca obiecte, versiune fără minus, logo scurt", async () => {
    await refused((tx) => insert(tx, "altul", "{}", null));
    await refused((tx) => insert(tx, "default", "[]", null));
    await refused((tx) => insert(tx, "default", "{}", "3"));
    await refused((tx) => insert(tx, "default", "{}", "null"));
    await refused((tx) => insert(tx, "default", "{}", null, ", NULL, -1"));
    await refused((tx) => insert(tx, "default", "{}", null, `, '${"x".repeat(41)}', 0`));
    await refused((tx) => insert(tx, "default", "{}", null, ", '', 0"));
    await inRolledBackTransaction(db, async (tx) => {
      await tx.storeContent.deleteMany({});
      await insert(tx, "default", "{}", null, ", NULL, 0");
    });
  });
});
