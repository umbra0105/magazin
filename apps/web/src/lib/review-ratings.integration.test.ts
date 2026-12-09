import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { REVIEWS_TAG, reviewProductTag, transitionReview } from "@ecom/core";
import { getDb } from "@ecom/db";
import {
  createCustomer,
  createProduct,
} from "../../../../packages/core/src/test-utils/review-fixtures";

/**
 * Faza 17b, vitrina pe Postgres și Redis reale: cu funcția `reviews` oprită nu se citește și nu se arată NIMIC (nici carduri, nici
 * pagina produsului); cu ea pornită, doar recenziile APROBATE, cu pragul din setări; o editare scoate recenzia imediat; cache-ul
 * are etichetele așteptate (liste: `reviews`; pagina produsului: și `reviews:product:<id>`). `unstable_cache` e înlocuit de o
 * trecere directă care ține minte opțiunile (Next nu are cache de date în Vitest).
 */
const recorded: { keyParts: string[]; tags: string[] }[] = [];
vi.mock("next/cache", () => ({
  unstable_cache: (
    fn: (...args: never[]) => unknown,
    keyParts: string[],
    options: { tags?: string[] },
  ) => {
    recorded.push({ keyParts: keyParts ?? [], tags: options?.tags ?? [] });
    return fn;
  },
  revalidateTag: () => undefined,
}));

const { readCardRatings, readProductReviews } = await import("./review-ratings");
const { getFeatureFlags, getSettings } = await import("./services");
// cititorul cardurilor se creează la încărcarea modulului: opțiunile lui se păstrează înainte ca testele să golească lista
const atLoad = [...recorded];

const db = getDb();
const created: { productIds: string[]; userIds: string[] } = { productIds: [], userIds: [] };
const staff = { kind: "staff", userId: "staff_test" } as const;

afterAll(async () => {
  await db.product.deleteMany({ where: { id: { in: created.productIds } } });
  await db.user.deleteMany({ where: { id: { in: created.userIds } } });
  await db.featureFlag.deleteMany();
  await getFeatureFlags().invalidate();
  await getSettings().set("reviews.minCountToShow", 1);
  await db.$disconnect();
});

beforeEach(async () => {
  recorded.length = 0;
  await db.featureFlag.deleteMany();
  await getFeatureFlags().invalidate();
  await getSettings().set("reviews.minCountToShow", 1);
});

async function productWithReviews(ratings: { rating: number; status: "approved" | "pending" }[]) {
  const product = await createProduct(db);
  created.productIds.push(product.id);
  const ids: string[] = [];
  for (const entry of ratings) {
    const customer = await createCustomer(db);
    created.userIds.push(customer.id);
    const review = await db.review.create({
      select: { id: true },
      data: {
        productId: product.id,
        customerId: customer.id,
        rating: entry.rating,
        body: `Recenzie ${entry.rating} stele, suficient de lungă.`,
        displayName: "Maria P.",
      },
    });
    if (entry.status === "approved") {
      await transitionReview(db, { reviewId: review.id, to: "approved", actor: staff });
    }
    ids.push(review.id);
  }
  return { product, reviewIds: ids };
}

const enable = async () => {
  await getFeatureFlags().setEnabled("reviews", true);
};

describe("cu funcția «reviews» oprită nu se arată nimic", () => {
  it("nici evaluările de pe carduri, nici pagina produsului, deși există recenzii aprobate", async () => {
    const { product } = await productWithReviews([{ rating: 5, status: "approved" }]);
    expect(await getFeatureFlags().isEnabled("reviews")).toBe(false);
    expect((await readCardRatings([product.id])).size).toBe(0);
    expect(await readProductReviews(product.id, "newest", 1)).toBeNull();
    // nici măcar nu se creează cititoare din cache
    expect(recorded).toEqual([]);
  });

  it("oprirea după pornire e imediată (cache-ul flag-urilor se invalidează)", async () => {
    const { product } = await productWithReviews([{ rating: 4, status: "approved" }]);
    await enable();
    expect((await readCardRatings([product.id])).size).toBe(1);
    expect(await readProductReviews(product.id, "newest", 1)).not.toBeNull();
    await getFeatureFlags().setEnabled("reviews", false);
    expect((await readCardRatings([product.id])).size).toBe(0);
    expect(await readProductReviews(product.id, "newest", 1)).toBeNull();
  });
});

describe("cu funcția pornită: doar recenziile aprobate", () => {
  it("cardul: media din sumar, doar aprobate; pragul din setări; fără N+1 (o interogare pentru toată lista)", async () => {
    await enable();
    const [a, b, none] = [
      await productWithReviews([
        { rating: 5, status: "approved" },
        { rating: 4, status: "approved" },
        { rating: 1, status: "pending" },
      ]),
      await productWithReviews([{ rating: 3, status: "approved" }]),
      await productWithReviews([{ rating: 1, status: "pending" }]),
    ];
    const ids = [a.product.id, b.product.id, none.product.id];
    const ratings = await readCardRatings(ids);
    expect(ratings.get(a.product.id)).toEqual({ tenths: 45, count: 2 });
    expect(ratings.get(b.product.id)).toEqual({ tenths: 30, count: 1 });
    expect(ratings.has(none.product.id)).toBe(false); // în așteptare nu contează
    // pragul: doar produsele cu cel puțin 2 recenzii aprobate
    await getSettings().set("reviews.minCountToShow", 2);
    const strict = await readCardRatings(ids);
    expect([...strict.keys()]).toEqual([a.product.id]);
    // o singură citire în cache pentru toată lista, cu eticheta `reviews`
    const card = atLoad.filter((entry) => entry.keyParts.includes("review-card-ratings"));
    expect(card).toHaveLength(1);
    expect(card[0]?.tags).toEqual([REVIEWS_TAG]);
  });

  it("pagina produsului: lista aprobată, histograma; etichetă de cache per produs", async () => {
    await enable();
    const { product } = await productWithReviews([
      { rating: 5, status: "approved" },
      { rating: 2, status: "approved" },
      { rating: 4, status: "pending" },
    ]);
    const data = await readProductReviews(product.id, "best", 1);
    expect(data?.view.items.map((item) => item.rating)).toEqual([5, 2]);
    expect(data?.summary).toMatchObject({ count: 2, ratingSum: 7, averageTenths: 35 });
    expect(data?.summary.distribution).toEqual({ 1: 0, 2: 1, 3: 0, 4: 0, 5: 1 });
    const page = recorded.find((entry) => entry.keyParts.includes("review-product-page"));
    expect(page?.keyParts).toContain(product.id);
    expect(page?.tags).toEqual([REVIEWS_TAG, reviewProductTag(product.id)]);
    expect(JSON.stringify(data)).not.toContain("customerId");
  });

  it("o recenzie editată sau retrasă dispare imediat din pagină și din medie", async () => {
    await enable();
    const { product, reviewIds } = await productWithReviews([
      { rating: 5, status: "approved" },
      { rating: 1, status: "approved" },
    ]);
    expect((await readProductReviews(product.id, "newest", 1))?.view.total).toBe(2);
    await transitionReview(db, {
      reviewId: reviewIds[1] as string,
      to: "rejected",
      actor: staff,
      reason: "spam",
    });
    const after = await readProductReviews(product.id, "newest", 1);
    expect(after?.view.total).toBe(1);
    expect(after?.summary).toMatchObject({ count: 1, averageTenths: 50 });
    expect((await readCardRatings([product.id])).get(product.id)).toEqual({ tenths: 50, count: 1 });
  });
});
