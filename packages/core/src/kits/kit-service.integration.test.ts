import { getDb, type PrismaClient } from "@ecom/db";
import { ForbiddenError } from "@ecom/shared";
import { afterAll, describe, expect, it } from "vitest";
import { createAdminWrites } from "../admin/admin-writes";
import { AuditService } from "../audit/audit-service";
import { createPrismaBrandingStore } from "../branding/prisma-store";
import { BrandingService } from "../branding/branding-service";
import { DEFAULT_PRESET, configFromPreset } from "../branding/presets";
import { HOME_PAGE_KEY } from "../cms/constants";
import { defaultHomeBlocks } from "../cms/defaults";
import { INSTALLER_SUBJECT } from "../install/installer";
import { createPrismaFeatureFlagStore } from "../features/prisma-store";
import { FeatureFlagService } from "../features/feature-flag-service";
import { createPrismaIntegrationStore } from "../integrations/prisma-store";
import { IntegrationService } from "../integrations/integration-service";
import { createPrismaSettingsStore } from "../settings/prisma-store";
import { SettingsService } from "../settings/settings-service";
import { createFakeCache } from "../test-utils/fake-cache";
import {
  cmsMedia,
  cmsWorld,
  heroBlock,
  roleSubject,
  textBlock,
  uid,
  type CmsWorld,
} from "../test-utils/cms-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { KITS, KIT_TEXTS, findKitTexts } from "./registry";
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
const NEUTRAL = findKitTexts("neutral")!;
const ALL_SLUGS = KIT_TEXTS.flatMap((texts) => texts.pages.map((page) => page.slug));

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
    where: { OR: [{ slug: { in: ALL_SLUGS } }, { key: HOME_PAGE_KEY }] },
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

// ------------------------------------------------------------------ schimbarea textelor și revenirea la standard

type Stored = { type: string; data: Record<string, unknown>; hidden?: boolean };
const stored = (content: unknown) => content as Stored[];
const block = (content: unknown, type: string) =>
  stored(content).find((entry) => entry.type === type)!;
const menuItems = async (w: World, key: "header-extra" | "footer-info") =>
  (await w.menus.list(w.owner))
    .find((menu) => menu.key === key)!
    .items.map(({ label, linkType, targetId, url }) => ({ label, linkType, targetId, url }));
const statusOf = async (w: World, slugs: readonly string[]) =>
  Promise.all(slugs.map(async (slug) => (await pageBySlug(w, slug))?.status));
const draftOf = (w: World, row: { id: string }) => w.pages.get(w.owner, row.id);

/** Ciorna paginii de start, schimbată de proprietar și publicată. */
async function editHome(w: World, change: (blocks: Stored[]) => unknown[], publish = true) {
  const { id } = await w.tx.page.findUniqueOrThrow({ where: { key: HOME_PAGE_KEY } });
  const current = await w.pages.get(w.owner, id);
  await w.pages.saveDraft(w.owner, id, {
    title: current.title,
    seoTitle: current.seoTitle ?? "",
    seoDescription: current.seoDescription ?? "",
    noindex: current.noindex,
    blocks: change(current.blocks as unknown as Stored[]),
  });
  if (publish) await w.pages.publish(w.owner, id);
}

/** Un magazin care avea deja pagina lui, meniul lui și tema lui. */
async function ownShop(w: World) {
  await w.branding.save({ ...configFromPreset("bold"), radius: "sm" });
  await w.pages.createHome(w.owner);
  await editHome(w, () => [textBlock("<p>Pagina mea de start</p>", "meu0000001")]);
  await w.menus.save(w.owner, "header-extra", [
    { label: "Al meu", linkType: "url", url: "/contact", openInNewTab: false },
  ]);
}

const kitOnShop = { ...options, publishHome: true, replaceMenu: true };

