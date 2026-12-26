import { getDb, type PrismaClient } from "@ecom/db";
import { ForbiddenError } from "@ecom/shared";
import { afterAll, describe, expect, it } from "vitest";
import { createAdminWrites } from "../admin/admin-writes";
import { AuditService } from "../audit/audit-service";
import { createPrismaBrandingStore } from "../branding/prisma-store";
import { BrandingService } from "../branding/branding-service";
import { configFromPreset } from "../branding/presets";
import { HOME_PAGE_KEY } from "../cms/constants";
import { INSTALLER_SUBJECT } from "../install/installer";
import { createPrismaFeatureFlagStore } from "../features/prisma-store";
import { FeatureFlagService } from "../features/feature-flag-service";
import { createPrismaIntegrationStore } from "../integrations/prisma-store";
import { IntegrationService } from "../integrations/integration-service";
import { createPrismaSettingsStore } from "../settings/prisma-store";
import { SettingsService } from "../settings/settings-service";
import { createFakeCache } from "../test-utils/fake-cache";
import { cmsWorld, roleSubject, uid, type CmsWorld } from "../test-utils/cms-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { KITS, findKitTexts } from "./registry";
import { KitService } from "./kit-service";

/**
 * Aplicarea unui kit pe Postgres real, în tranzacție anulată: permisiuni pe server, conținut scris ca ciornă, nimic publicat
 * suprascris fără acord, revenirea la aspectul dinainte și jurnalul de audit.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const KIT = KITS[0]!;
const TEXTS = findKitTexts("pool-sauna")!;
const APP_KEY = Buffer.alloc(32, 7).toString("base64");

interface World extends CmsWorld {
  owner: ReturnType<typeof roleSubject>;
  settings: SettingsService;
  branding: BrandingService;
  kits: KitService;
}

async function world(tx: TestTx): Promise<World> {
  const cms = await cmsWorld(tx);
  // baza seed-uită sau doar migrată: pornim de la aceeași stare
  await tx.page.deleteMany({
    where: { OR: [{ slug: { in: TEXTS.pages.map((p) => p.slug) } }, { key: HOME_PAGE_KEY }] },
  });
  await tx.setting.deleteMany({ where: { group: "kit" } });
  await tx.branding.deleteMany({});
  const client = tx as unknown as PrismaClient;
  const cache = createFakeCache().cache;
  const audit = new AuditService(cms.audit);
  const settings = new SettingsService(createPrismaSettingsStore(client), cache);
  const branding = new BrandingService(createPrismaBrandingStore(client), cache);
  const writes = createAdminWrites({
    audit,
    settings,
    flags: new FeatureFlagService(createPrismaFeatureFlagStore(client), cache),
    branding,
    integrations: new IntegrationService(createPrismaIntegrationStore(client), APP_KEY),
  });
  const owner = roleSubject("owner");
  await tx.user.create({ data: { id: owner.userId, name: "Owner", email: owner.email } });
  return {
    ...cms,
    owner,
    settings,
    branding,
    kits: new KitService({
      db: tx,
      audit,
      pages: cms.pages,
      menus: cms.menus,
      settings,
      branding,
      writes,
    }),
  };
}

const run = <T>(fn: (w: World) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => fn(await world(tx)));

const options = {
  kitId: KIT.id,
  textsId: TEXTS.id,
  rewriteHome: true,
  publishHome: false,
  replaceMenu: false,
};

const pageBySlug = (w: World, slug: string) => w.tx.page.findUnique({ where: { slug } });
const home = (w: World) => w.tx.page.findUniqueOrThrow({ where: { key: HOME_PAGE_KEY } });
const types = (content: unknown) => (content as { type: string }[]).map((block) => block.type);
const header = async (w: World) =>
  (await w.menus.list(w.owner)).find((menu) => menu.key === "header-extra")!.items;
const rows = (w: World, action: string) => w.audit.rows.filter((row) => row.action === action);

describe("permisiuni", () => {
  it("cine nu poate scrie setări nu aplică și nu dezactivează kitul; nu se schimbă nimic", async () => {
    await run(async (w) => {
      await expect(w.kits.apply(w.editor, options)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(w.kits.deactivate(w.editor)).rejects.toBeInstanceOf(ForbiddenError);
      expect(
        await w.tx.page.count({ where: { slug: { in: TEXTS.pages.map((p) => p.slug) } } }),
      ).toBe(0);
      expect(await w.settings.get("kit.active")).toBe("");
    });
  });

  it("o cheie de kit necunoscută e refuzată", async () => {
    await run(async (w) => {
      await expect(w.kits.apply(w.owner, { ...options, kitId: "altceva" })).rejects.toThrow();
      expect(await w.settings.get("kit.active")).toBe("");
    });
  });
});

describe("aplicarea", () => {
  it("creează paginile de serviciu ca ciorne și scrie pagina de start doar în ciornă", async () => {
    await run(async (w) => {
      await w.pages.createHome(w.owner);
      const before = await home(w);
      const result = await w.kits.apply(w.owner, options);
      expect(result.pagesCreated).toEqual(TEXTS.pages.map((page) => page.slug));
      expect(result.homePublished).toBe(false);
      for (const page of TEXTS.pages) {
        const row = await pageBySlug(w, page.slug);
        expect(row?.status, page.slug).toBe("draft");
        expect(row?.publishedContent, page.slug).toBeNull();
        expect(row?.seoDescription, page.slug).toBe(page.description);
      }
      const after = await home(w);
      expect(after.publishedContent).toEqual(before.publishedContent);
      expect(types(after.draftContent)).toEqual([...KIT.sections]);
      expect(after.seoTitle).toBe(TEXTS.home.seoTitle);
      expect(await w.reader.getPublishedPage("saune")).toBeNull();
    });
  });

  it("activează tema kitului (păstrând logo-ul), meniul gol și titlul magazinului", async () => {
    await run(async (w) => {
      await w.branding.save({ ...configFromPreset("editorial"), logoUrl: "/media/logo.png" });
      await w.kits.apply(w.owner, options);
      const theme = await w.branding.getConfig();
      expect(theme.preset).toBe(KIT.preset);
      expect(theme.colors.extra?.hover).toBeDefined();
      expect(theme.logoUrl).toBe("/media/logo.png");
      expect(await w.settings.get("kit.active")).toBe(KIT.id);
      expect(await w.settings.get("kit.shopTitle")).toBe(TEXTS.shopTitle);
      expect((await header(w)).map((item) => item.url)).toEqual(TEXTS.menu.map((item) => item.url));
    });
  });

  it("cu acordul explicit, publică pagina de start", async () => {
    await run(async (w) => {
      const result = await w.kits.apply(w.owner, { ...options, publishHome: true });
      expect(result.homePublished).toBe(true);
      expect(types((await home(w)).publishedContent)).toEqual([...KIT.sections]);
    });
  });

  it("nu atinge o pagină care are deja adresa, și nu înlocuiește un meniu completat fără acord", async () => {
    await run(async (w) => {
      const own = await w.pages.create(w.owner, { title: "Sauna mea", slug: "saune" });
      await w.pages.publish(w.owner, own.id);
      await w.menus.save(w.owner, "header-extra", [
        { label: "Al meu", linkType: "url", url: "/contact", openInNewTab: false },
      ]);
      const before = await pageBySlug(w, "saune");
      const result = await w.kits.apply(w.owner, options);
      expect(result.pagesSkipped).toEqual(["saune"]);
      expect(await pageBySlug(w, "saune")).toEqual(before);
      expect((await header(w)).map((item) => item.label)).toEqual(["Al meu"]);
      expect(result.menuReplaced).toBe(false);
      const second = await w.kits.apply(w.owner, { ...options, replaceMenu: true });
      expect(second.menuReplaced).toBe(true);
      expect((await header(w)).map((item) => item.url)).toEqual(TEXTS.menu.map((item) => item.url));
    });
  });

  it("legăturile din subsol spre paginile de servicii apar doar după publicare", async () => {
    await run(async (w) => {
      await w.kits.apply(w.owner, options);
      const footer = async () =>
        (await w.reader.getMenus())["footer-info"].map((item) => item.href);
      expect(await footer()).toEqual([]);
      const saune = await pageBySlug(w, "saune");
      await w.pages.publish(w.owner, saune!.id);
      expect(await footer()).toEqual(["/saune"]);
    });
  });

  it("scrie în jurnal ce a făcut, fără textele paginilor", async () => {
    await run(async (w) => {
      await w.kits.apply(w.owner, options);
      const [row] = rows(w, "kit.apply");
      expect(row).toBeDefined();
      expect(JSON.stringify(row)).toContain(KIT.id);
      expect(JSON.stringify(row)).not.toContain("Săpătură");
    });
  });

  it("asistentul de instalare (fără cont) poate aplica: paginile rămân fără autor", async () => {
    await run(async (w) => {
      const installer = {
        ...INSTALLER_SUBJECT,
        permissions: new Set(["admin.access", "settings.write", "content.read", "content.write"]),
      };
      await w.kits.apply(installer, { ...options, publishHome: true });
      expect((await pageBySlug(w, "saune"))?.authorId).toBeNull();
      expect((await home(w)).authorId).toBeNull();
    });
  });
});

describe("aplicarea din nou", () => {
  it("fără acordul de a rescrie, pagina de start și textele proprietarului rămân neatinse", async () => {
    await run(async (w) => {
      await w.kits.apply(w.owner, { ...options, publishHome: true });
      const before = await home(w);
      const result = await w.kits.apply(w.owner, {
        ...options,
        textsId: "neutral",
        rewriteHome: false,
        publishHome: true,
      });
      expect(result.homePublished).toBe(false);
      expect(await home(w)).toEqual(before);
      expect(await w.settings.get("kit.textsId")).toBe("neutral");
    });
  });
});

describe("texte separate de aspect", () => {
  it("setul neutru nu scrie nimic despre piscine sau saune, iar titlul magazinului scris de proprietar rămâne", async () => {
    await run(async (w) => {
      await w.kits.apply(w.owner, { ...options, publishHome: true });
      await w.kits.apply(w.owner, {
        ...options,
        textsId: "neutral",
        publishHome: true,
        replaceMenu: true,
      });
      expect(await w.settings.get("kit.shopTitle")).toBe("");
      const content = JSON.stringify([(await home(w)).publishedContent, await header(w)]);
      expect(content).not.toMatch(/piscin|saun/i);
      await w.settings.set("kit.shopTitle", "Magazinul meu");
      await w.kits.apply(w.owner, options);
      expect(await w.settings.get("kit.shopTitle")).toBe("Magazinul meu");
    });
  });
});

describe("dezactivarea", () => {
  it("revine la tema dinainte, păstrează logo-ul pus între timp și nu șterge conținutul", async () => {
    await run(async (w) => {
      const before = { ...configFromPreset("bold"), radius: "sm" as const };
      await w.branding.save(before);
      await w.kits.apply(w.owner, options);
      await w.kits.apply(w.owner, options);
      await w.branding.save({
        ...(await w.branding.getConfig()),
        logoUrl: `/media/logo-${uid()}.png`,
      });
      const logo = (await w.branding.getConfig()).logoUrl;
      await w.kits.deactivate(w.owner);
      const after = await w.branding.getConfig();
      expect(after).toMatchObject({ preset: "bold", radius: "sm", logoUrl: logo });
      expect(after.colors.extra).toBeUndefined();
      expect(await w.settings.get("kit.active")).toBe("");
      expect(await pageBySlug(w, "saune")).not.toBeNull();
      expect(rows(w, "kit.deactivate")).toHaveLength(1);
    });
  });
});
