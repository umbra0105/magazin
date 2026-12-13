import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { LocalStorageDriver, deriveSigningKey } from "@ecom/integrations";
import { ForbiddenError, UnauthenticatedError, ValidationError } from "@ecom/shared";
import { AuditService } from "../audit/audit-service";
import { runBaseSeed } from "../seed/base-seed";
import { roleSubject } from "../test-utils/cms-fixtures";
import { MemoryAudit } from "../test-utils/memory-audit";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { FeedAdminService, FEED_EXCLUDED_PAGE_SIZE } from "./feed-admin";
import { FeedReader } from "./feed-reader";
import { FeedService } from "./feed-service";

/**
 * Faza 17d, administrarea feed-ului pe Postgres real (tranzacție anulată): permisiunile se verifică în serviciu
 * (`marketing.read` citește, `marketing.manage` scrie), fiecare scriere e auditată, valorile se validează cu schemele din
 * registru și din serviciu. Ceas injectat; fără seed (totul se creează aici).
 */
const db = getDb();
afterAll(() => db.$disconnect());

const NOW = new Date("2031-03-10T12:00:00Z");
const uid = (): string => randomUUID().replaceAll("-", "").slice(0, 10);
const owner = roleSubject("owner");
const manager = roleSubject("manager");
const reader = roleSubject("manager", ["admin.access", "marketing.read"]);
const denied = ["support", "warehouse", "editor", "accountant"].map(
  (role) => [role, roleSubject(role)] as const,
);

const storage = new LocalStorageDriver({
  rootDir: "unused-in-test",
  appUrl: "https://magazin.test",
  signingKey: deriveSigningKey(Buffer.alloc(32, 9).toString("base64")),
});

function world(tx: TestTx, feedSettings: { maxPriceMinor?: number } = {}) {
  const store = new MemoryAudit();
  const written: [string, unknown][] = [];
  const settingValues: Record<string, Record<string, unknown>> = {
    general: { storeName: "Magazin", storeTagline: "" },
    regional: { currency: "RON" },
    catalog: { showSalePricing: true },
    inventory: { lowStockSteps: 2, defaultLeadTimeDays: 14 },
    feed: { maxPriceMinor: 5_000_000, cacheMinutes: 15, includeDigital: false, ...feedSettings },
  };
  const feed = new FeedService({
    reader: new FeedReader({
      db: tx,
      storage,
      now: () => NOW,
      productPath: (slug) => `/produs/${slug}`,
    }),
    settings: {
      async getGroup(group: string) {
        return settingValues[group] as never;
      },
    },
    baseUrl: "https://magazin.test",
    now: () => NOW,
  });
  const service = new FeedAdminService({
    db: tx,
    audit: new AuditService(store),
    feed,
    now: () => NOW,
    readSettings: async () => ({
      maxPriceMinor: settingValues["feed"]?.["maxPriceMinor"] as number,
      cacheMinutes: settingValues["feed"]?.["cacheMinutes"] as number,
      includeDigital: settingValues["feed"]?.["includeDigital"] as boolean,
    }),
    updateSetting: async (key, value) => {
      written.push([key, value]);
      const [group, name] = key.split(".") as [string, string];
      settingValues[group] = { ...settingValues[group], [name]: value };
    },
  });
  return { service, store, written };
}

let gtinSeed = Math.floor(Math.random() * 800_000);
function nextGtin(): string {
  gtinSeed += 1;
  const body = String(300_000_000_0000 + gtinSeed).slice(0, 12);
  let sum = 0;
  for (let i = 0; i < body.length; i += 1) sum += Number(body[i]) * (i % 2 === 0 ? 1 : 3);
  return `${body}${(10 - (sum % 10)) % 10}`;
}