describe("schimbarea textelor de pornire", () => {
  it("înlocuiește pagina de start, paginile de servicii și meniurile și se vede imediat; fotografiile rămân", async () => {
    await run(async (w) => {
      await w.kits.apply(w.owner, kitOnShop);
      const photo = { mediaId: (await cmsMedia(w.tx)).id, alt: "Fotografia mea" };
      await editHome(w, (blocks) => [
        ...blocks.map((entry) =>
          entry.type === "featureBand"
            ? { ...entry, data: { ...entry.data, image: photo } }
            : entry.type === "slideshowHero"
              ? { ...entry, data: { ...entry.data, slides: [{ image: photo }] } }
              : entry,
        ),
        textBlock("<p>Secțiunea adăugată de mine</p>", "meu0000002"),
      ]);
      for (const page of TEXTS.pages)
        await w.pages.publish(w.owner, (await pageBySlug(w, page.slug))!.id);

      const result = await w.kits.changeTexts(w.owner, { textsId: "neutral" });

      const after = await home(w);
      const published = after.publishedContent;
      expect(after.draftContent).toEqual(published);
      expect(types(published).slice(0, KIT.sections.length)).toEqual([...KIT.sections]);
      expect(block(published, "featureBand").data["image"]).toEqual(photo);
      expect(block(published, "slideshowHero").data["slides"]).toEqual([{ image: photo }]);
      expect(JSON.stringify(published)).toContain("Secțiunea adăugată de mine");
      expect(after.publishedSeoTitle).toBe(NEUTRAL.home.seoTitle);
      const kitParts = stored(published).slice(0, KIT.sections.length);
      expect(JSON.stringify([kitParts, await header(w)])).not.toMatch(/piscin|saun/i);

      expect(
        await statusOf(
          w,
          TEXTS.pages.map((p) => p.slug),
        ),
      ).toEqual(TEXTS.pages.map(() => "draft"));
      expect(
        await statusOf(
          w,
          NEUTRAL.pages.map((p) => p.slug),
        ),
      ).toEqual(NEUTRAL.pages.map(() => "published"));
      expect((await header(w)).map((item) => item.url)).toEqual(NEUTRAL.menu.map((i) => i.url));
      const footer = (await w.reader.getMenus())["footer-info"].map((item) => item.href);
      expect(footer).toEqual(NEUTRAL.pages.map((p) => `/${p.slug}`));
      expect(await w.settings.get("kit.textsId")).toBe("neutral");
      expect(await w.settings.get("kit.shopTitle")).toBe(NEUTRAL.shopTitle);
      expect(result.pagesPublished).toEqual(NEUTRAL.pages.map((p) => p.slug));
      expect(rows(w, "kit.changeTexts")).toHaveLength(1);
    });
  });

  it("întoarcerea la primul set rescrie aceleași pagini, fără dubluri, și nu atinge pagina proprietarului", async () => {
    await run(async (w) => {
      const own = await w.pages.create(w.owner, { title: "Serviciul meu", slug: "serviciu-1" });
      await w.pages.publish(w.owner, own.id);
      const mine = await pageBySlug(w, "serviciu-1");
      await w.kits.apply(w.owner, kitOnShop);
      const first = (await pageBySlug(w, "saune"))!;
      const count = await w.tx.page.count();

      const toNeutral = await w.kits.changeTexts(w.owner, { textsId: "neutral" });
      expect(toNeutral.pagesSkipped).toEqual(["serviciu-1"]);
      expect(await pageBySlug(w, "serviciu-1")).toEqual(mine);
      await w.kits.changeTexts(w.owner, { textsId: "pool-sauna" });

      expect((await pageBySlug(w, "saune"))!.id).toBe(first.id);
      expect((await pageBySlug(w, "saune"))!.status).toBe("published");
      expect(await w.tx.page.count()).toBe(count + NEUTRAL.pages.length - 1);
      expect(await pageBySlug(w, "serviciu-1")).toEqual(mine);
    });
  });

  it("cere kitul activ și ambele drepturi", async () => {
    await run(async (w) => {
      await expect(w.kits.changeTexts(w.owner, { textsId: "neutral" })).rejects.toThrow(
        /nu este aplicat/,
      );
      await w.kits.apply(w.owner, options);
      await expect(w.kits.changeTexts(w.editor, { textsId: "neutral" })).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(w.kits.changeTexts(w.owner, { textsId: "altele" })).rejects.toThrow();
      expect(await w.settings.get("kit.textsId")).toBe(TEXTS.id);
    });
  });
});

