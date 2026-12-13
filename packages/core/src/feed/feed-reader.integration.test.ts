import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { LocalStorageDriver, deriveSigningKey } from "@ecom/integrations";
import { runBaseSeed } from "../seed/base-seed";
import { CatalogReader, type CatalogSettings } from "../storefront/catalog-reader";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { xmlProblems } from "../test-utils/xml-check";
import { FeedReader, type FeedBuild, type FeedConfig } from "./feed-reader";
import { FeedService } from "./feed-service";
import { renderGoogleFeed, type FeedItem } from "./feed-render";

/**
 * Faza 17d, feed-ul Google Merchant pe Postgres real. Fără date de seed: totul se creează aici (tranzacție anulată, cu
 * `runBaseSeed`). Ceasul e injectat (`NOW`); toate datele de promoție pleacă din el. ⚠️ Paritatea «preț în feed = preț pe
 * pagina produsului» compară feed-ul cu `CatalogReader.getProduct`, adică EXACT ce citește pagina.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const NOW = new Date("2031-03-10T12:00:00Z");
const DAY = 86_400_000;
const daysFromNow = (days: number): Date => new Date(NOW.getTime() + days * DAY);
const uid = (): string => randomUUID().replaceAll("-", "").slice(0, 10);

const storage = new LocalStorageDriver({
  rootDir: "unused-in-test",
  appUrl: "https://magazin.test",
  signingKey: deriveSigningKey(Buffer.alloc(32, 9).toString("base64")),
});

const config = (over: Partial<FeedConfig> = {}): FeedConfig => ({
  baseUrl: "https://magazin.test",
  currency: "RON",
  showSalePricing: true,
  lowStockSteps: 2,
  defaultLeadTimeDays: 14,
  maxPriceMinor: 5_000_000,
  includeDigital: false,
  ...over,
});

const pageSettings = (c: FeedConfig): CatalogSettings => ({
  showSalePricing: c.showSalePricing,
  productsPerPage: 24,
  lowStockSteps: c.lowStockSteps,
  defaultLeadTimeDays: c.defaultLeadTimeDays,
});

interface VariantInput {
  sku?: string;
  /** `undefined` = un GTIN valid generat; `null` = fără. */
  ean?: string | null;
  price?: number;
  salePrice?: number | null;
  saleStartsAt?: Date | null;
  saleEndsAt?: Date | null;
  weightGrams?: number | null;
  costPrice?: number | null;
  mpn?: string | null;
  /** Valoarea opțiunii «Putere» (doar la produsele cu mai multe variante). */
  option?: string;
  stockStatus?: "instock" | "outofstock" | "onbackorder";
  priceBasis?: "unit" | "step";
  /** Imagine proprie a variantei. */
  ownImage?: boolean;
}

interface ProductInput {
  title?: string;
  description?: string | null;
  status?: string;
  type?: "physical" | "digital";
  isGiftVoucher?: boolean;
  publishedAt?: Date | null;
  deletedAt?: Date | null;
  brandId?: string;
  categoryId?: string;
  /** Imaginea produsului (implicit da). */
  image?: boolean;
  extraImages?: number;
  saleStep?: number | null;
  priceBasis?: "unit" | "step";
  leadTimeDays?: number;
  variants?: VariantInput[];
}

/** Un GTIN-13 valid (cifra de control calculată), distinct pe apel. */
let gtinSeed = Math.floor(Math.random() * 900_000);
function nextGtin(): string {
  gtinSeed += 1;
  const body = String(200_000_000_0000 + gtinSeed).slice(0, 12);
  let sum = 0;
  for (let i = 0; i < body.length; i += 1) sum += Number(body[i]) * (i % 2 === 0 ? 1 : 3);
  return `${body}${(10 - (sum % 10)) % 10}`;
}