async function product(
  tx: TestTx,
  over: {
    price?: number;
    ean?: string | null;
    status?: string;
    title?: string;
    categoryId?: string;
  } = {},
) {
  const tag = uid();
  const created = await tx.product.create({
    data: {
      slug: `fa-${tag}`,
      title: over.title ?? `Produs ${tag}`,
      status: over.status ?? "active",
      manageStock: false,
      publishedAt: new Date(NOW.getTime() - 86_400_000),
      ...(over.categoryId && {
        categories: { create: { categoryId: over.categoryId, isPrimary: true } },
      }),
      variants: {
        create: {
          sku: `SKU-${tag}`,
          ean: over.ean === undefined ? nextGtin() : over.ean,
          price: over.price ?? 19_900,
          isDefault: true,
          manageStock: false,
        },
      },
    },
  });
  const m = await tx.media.create({
    data: {
      mime: "image/png",
      sizeBytes: 5,
      checksum: tag.padEnd(64, "0"),
      originalName: `${tag}.png`,
      storageKey: `public/media/${tag}/original.png`,
      status: "ready",
      variants: [
        {
          name: "large",
          format: "webp",
          mime: "image/webp",
          key: `public/media/${tag}/large.webp`,
          width: 1600,
          height: 900,
          sizeBytes: 10,
        },
      ],
    },
  });
  await tx.productMedia.create({ data: { productId: created.id, mediaId: m.id, position: 0 } });
  return created;
}

async function category(tx: TestTx, path: string, name: string = path) {
  return tx.category.create({
    data: { slug: path.split("/").at(-1) as string, name, path, depth: path.split("/").length - 1 },
  });
}

describe("permisiuni, verificate în serviciu", () => {
  it("Owner și Manager citesc și scriu; cine are doar marketing.read doar citește", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await runBaseSeed(tx);
      const { service, written } = world(tx);
      const cat = await category(tx, `c-${uid()}`);
      for (const subject of [owner, manager, reader]) {
        await expect(service.overview(subject)).resolves.toBeDefined();
        await expect(service.listExcluded(subject, {})).resolves.toBeDefined();
        await expect(service.listWarnings(subject, {})).resolves.toBeDefined();
        await expect(service.preview(subject)).resolves.toBeDefined();
        await expect(service.listCategoryMappings(subject)).resolves.toBeDefined();
      }
      for (const subject of [owner, manager]) {
        await expect(
          service.saveCategoryMapping(subject, { categoryId: cat.id, googleCategory: "632" }),
        ).resolves.toBeUndefined();
        await expect(service.refresh(subject)).resolves.toBeDefined();
      }
      await expect(
        service.saveCategoryMapping(reader, { categoryId: cat.id, googleCategory: "633" }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(service.refresh(reader)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(service.saveSettings(reader, { cacheMinutes: 5 })).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      expect(written).toEqual([]);
      expect(
        (await tx.feedCategoryMapping.findUniqueOrThrow({ where: { categoryId: cat.id } }))
          .googleCategory,
      ).toBe("632");
    });
  });

  it.each(denied)("rolul %s nu citește și nu scrie nimic", async (_role, subject) => {
    await inRolledBackTransaction(db, async (tx) => {
      await runBaseSeed(tx);
      const { service, store, written } = world(tx);
      const cat = await category(tx, `c-${uid()}`);
      await expect(service.overview(subject)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(service.listExcluded(subject, {})).rejects.toBeInstanceOf(ForbiddenError);
      await expect(service.listWarnings(subject, {})).rejects.toBeInstanceOf(ForbiddenError);
      await expect(service.preview(subject)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(service.listCategoryMappings(subject)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        service.saveCategoryMapping(subject, { categoryId: cat.id, googleCategory: "632" }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(service.saveSettings(subject, { cacheMinutes: 5 })).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(service.refresh(subject)).rejects.toBeInstanceOf(ForbiddenError);
      expect(written).toEqual([]);
      expect(store.rows).toEqual([]);
      expect(await tx.feedCategoryMapping.count({ where: { categoryId: cat.id } })).toBe(0);
    });
  });

  it("fără utilizator autentificat: nimic nu merge", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service } = world(tx);
      await expect(service.overview(null)).rejects.toBeInstanceOf(UnauthenticatedError);
      await expect(service.saveSettings(null, {})).rejects.toBeInstanceOf(UnauthenticatedError);
    });
  });
});