describe("revenirea la aspectul standard", () => {
  it("aduce tema, pagina de start și meniurile de dinainte; paginile kitului trec în ciornă", async () => {
    await run(async (w) => {
      await ownShop(w);
      await editHome(w, () => [textBlock("<p>Ciornă încă nepublicată</p>", "meu0000003")], false);
      const before = await home(w);
      const menu = await menuItems(w, "header-extra");
      await w.kits.apply(w.owner, kitOnShop);
      await w.pages.publish(w.owner, (await pageBySlug(w, "saune"))!.id);

      await w.kits.deactivate(w.owner);

      const after = await home(w);
      expect(after.publishedContent).toEqual(before.publishedContent);
      expect(after.draftContent).toEqual(before.draftContent);
      expect(after.publishedSeoTitle).toBe(before.publishedSeoTitle);
      expect(after.seoTitle).toBe(before.seoTitle);
      expect(await menuItems(w, "header-extra")).toEqual(menu);
      expect(await menuItems(w, "footer-info")).toEqual([]);
      expect(await w.branding.getConfig()).toMatchObject({ preset: "bold", radius: "sm" });
      expect(
        await statusOf(
          w,
          TEXTS.pages.map((p) => p.slug),
        ),
      ).toEqual(TEXTS.pages.map(() => "draft"));
      expect(await w.settings.get("kit.active")).toBe("");
    });
  });

  it("fără nimic dinainte (instalare cu kit) aduce pagina de start, meniurile și tema standard", async () => {
    await run(async (w) => {
      await w.branding.save(configFromPreset("atelier"));
      await w.kits.apply(w.owner, kitOnShop);
      await w.kits.deactivate(w.owner);
      const after = await home(w);
      expect(types(after.publishedContent)).toEqual(types(defaultHomeBlocks()));
      expect(after.publishedSeoTitle).toBeNull();
      expect(await menuItems(w, "header-extra")).toEqual([]);
      expect(await menuItems(w, "footer-info")).toEqual([]);
      const theme = await w.branding.getConfig();
      expect(theme).toEqual(configFromPreset(DEFAULT_PRESET));
    });
  });

  it("aplicat din nou, kitul aduce înapoi textele proprietarului; ce a schimbat între timp în standard rămâne și el", async () => {
    await run(async (w) => {
      await ownShop(w);
      await w.kits.apply(w.owner, kitOnShop);
      await editHome(w, (blocks) =>
        blocks.map((entry) =>
          entry.type === "quoteForm"
            ? { ...entry, data: { ...entry.data, title: "Titlul meu" } }
            : entry,
        ),
      );
      const saune = (await pageBySlug(w, "saune"))!;
      await w.pages.saveDraft(w.owner, saune.id, {
        ...(await draftOf(w, saune)),
        blocks: [textBlock("<p>Sauna descrisă de mine</p>", "sauna00001")],
        seoTitle: "",
        seoDescription: "",
      });
      await w.pages.publish(w.owner, saune.id);
      const kitHome = await home(w);
      const kitMenu = await menuItems(w, "header-extra");
      await w.branding.save({
        ...(await w.branding.getConfig()),
        fonts: { heading: "lora", body: "manrope" },
      });

      await w.kits.deactivate(w.owner);
      await editHome(w, () => [textBlock("<p>Standard, schimbat între timp</p>", "meu0000004")]);
      const result = await w.kits.bringBack(w.owner);

      expect((await home(w)).publishedContent).toEqual(kitHome.publishedContent);
      expect(await menuItems(w, "header-extra")).toEqual(kitMenu);
      expect((await pageBySlug(w, "saune"))!.status).toBe("published");
      expect(JSON.stringify((await pageBySlug(w, "saune"))!.publishedContent)).toContain(
        "Sauna descrisă de mine",
      );
      expect(await statusOf(w, ["proiectare"])).toEqual(["draft"]);
      expect(result.pagesPublished).toEqual(["saune"]);
      const theme = await w.branding.getConfig();
      expect(theme.preset).toBe(KIT.preset);
      expect(theme.fonts.heading).toBe("lora");
      expect(await w.settings.get("kit.active")).toBe(KIT.id);
      expect(await w.settings.get("kit.textsId")).toBe(TEXTS.id);

      await w.kits.deactivate(w.owner);
      expect(JSON.stringify((await home(w)).publishedContent)).toContain(
        "Standard, schimbat între timp",
      );
      expect(rows(w, "kit.restore")).toHaveLength(1);
    });
  });

  it("o fotografie ștearsă sau o țintă de meniu dispărută nu blochează revenirea", async () => {
    await run(async (w) => {
      const photo = await cmsMedia(w.tx);
      await w.pages.createHome(w.owner);
      await editHome(w, () => [heroBlock(photo.id)]);
      const gone = await w.pages.create(w.owner, { title: "Dispare", slug: `dispare-${uid()}` });
      await w.menus.save(w.owner, "header-extra", [
        { label: "Dispare", linkType: "page", targetId: gone.id, openInNewTab: false },
        { label: "Rămâne", linkType: "url", url: "/contact", openInNewTab: false },
      ]);
      await w.kits.apply(w.owner, kitOnShop);
      await w.pages.delete(w.owner, gone.id);
      await w.tx.pageMedia.deleteMany({ where: { mediaId: photo.id } });
      await w.tx.media.delete({ where: { id: photo.id } });

      await w.kits.deactivate(w.owner);

      expect(block((await home(w)).publishedContent, "hero").data["image"]).toBeNull();
      expect((await menuItems(w, "header-extra")).map((item) => item.label)).toEqual(["Rămâne"]);
    });
  });

  it("textele paginilor nu ajung în jurnal", async () => {
    await run(async (w) => {
      await ownShop(w);
      await w.kits.apply(w.owner, kitOnShop);
      await w.kits.deactivate(w.owner);
      await w.kits.bringBack(w.owner);
      await w.kits.changeTexts(w.owner, { textsId: "neutral" });
      const log = JSON.stringify(w.audit.rows);
      expect(log).not.toContain("Pagina mea de start");
      expect(log).not.toContain(TEXTS.home.seoDescription);
      expect(log).not.toContain("Săpătură");
    });
  });

  it("aducerea înapoi cere ambele drepturi și ceva de adus", async () => {
    await run(async (w) => {
      await expect(w.kits.bringBack(w.owner)).rejects.toThrow(/Nu există/);
      await w.kits.apply(w.owner, options);
      await w.kits.deactivate(w.owner);
      await expect(w.kits.bringBack(w.editor)).rejects.toBeInstanceOf(ForbiddenError);
      expect(await w.settings.get("kit.active")).toBe("");
    });
  });
});