async function media(tx: TestTx) {
  const tag = uid();
  return tx.media.create({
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
}

async function product(tx: TestTx, input: ProductInput = {}) {
  const slug = `fp-${uid()}`;
  const variants = input.variants ?? [{}];
  const created = await tx.product.create({
    data: {
      slug,
      title: input.title ?? `Produs ${slug}`,
      description: input.description === undefined ? "<p>Descriere bună.</p>" : input.description,
      status: input.status ?? "active",
      type: input.type ?? "physical",
      isGiftVoucher: input.isGiftVoucher ?? false,
      manageStock: false,
      publishedAt: input.publishedAt === undefined ? daysFromNow(-30) : input.publishedAt,
      deletedAt: input.deletedAt ?? null,
      priceBasis: input.priceBasis ?? "unit",
      ...(input.saleStep !== undefined && { saleStep: input.saleStep }),
      ...(input.leadTimeDays !== undefined && { leadTimeDays: input.leadTimeDays }),
      ...(input.brandId && { brandId: input.brandId }),
      ...(input.categoryId && {
        categories: { create: { categoryId: input.categoryId, isPrimary: true } },
      }),
    },
  });
  const option =
    variants.length > 1
      ? await tx.productOption.create({
          data: { productId: created.id, name: "Putere", position: 0 },
        })
      : null;
  const variantIds: string[] = [];
  for (const [index, v] of variants.entries()) {
    const optionValue = option
      ? await tx.optionValue.create({
          data: { optionId: option.id, value: v.option ?? `V${index}`, position: index },
        })
      : null;
    const variant = await tx.productVariant.create({
      data: {
        productId: created.id,
        sku: v.sku ?? `SKU-${uid()}`,
        ean: v.ean === undefined ? nextGtin() : v.ean,
        price: v.price ?? 19_900,
        salePrice: v.salePrice ?? null,
        saleStartsAt: v.saleStartsAt ?? null,
        saleEndsAt: v.saleEndsAt ?? null,
        weightGrams: v.weightGrams ?? null,
        costPrice: v.costPrice ?? null,
        manufacturerPartNumber: v.mpn ?? null,
        position: index,
        isDefault: index === 0,
        manageStock: false,
        stockStatus: v.stockStatus ?? "instock",
        ...(v.priceBasis && { priceBasis: v.priceBasis }),
        ...(option &&
          optionValue && {
            optionValues: { create: { optionId: option.id, optionValueId: optionValue.id } },
          }),
      },
    });
    variantIds.push(variant.id);
    if (v.ownImage === true) {
      const m = await media(tx);
      await tx.productMedia.create({
        data: { productId: created.id, variantId: variant.id, mediaId: m.id, position: 0 },
      });
    }
  }
  if (input.image !== false) {
    for (let i = 0; i <= (input.extraImages ?? 0); i += 1) {
      const m = await media(tx);
      await tx.productMedia.create({
        data: { productId: created.id, variantId: null, mediaId: m.id, position: i },
      });
    }
  }
  return { ...created, variantIds };
}

async function category(tx: TestTx, path: string, name: string = path) {
  const slug = path.split("/").at(-1) as string;
  return tx.category.create({ data: { slug, name, path, depth: path.split("/").length - 1 } });
}

interface Ctx {
  tx: TestTx;
  build: (c?: FeedConfig) => Promise<FeedBuild>;
  page: CatalogReader;
}

async function withFeed<T>(fn: (ctx: Ctx) => Promise<T>): Promise<T> {
  return inRolledBackTransaction(db, async (tx) => {
    await runBaseSeed(tx);
    const reader = new FeedReader({
      db: tx,
      storage,
      now: () => NOW,
      productPath: (slug) => `/produs/${slug}`,
    });
    return fn({
      tx,
      build: (c = config()) => reader.build(c),
      page: new CatalogReader({ db: tx, storage, now: () => NOW }),
    });
  });
}

const bySku = (build: FeedBuild): Map<string, FeedItem> =>
  new Map(build.items.map((item) => [item.id, item]));
const reasonsOf = (build: FeedBuild, productId: string): string[] =>
  build.excluded.filter((e) => e.productId === productId).map((e) => e.reason);
const channel = { title: "Magazin", link: "https://magazin.test", description: "Produse" };
const xmlOf = (build: FeedBuild): string => renderGoogleFeed(channel, build.items);

/** Prețul curent al unui rând din feed: cel redus, dacă există, altfel cel întreg («199.00 RON» → bani). */
const effectiveMinor = (item: FeedItem): number => {
  const text = (item.salePrice ?? item.price).replace(/ [A-Z]{3}$/, "");
  const [units, cents] = text.split(".") as [string, string];
  return Number(units) * 100 + Number(cents);
};

describe("feed: câmpurile unui rând", () => {
  it("produs simplu: SKU = g:id, fără item_group_id, adrese absolute, cale de categorii, marcă, greutate, GTIN", async () => {
    await withFeed(async ({ tx, build }) => {
      const brand = await tx.brand.create({ data: { slug: `m-${uid()}`, name: "Marca Test" } });
      const parent = await category(tx, `piscine-${uid()}`, "Piscine");
      const child = await category(tx, `${parent.path}/pompe`, "Pompe");
      const p = await product(tx, {
        title: "Pompă de căldură",
        brandId: brand.id,
        categoryId: child.id,
        variants: [{ sku: "POMPA-1", ean: "4006381333931", weightGrams: 5400 }],
      });
      const result = await build();
      const item = bySku(result).get("POMPA-1");
      expect(item).toMatchObject({
        id: "POMPA-1",
        itemGroupId: null,
        title: "Pompă de căldură",
        description: "Descriere bună.",
        link: `https://magazin.test/produs/${p.slug}`,
        price: "199.00 RON",
        salePrice: null,
        brand: "Marca Test",
        gtin: "4006381333931",
        mpn: "POMPA-1",
        condition: "new",
        productType: "Piscine > Pompe",
        shippingWeight: "5400 g",
        availability: "in_stock",
      });
      expect(item?.imageLink).toMatch(/^https:\/\/magazin\.test\/.+large\.webp$/);
      expect(item?.additionalImageLinks).toEqual([]);
      expect(xmlProblems(xmlOf(result))).toEqual([]);
    });
  });

  it("variante: un rând pe variantă, g:id = SKU, același item_group_id, titlul cu valoarea opțiunii, MPN din codul producătorului", async () => {
    await withFeed(async ({ tx: t, build }) => {
      const p = await product(t, {
        title: "Filtru",
        variants: [
          { sku: "F-400", option: "400 mm", price: 10_000, mpn: "PROD-400" },
          { sku: "F-500", option: "500 mm", price: 12_000 },
        ],
      });
      const result = await build();
      const items = bySku(result);
      expect(items.get("F-400")).toMatchObject({
        itemGroupId: p.slug,
        title: "Filtru - 400 mm",
        price: "100.00 RON",
        mpn: "PROD-400",
      });
      expect(items.get("F-500")).toMatchObject({
        itemGroupId: p.slug,
        title: "Filtru - 500 mm",
        price: "120.00 RON",
        mpn: "F-500",
      });
      expect(result.items.filter((i) => i.itemGroupId === p.slug)).toHaveLength(2);
    });
  });

  it("imagini: cea proprie a variantei prima, apoi cele ale produsului; cel mult 10 suplimentare", async () => {
    await withFeed(async ({ tx: t, build }) => {
      await product(t, {
        extraImages: 13,
        variants: [
          { sku: "I-1", ownImage: true, option: "a" },
          { sku: "I-2", option: "b" },
        ],
      });
      const items = bySku(await build());
      const own = items.get("I-1") as FeedItem;
      const shared = items.get("I-2") as FeedItem;
      expect(own.additionalImageLinks).toHaveLength(10);
      expect(shared.additionalImageLinks).toHaveLength(10);
      expect(own.imageLink).not.toBe(shared.imageLink);
      // imaginea variantei nu se repetă printre cele suplimentare
      expect(own.additionalImageLinks).not.toContain(own.imageLink);
      expect(new Set([own.imageLink, ...own.additionalImageLinks]).size).toBe(11);
    });
  });

  it("descrierea lipsă: se folosește titlul; textul neobișnuit rămâne XML valid", async () => {
    await withFeed(async ({ tx: t, build }) => {
      await product(t, { title: "Fără descriere", description: null, variants: [{ sku: "D-0" }] });
      await product(t, {
        title: 'Tom & "Jerry" <b>😀</b> \u0001 ]]> ăâîșț 12345',
        description: "<p>Text &amp; <script>x</script> 😀</p>",
        variants: [{ sku: "D-1", mpn: "M&M <1>" }],
      });
      const result = await build();
      expect(bySku(result).get("D-0")?.description).toBe("Fără descriere");
      expect(xmlProblems(xmlOf(result))).toEqual([]);
    });
  });
});

describe("feed: disponibilitatea ca pe pagină", () => {
  it("în stoc → in_stock, stoc epuizat → out_of_stock, la comandă → backorder cu data din termen", async () => {
    await withFeed(async ({ tx: t, build, page }) => {
      const a = await product(t, { variants: [{ sku: "A-IN", stockStatus: "instock" }] });
      const b = await product(t, { variants: [{ sku: "A-OUT", stockStatus: "outofstock" }] });
      const c = await product(t, {
        leadTimeDays: 10,
        variants: [{ sku: "A-ORD", stockStatus: "onbackorder" }],
      });
      const items = bySku(await build());
      expect(items.get("A-IN")?.availability).toBe("in_stock");
      expect(items.get("A-OUT")?.availability).toBe("out_of_stock");
      expect(items.get("A-ORD")?.availability).toBe("backorder");
      expect(items.get("A-ORD")?.availabilityDate).toBe("2031-03-20T00:00:00Z");
      expect(items.get("A-IN")?.availabilityDate).toBeNull();
      // pagina spune același lucru (aceeași funcție publică de disponibilitate)
      for (const [p, state] of [
        [a, "in_stock"],
        [b, "unavailable"],
        [c, "on_order"],
      ] as const) {
        const view = await page.getProduct(p.slug, pageSettings(config()));
        expect(view?.variants[0]?.availability.state).toBe(state);
      }
    });
  });
});

describe("feed: ⚠️ prețul din feed = prețul de pe pagina produsului", () => {
  /** Eșantionul cerut: simplu, cu variante, promoție activă, programată, expirată, preț brut mare. */
  async function sample(t: TestTx) {
    return [
      await product(t, { variants: [{ sku: "P-SIMPLU", price: 19_900 }] }),
      await product(t, {
        variants: [
          { sku: "P-V1", option: "1", price: 9_900 },
          { sku: "P-V2", option: "2", price: 14_950 },
        ],
      }),
      await product(t, {
        variants: [
          {
            sku: "P-ACTIV",
            price: 20_000,
            salePrice: 15_000,
            saleStartsAt: daysFromNow(-2),
            saleEndsAt: daysFromNow(5),
          },
        ],
      }),
      await product(t, {
        variants: [{ sku: "P-ACTIV-FARA-FEREASTRA", price: 20_000, salePrice: 17_500 }],
      }),
      await product(t, {
        variants: [
          {
            sku: "P-VIITOR",
            price: 20_000,
            salePrice: 10_000,
            saleStartsAt: daysFromNow(3),
            saleEndsAt: daysFromNow(9),
          },
        ],
      }),
      await product(t, {
        variants: [
          {
            sku: "P-EXPIRAT",
            price: 20_000,
            salePrice: 10_000,
            saleStartsAt: daysFromNow(-9),
            saleEndsAt: daysFromNow(-3),
          },
        ],
      }),
      await product(t, { variants: [{ sku: "P-MARE", price: 4_999_999 }] }),
      await product(t, { variants: [{ sku: "P-CENTI", price: 1 }] }),
    ];
  }

  it.each([true, false])(
    "pe tot eșantionul, cu afișarea reducerilor %s: valoarea curentă din feed = prețul curent de pe pagină",
    async (showSalePricing) => {
      await withFeed(async ({ tx: t, build, page }) => {
        const cfg = config({ showSalePricing });
        const products = await sample(t);
        const items = bySku(await build(cfg));
        let compared = 0;
        for (const p of products) {
          const view = await page.getProduct(p.slug, pageSettings(cfg));
          expect(view).not.toBeNull();
          for (const variant of view?.variants ?? []) {
            const row = items.get(variant.sku);
            expect(row, variant.sku).toBeDefined();
            expect(effectiveMinor(row as FeedItem), variant.sku).toBe(variant.price.amount);
            // prețul tăiat al paginii e «g:price» când promoția e activă și afișată
            if (variant.price.compareAt !== null) {
              expect(row?.price).toBe(
                `${Math.trunc(variant.price.compareAt / 100)}.${String(variant.price.compareAt % 100).padStart(2, "0")} RON`,
              );
              expect(row?.salePrice).not.toBeNull();
            } else {
              expect(row?.salePrice).toBeNull();
            }
            compared += 1;
          }
        }
        expect(compared).toBe(9);
      });
    },
  );

  it("promoția activă apare ca g:sale_price (cu fereastra), cea programată în viitor și cea expirată NU apar", async () => {
    await withFeed(async ({ tx: t, build }) => {
      await sample(t);
      const items = bySku(await build());
      const active = items.get("P-ACTIV") as FeedItem;
      expect(active.price).toBe("200.00 RON");
      expect(active.salePrice).toBe("150.00 RON");
      expect(active.salePriceEffectiveDate).toBe(
        `${daysFromNow(-2).toISOString().slice(0, 19)}Z/${daysFromNow(5).toISOString().slice(0, 19)}Z`,
      );
      // activă, fără fereastră: preț redus, fără dată de efect
      const open = items.get("P-ACTIV-FARA-FEREASTRA") as FeedItem;
      expect(open.salePrice).toBe("175.00 RON");
      expect(open.salePriceEffectiveDate).toBeNull();
      for (const sku of ["P-VIITOR", "P-EXPIRAT"]) {
        const row = items.get(sku) as FeedItem;
        expect(row.price, sku).toBe("200.00 RON");
        expect(row.salePrice, sku).toBeNull();
        expect(row.salePriceEffectiveDate, sku).toBeNull();
      }
    });
  });

  it("cu afișarea reducerilor oprită (implicit în magazin), nicio promoție nu iese din feed, ca pe pagină", async () => {
    await withFeed(async ({ tx: t, build }) => {
      await sample(t);
      const items = bySku(await build(config({ showSalePricing: false })));
      for (const sku of ["P-ACTIV", "P-ACTIV-FARA-FEREASTRA", "P-VIITOR", "P-EXPIRAT"]) {
        const row = items.get(sku) as FeedItem;
        expect(row.price, sku).toBe("200.00 RON");
        expect(row.salePrice, sku).toBeNull();
      }
    });
  });

  it("prețul vine din câmpul public al variantei: moneda din setări și sume mari fără rotunjire", async () => {
    await withFeed(async ({ tx: t, build }) => {
      await product(t, { variants: [{ sku: "M-EUR", price: 4_999_999 }] });
      const item = bySku(await build(config({ currency: "EUR" }))).get("M-EUR");
      expect(item?.price).toBe("49999.99 EUR");
    });
  });
});

describe("feed: excluderi, fiecare cu motivul ei", () => {
  it("ciornă, arhivat, șters: nu intră; motivul apare în raport", async () => {
    await withFeed(async ({ tx: t, build }) => {
      const draft = await product(t, { status: "draft", variants: [{ sku: "X-DRAFT" }] });
      const archived = await product(t, { status: "archived", variants: [{ sku: "X-ARH" }] });
      const deleted = await product(t, {
        deletedAt: daysFromNow(-1),
        variants: [{ sku: "X-DEL" }],
      });
      const live = await product(t, { variants: [{ sku: "X-LIVE" }] });
      const result = await build();
      const skus = bySku(result);
      for (const sku of ["X-DRAFT", "X-ARH", "X-DEL"]) expect(skus.has(sku), sku).toBe(false);
      expect(skus.has("X-LIVE")).toBe(true);
      expect(reasonsOf(result, draft.id)).toEqual(["draft"]);
      expect(reasonsOf(result, archived.id)).toEqual(["archived"]);
      expect(reasonsOf(result, deleted.id)).toEqual(["deleted"]);
      expect(reasonsOf(result, live.id)).toEqual([]);
    });
  });

  it("produs programat în viitor (publishedAt peste ceasul injectat): nu intră", async () => {
    await withFeed(async ({ tx: t, build }) => {
      const later = await product(t, {
        publishedAt: daysFromNow(2),
        variants: [{ sku: "X-LATER" }],
      });
      const past = await product(t, {
        publishedAt: daysFromNow(-2),
        variants: [{ sku: "X-PAST" }],
      });
      const none = await product(t, { publishedAt: null, variants: [{ sku: "X-NULL" }] });
      const result = await build();
      expect(bySku(result).has("X-LATER")).toBe(false);
      expect(reasonsOf(result, later.id)).toEqual(["scheduled"]);
      expect(bySku(result).has("X-PAST")).toBe(true);
      expect(bySku(result).has("X-NULL")).toBe(true);
      expect(reasonsOf(result, past.id)).toEqual([]);
      expect(reasonsOf(result, none.id)).toEqual([]);
    });
  });

  it("digital: exclus implicit; intră cu setarea feed.includeDigital; voucherul cadou nu intră niciodată", async () => {
    await withFeed(async ({ tx: t, build }) => {
      const digital = await product(t, { type: "digital", variants: [{ sku: "X-DIG" }] });
      const voucher = await product(t, {
        type: "digital",
        isGiftVoucher: true,
        variants: [{ sku: "X-VOU" }],
      });
      const off = await build(config({ includeDigital: false }));
      expect(bySku(off).has("X-DIG")).toBe(false);
      expect(reasonsOf(off, digital.id)).toEqual(["digital"]);
      const on = await build(config({ includeDigital: true }));
      expect(bySku(on).has("X-DIG")).toBe(true);
      expect(reasonsOf(on, digital.id)).toEqual([]);
      for (const result of [off, on]) {
        expect(bySku(result).has("X-VOU")).toBe(false);
        expect(reasonsOf(result, voucher.id)).toEqual(["voucher"]);
      }
    });
  });

  it("fără preț (zero) sau fără imagine: fiecare iese, cu motivul lui", async () => {
    await withFeed(async ({ tx: t, build }) => {
      const free = await product(t, { variants: [{ sku: "X-ZERO", price: 0 }] });
      const noImage = await product(t, { image: false, variants: [{ sku: "X-NOIMG" }] });
      const result = await build();
      for (const sku of ["X-ZERO", "X-NOIMG"]) {
        expect(bySku(result).has(sku), sku).toBe(false);
      }
      expect(reasonsOf(result, free.id)).toEqual(["no_price"]);
      expect(reasonsOf(result, noImage.id)).toEqual(["no_image"]);
    });
  });

  it("promoția redusă la zero nu face din produs unul «gratuit»: iese ca fără preț", async () => {
    await withFeed(async ({ tx: t, build }) => {
      const p = await product(t, { variants: [{ sku: "X-SALE0", price: 10_000, salePrice: 0 }] });
      const result = await build();
      expect(bySku(result).has("X-SALE0")).toBe(false);
      expect(reasonsOf(result, p.id)).toEqual(["no_price"]);
    });
  });

  it("imaginea proprie a variantei înlocuiește lipsa imaginii produsului; fără niciuna, iese doar acea variantă", async () => {
    await withFeed(async ({ tx: t, build }) => {
      await product(t, {
        image: false,
        variants: [
          { sku: "X-OWN", option: "a", ownImage: true },
          { sku: "X-BARE", option: "b" },
        ],
      });
      const result = await build();
      expect(bySku(result).has("X-OWN")).toBe(true);
      expect(bySku(result).has("X-BARE")).toBe(false);
    });
  });

  it("vândut pe unitate de măsură cu pas de vânzare diferit de o unitate: prețul paginii nu e prețul bucății cumpărabile, deci iese", async () => {
    await withFeed(async ({ tx: t, build }) => {
      const stepped = await product(t, {
        saleStep: 25_000,
        priceBasis: "unit",
        variants: [{ sku: "X-STEP-UNIT" }],
      });
      const byStep = await product(t, {
        saleStep: 25_000,
        priceBasis: "step",
        variants: [{ sku: "X-STEP-STEP" }],
      });
      const plain = await product(t, { variants: [{ sku: "X-PLAIN" }] });
      const result = await build();
      expect(bySku(result).has("X-STEP-UNIT")).toBe(false);
      expect(reasonsOf(result, stepped.id)).toEqual(["price_per_measure"]);
      expect(bySku(result).has("X-STEP-STEP")).toBe(true);
      expect(reasonsOf(result, byStep.id)).toEqual([]);
      expect(bySku(result).has("X-PLAIN")).toBe(true);
      expect(reasonsOf(result, plain.id)).toEqual([]);
    });
  });

  it("variantele unui produs se evaluează fiecare separat", async () => {
    await withFeed(async ({ tx: t, build }) => {
      const p = await product(t, {
        variants: [
          { sku: "V-OK", option: "1" },
          { sku: "V-NOEAN", option: "2", ean: null },
          { sku: "V-ZERO", option: "3", price: 0 },
        ],
      });
      const result = await build();
      expect(bySku(result).has("V-OK")).toBe(true);
      expect(bySku(result).has("V-NOEAN")).toBe(true);
      expect(bySku(result).has("V-ZERO")).toBe(false);
      expect(
        result.excluded
          .filter((e) => e.productId === p.id)
          .map((e) => e.sku)
          .sort(),
      ).toEqual(["V-ZERO"]);
    });
  });
});

describe("feed: plafonul de plauzibilitate", () => {
  it("exact la plafon intră; cu 1 ban peste iese, cu motivul și prețul în raport", async () => {
    await withFeed(async ({ tx: t, build }) => {
      const atCap = await product(t, { variants: [{ sku: "C-LA", price: 1_000_000 }] });
      const over = await product(t, { variants: [{ sku: "C-PESTE", price: 1_000_001 }] });
      const result = await build(config({ maxPriceMinor: 1_000_000 }));
      expect(bySku(result).has("C-LA")).toBe(true);
      expect(reasonsOf(result, atCap.id)).toEqual([]);
      expect(bySku(result).has("C-PESTE")).toBe(false);
      expect(reasonsOf(result, over.id)).toEqual(["over_cap"]);
      expect(result.excluded.find((e) => e.productId === over.id)?.priceMinor).toBe(1_000_001);
    });
  });

  it("promoția mică NU ascunde un preț întreg absurd: se verifică și prețul tăiat", async () => {
    await withFeed(async ({ tx: t, build }) => {
      const p = await product(t, {
        variants: [{ sku: "C-TAIAT", price: 9_999_999, salePrice: 1_000 }],
      });
      const result = await build(config({ maxPriceMinor: 1_000_000 }));
      expect(bySku(result).has("C-TAIAT")).toBe(false);
      expect(reasonsOf(result, p.id)).toEqual(["over_cap"]);
    });
  });

  it("plafonul nu e scris în cod: altă valoare din setări, alt rezultat", async () => {
    await withFeed(async ({ tx: t, build }) => {
      await product(t, { variants: [{ sku: "C-MEDIU", price: 300_000 }] });
      expect(bySku(await build(config({ maxPriceMinor: 299_999 }))).has("C-MEDIU")).toBe(false);
      expect(bySku(await build(config({ maxPriceMinor: 300_000 }))).has("C-MEDIU")).toBe(true);
    });
  });
});

describe("feed: corespondența cu categoria Google", () => {
  it("categoria proprie, moștenirea de la părinte, fără corespondență (rămâne în feed, cu avertizare)", async () => {
    await withFeed(async ({ tx: t, build }) => {
      const root = await category(t, `rad-${uid()}`, "Rădăcină");
      const mid = await category(t, `${root.path}/mijloc`, "Mijloc");
      const leaf = await category(t, `${mid.path}/frunza`, "Frunză");
      const other = await category(t, `alta-${uid()}`, "Alta");
      await t.feedCategoryMapping.create({ data: { categoryId: root.id, googleCategory: "632" } });
      await t.feedCategoryMapping.create({
        data: { categoryId: mid.id, googleCategory: "Home & Garden > Pool & Spa" },
      });
      await product(t, { categoryId: mid.id, variants: [{ sku: "G-MID" }] });
      await product(t, { categoryId: leaf.id, variants: [{ sku: "G-LEAF" }] });
      const onlyRoot = await product(t, { categoryId: root.id, variants: [{ sku: "G-ROOT" }] });
      const none = await product(t, { categoryId: other.id, variants: [{ sku: "G-NONE" }] });
      const noCategory = await product(t, { variants: [{ sku: "G-NOCAT" }] });
      const result = await build();
      const items = bySku(result);
      expect(items.get("G-MID")?.googleProductCategory).toBe("Home & Garden > Pool & Spa");
      // frunza nu are corespondență proprie: moștenește de la cea mai apropiată (mijlocul), nu de la rădăcină
      expect(items.get("G-LEAF")?.googleProductCategory).toBe("Home & Garden > Pool & Spa");
      expect(items.get("G-ROOT")?.googleProductCategory).toBe("632");
      expect(items.get("G-LEAF")?.productType).toBe("Rădăcină > Mijloc > Frunză");
      for (const sku of ["G-NONE", "G-NOCAT"]) {
        expect(items.has(sku), sku).toBe(true);
        expect(items.get(sku)?.googleProductCategory).toBeNull();
      }
      expect(onlyRoot.id).toBeTruthy();
      const warned = new Set(
        result.warnings.filter((w) => w.code === "no_google_category").map((w) => w.productId),
      );
      expect(warned.has(none.id)).toBe(true);
      expect(warned.has(noCategory.id)).toBe(true);
      expect(warned.has(onlyRoot.id)).toBe(false);
      expect(result.warnings.every((w) => w.code === "no_google_category")).toBe(true);
    });
  });
});

describe("feed: avertizarea «fără categorie Google» doar pentru produsele care chiar sunt în feed", () => {
  it("un produs fără categorie și fără niciun rând în feed (de exemplu fără preț) nu primește avertizare", async () => {
    await withFeed(async ({ tx: t, build }) => {
      const out = await product(t, { variants: [{ sku: "W-OUT", price: 0 }] });
      const inFeed = await product(t, { variants: [{ sku: "W-IN" }] });
      const result = await build();
      const warned = new Set(result.warnings.map((w) => w.productId));
      expect(warned.has(inFeed.id)).toBe(true);
      expect(warned.has(out.id)).toBe(false);
    });
  });
});

describe("feed: cod de bare (EAN) lipsă sau invalid: produsul rămâne în feed, fără g:gtin", () => {
  const gtinCodes = (result: FeedBuild, productId: string) =>
    result.warnings
      .filter((w) => w.productId === productId && w.code !== "no_google_category")
      .map((w) => [w.code, w.sku]);
  const itemXml = (xml: string, sku: string): string =>
    xml.split("<item>").find((part) => part.includes(`<g:id>${sku}</g:id>`)) ?? "";

  it("fără EAN: în feed, identifier_exists=no, fără gtin și fără SKU pe post de MPN; avertizare", async () => {
    await withFeed(async ({ tx: t, build }) => {
      const p = await product(t, { variants: [{ sku: "G-NONE", ean: null }] });
      const result = await build();
      const xml = xmlOf(result);
      expect(bySku(result).get("G-NONE")).toMatchObject({ gtin: null, mpn: null });
      expect(itemXml(xml, "G-NONE")).toContain("<g:identifier_exists>no</g:identifier_exists>");
      expect(itemXml(xml, "G-NONE")).not.toContain("<g:gtin");
      expect(itemXml(xml, "G-NONE")).not.toContain("<g:mpn");
      expect(reasonsOf(result, p.id)).toEqual([]);
      expect(gtinCodes(result, p.id)).toEqual([["no_gtin", "G-NONE"]]);
      expect(xmlProblems(xml)).toEqual([]);
    });
  });

  it("fără EAN, dar cu cod de producător: MPN-ul real se trimite", async () => {
    await withFeed(async ({ tx: t, build }) => {
      await product(t, { variants: [{ sku: "G-MPN", ean: null, mpn: "FAB-77" }] });
      const result = await build();
      expect(bySku(result).get("G-MPN")).toMatchObject({ gtin: null, mpn: "FAB-77" });
      expect(itemXml(xmlOf(result), "G-MPN")).toContain("<g:mpn>FAB-77</g:mpn>");
    });
  });

  it("EAN cu cifra de control greșită: în feed fără gtin, cu avertizarea «invalid_gtin»", async () => {
    await withFeed(async ({ tx: t, build }) => {
      const p = await product(t, { variants: [{ sku: "G-BAD", ean: "4006381333932" }] });
      const result = await build();
      const xml = xmlOf(result);
      expect(bySku(result).get("G-BAD")).toMatchObject({ gtin: null, mpn: null });
      expect(itemXml(xml, "G-BAD")).toContain("<g:identifier_exists>no</g:identifier_exists>");
      expect(xml).not.toContain("4006381333932");
      expect(reasonsOf(result, p.id)).toEqual([]);
      expect(gtinCodes(result, p.id)).toEqual([["invalid_gtin", "G-BAD"]]);
    });
  });

  it("EAN valid: se trimite, fără identifier_exists și fără avertizare; niciun tag gol în tot feed-ul", async () => {
    await withFeed(async ({ tx: t, build }) => {
      const p = await product(t, { variants: [{ sku: "G-OK", ean: "4006381333931" }] });
      await product(t, { variants: [{ sku: "G-EMPTY", ean: null }] });
      const result = await build();
      const xml = xmlOf(result);
      expect(bySku(result).get("G-OK")).toMatchObject({ gtin: "4006381333931", mpn: "G-OK" });
      expect(itemXml(xml, "G-OK")).toContain("<g:gtin>4006381333931</g:gtin>");
      expect(itemXml(xml, "G-OK")).not.toContain("identifier_exists");
      expect(gtinCodes(result, p.id)).toEqual([]);
      expect(xml).not.toMatch(/<g:[a-z_]+\s*\/>|<g:([a-z_]+)>\s*<\/g:\1>/);
    });
  });

  it("variantă fără EAN și fără imagine: iese pentru imagine, fără avertizare de cod de bare", async () => {
    await withFeed(async ({ tx: t, build }) => {
      const p = await product(t, { image: false, variants: [{ sku: "G-NOIMG", ean: null }] });
      const result = await build();
      expect(reasonsOf(result, p.id)).toEqual(["no_image"]);
      expect(gtinCodes(result, p.id)).toEqual([]);
    });
  });
});

describe("feed: nimic intern nu iese", () => {
  it("costul de achiziție, prețul de partener și stocul exact (santinele cu valori recunoscute) lipsesc din XML", async () => {
    await withFeed(async ({ tx: t, build }) => {
      // costul 7.123,45 lei: un partener «cost_plus» de 12% ar plăti 7.123,45 × 1,12 × 1,21 = 9.653,85 lei
      const p = await product(t, {
        variants: [{ sku: "S-SENTINELA", price: 1_999_900, costPrice: 712_345 }],
      });
      const warehouse = await t.warehouse.findFirst({ where: { isDefault: true } });
      await t.inventoryItem.create({
        data: {
          variantId: p.variantIds[0] as string,
          warehouseId: (warehouse as { id: string }).id,
          physical: 7_777_7000n,
        },
      });
      const result = await build();
      const xml = xmlOf(result);
      expect(xml).toContain("<g:id>S-SENTINELA</g:id>");
      expect(xml).toContain("19999.00 RON");
      for (const forbidden of ["7123.45", "712345", "9653.85", "965385", "7777", "77777000"]) {
        expect(xml, forbidden).not.toContain(forbidden);
      }
      expect(JSON.stringify(result.items)).not.toMatch(/7123|712345|965385/);
    });
  });

  it("niciun câmp de cost, de stoc sau de grup în elementele din build", async () => {
    await withFeed(async ({ tx: t, build }) => {
      await product(t, { variants: [{ sku: "K-1", costPrice: 1234 }] });
      const keys = new Set(Object.keys((await build()).items[0] as object));
      expect(
        [...keys].filter((k) => /cost|stock|stoc|qty|quantity|customerGroup|partner/i.test(k)),
      ).toEqual([]);
    });
  });
});

describe("feed: stabilitate", () => {
  it("ordine deterministă și fiecare SKU o singură dată, chiar cu mai multe produse", async () => {
    await withFeed(async ({ tx: t, build }) => {
      for (let i = 0; i < 6; i += 1)
        await product(t, { variants: [{ sku: `O-${i}` }, { sku: `O-${i}-b`, option: "b" }] });
      const first = (await build()).items.map((i) => i.id);
      const second = (await build()).items.map((i) => i.id);
      expect(second).toEqual(first);
      expect(new Set(first).size).toBe(first.length);
      expect(first.length).toBe(12);
    });
  });
});

describe("feed: cache cu prețul schimbat în baza de date (ceas injectat)", () => {
  it("în intervalul de cache feed-ul rămâne cel vechi; după expirare reflectă prețul nou din baza de date", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await runBaseSeed(tx);
      const p = await product(tx, { variants: [{ sku: "T-CACHE", price: 19_900 }] });
      let clock = NOW.getTime();
      const service = new FeedService({
        reader: new FeedReader({
          db: tx,
          storage,
          now: () => new Date(clock),
          productPath: (slug) => `/produs/${slug}`,
        }),
        settings: {
          async getGroup(group: string) {
            const values: Record<string, unknown> = {
              general: { storeName: "Magazin", storeTagline: "" },
              regional: { currency: "RON" },
              catalog: { showSalePricing: true },
              inventory: { lowStockSteps: 2, defaultLeadTimeDays: 14 },
              feed: { maxPriceMinor: 5_000_000, cacheMinutes: 10, includeDigital: false },
            };
            return values[group] as never;
          },
        },
        baseUrl: "https://magazin.test",
        now: () => new Date(clock),
      });
      expect((await service.getFeed()).xml).toContain("<g:price>199.00 RON</g:price>");
      await tx.productVariant.update({
        where: { id: p.variantIds[0] as string },
        data: { price: 24_900 },
      });
      clock += 9 * 60_000;
      expect((await service.getFeed()).xml).toContain("<g:price>199.00 RON</g:price>");
      clock += 60_000;
      const fresh = (await service.getFeed()).xml;
      expect(fresh).toContain("<g:price>249.00 RON</g:price>");
      expect(fresh).not.toContain("199.00 RON");
    });
  });
});