describe("corespondența cu categoria Google: validare, audit", () => {
  it("salvează, înlocuiește și șterge (null); fiecare scriere e în jurnal, cu valoarea veche și cea nouă", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await runBaseSeed(tx);
      const { service, store } = world(tx);
      const cat = await category(tx, `c-${uid()}`);
      await service.saveCategoryMapping(owner, { categoryId: cat.id, googleCategory: "  632  " });
      await service.saveCategoryMapping(owner, {
        categoryId: cat.id,
        googleCategory: "Home & Garden > Pool & Spa",
      });
      await service.saveCategoryMapping(owner, { categoryId: cat.id, googleCategory: null });
      expect(await tx.feedCategoryMapping.count({ where: { categoryId: cat.id } })).toBe(0);
      const rows = store.for(cat.id);
      expect(rows.map((r) => r.action).sort()).toEqual([
        "feed.mapping.clear",
        "feed.mapping.save",
        "feed.mapping.save",
      ]);
      const first = rows.find(
        (r) => (r.after as { googleCategory?: string })?.googleCategory === "632",
      );
      expect(first).toBeDefined();
      const second = rows.find(
        (r) =>
          (r.after as { googleCategory?: string })?.googleCategory === "Home & Garden > Pool & Spa",
      );
      expect((second?.before as { googleCategory?: string })?.googleCategory).toBe("632");
      expect(rows.every((r) => r.entity === "feed_category_mapping")).toBe(true);
    });
  });

  it.each([
    ["gol", ""],
    ["doar spații", "   "],
    ["peste 250 de caractere", "a".repeat(251)],
    ["rând nou", "Home\nGarden"],
    ["caracter de control", "Home\u0007Garden"],
  ])("refuză: %s (nimic nu se scrie, nimic în jurnal)", async (_name, value) => {
    await inRolledBackTransaction(db, async (tx) => {
      await runBaseSeed(tx);
      const { service, store } = world(tx);
      const cat = await category(tx, `c-${uid()}`);
      await expect(
        service.saveCategoryMapping(owner, { categoryId: cat.id, googleCategory: value }),
      ).rejects.toBeInstanceOf(ValidationError);
      expect(await tx.feedCategoryMapping.count({ where: { categoryId: cat.id } })).toBe(0);
      expect(store.rows).toEqual([]);
    });
  });

  it("o categorie care nu există: eroare cu cod stabil, fără rând", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, store } = world(tx);
      await expect(
        service.saveCategoryMapping(owner, {
          categoryId: `nu-exista-${uid()}`,
          googleCategory: "632",
        }),
      ).rejects.toMatchObject({ code: "FEED_CATEGORY_NOT_FOUND" });
      expect(store.rows).toEqual([]);
    });
  });

  it("lista arată valoarea proprie și pe cea moștenită de la cel mai apropiat strămoș", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await runBaseSeed(tx);
      const { service } = world(tx);
      const root = await category(tx, `r-${uid()}`, "Rădăcină");
      const child = await category(tx, `${root.path}/copil`, "Copil");
      const lone = await category(tx, `s-${uid()}`, "Singură");
      await service.saveCategoryMapping(owner, { categoryId: root.id, googleCategory: "632" });
      const list = await service.listCategoryMappings(reader);
      const byId = new Map(list.map((row) => [row.id, row]));
      expect(byId.get(root.id)).toMatchObject({ own: "632", inherited: null });
      expect(byId.get(child.id)).toMatchObject({ own: null, inherited: "632" });
      expect(byId.get(lone.id)).toMatchObject({ own: null, inherited: null });
    });
  });
});

describe("setări: validare cu schemele din registru, scriere doar a ce s-a schimbat, audit prin scrierea setării", () => {
  it("valorile valide se scriu o singură dată; cele neschimbate nu", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, written } = world(tx);
      const result = await service.saveSettings(owner, {
        maxPriceMinor: 2_000_000,
        cacheMinutes: 15,
        includeDigital: true,
      });
      expect(result).toEqual({ ok: true });
      expect(written).toEqual([
        ["feed.maxPriceMinor", 2_000_000],
        ["feed.includeDigital", true],
      ]);
    });
  });

  it("o valoare greșită sau un câmp necunoscut: nimic nu se scrie, răspunsul spune care", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, written } = world(tx);
      const result = await service.saveSettings(owner, {
        maxPriceMinor: 0,
        cacheMinutes: 5,
        nuExista: 1,
      } as never);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(Object.keys(result.errors).sort()).toEqual(["feed.maxPriceMinor", "feed.nuExista"]);
      }
      expect(written).toEqual([]);
    });
  });
});

describe("raportul: numere, motive, paginare, alertă de plafon, previzualizare", () => {
  it("numere și motive corecte; produsele peste plafon sunt numărate separat (alertă)", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await runBaseSeed(tx);
      const { service } = world(tx, { maxPriceMinor: 1_000_000 });
      await product(tx);
      await product(tx);
      await product(tx, { price: 2_000_000 });
      await product(tx, { ean: null });
      const draft = await product(tx, { status: "draft" });
      void draft;
      const overview = await service.overview(reader);
      expect(overview.includedCount).toBe(3);
      expect(overview.excludedCount).toBe(2);
      expect(overview.overCapCount).toBe(1);
      expect(overview.byReason).toEqual({ over_cap: 1, draft: 1 });
      expect(overview.noGtinCount).toBe(1);
      expect(overview.invalidGtinCount).toBe(0);
      expect(overview.generatedAt).toEqual(NOW);
      expect(overview.maxPriceMinor).toBe(1_000_000);
      expect(overview.cacheMinutes).toBe(15);
    });
  });

  it("lista de excluse: filtru pe motiv, pagini, legătură spre produs; motiv necunoscut = fără filtru", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await runBaseSeed(tx);
      const { service } = world(tx, { maxPriceMinor: 1_000_000 });
      const over = await product(tx, { price: 2_000_000, title: "Prea scump" });
      await product(tx, { status: "draft" });
      await product(tx, { status: "draft" });
      const all = await service.listExcluded(reader, {});
      expect(all.total).toBe(3);
      const filtered = await service.listExcluded(reader, { reason: "over_cap" });
      expect(filtered.total).toBe(1);
      expect(filtered.items[0]).toMatchObject({
        productId: over.id,
        productTitle: "Prea scump",
        reason: "over_cap",
        priceMinor: 2_000_000,
      });
      expect(filtered.reason).toBe("over_cap");
      expect((await service.listExcluded(reader, { reason: "inventat" })).total).toBe(3);
      expect(FEED_EXCLUDED_PAGE_SIZE).toBeGreaterThan(0);
      expect((await service.listExcluded(reader, { page: 99 })).page).toBe(1);
    });
  });

  it("avertizările de cod de bare: numere pe produs, listă filtrată pe tip, legătură spre produs; categoria nu intră în ele", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await runBaseSeed(tx);
      const { service } = world(tx);
      const missing = await product(tx, { ean: null, title: "Fără cod" });
      const bad = await product(tx, { ean: "4006381333932" });
      await product(tx);
      const overview = await service.overview(reader);
      expect(overview.includedCount).toBe(3);
      expect(overview.excludedCount).toBe(0);
      expect(overview.noGtinCount).toBe(1);
      expect(overview.invalidGtinCount).toBe(1);
      // cele trei produse n-au categorie Google: cifra ei rămâne separată
      expect(overview.warningCount).toBe(3);
      const all = await service.listWarnings(reader, {});
      expect(all.total).toBe(2);
      expect(all.code).toBeNull();
      const onlyMissing = await service.listWarnings(reader, { code: "no_gtin" });
      expect(onlyMissing.total).toBe(1);
      expect(onlyMissing.items[0]).toMatchObject({
        productId: missing.id,
        productTitle: "Fără cod",
        code: "no_gtin",
      });
      expect(onlyMissing.items[0]?.sku).toBeTruthy();
      expect((await service.listWarnings(reader, { code: "invalid_gtin" })).items[0]).toMatchObject(
        {
          productId: bad.id,
          code: "invalid_gtin",
        },
      );
      expect((await service.listWarnings(reader, { code: "no_google_category" })).code).toBeNull();
    });
  });

  it("previzualizarea are cel mult 50 de rânduri, text simplu, fără XML și fără câmpuri interne", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await runBaseSeed(tx);
      const { service } = world(tx);
      for (let i = 0; i < 52; i += 1) await product(tx);
      const lines = await service.preview(reader);
      expect(lines).toHaveLength(50);
      for (const line of lines) {
        expect(line).not.toMatch(/[<>]/);
        expect(line).toMatch(/199\.00 RON/);
      }
    });
  });

  it("«Regenerează» reconstruiește și scrie în jurnal (fără date personale)", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await runBaseSeed(tx);
      const { service, store } = world(tx);
      const snapshot = await service.refresh(owner);
      expect(snapshot.generatedAt).toEqual(NOW);
      const rows = store.rows.filter((r) => r.action === "feed.refresh");
      expect(rows).toHaveLength(1);
      expect(rows[0]?.entity).toBe("feed");
    });
  });
});
