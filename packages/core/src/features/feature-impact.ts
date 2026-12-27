import { createPrismaPartsDiagramStore } from "../catalog/parts-diagram-service";
import type { Db } from "../db-tx";
import { readDisableBlockers, type ImpactLine } from "./disable-impact";
import type { FeatureKey } from "./registry";

/**
 * Ce arată ecranul «Funcții» înainte de oprire: motivele de refuz (`disable-impact.ts`) și, pentru celelalte funcții, ce rămâne
 * salvat în bază dar nu se mai vede cât funcția e oprită. Doar numere, fără date personale.
 */
export type NoticeCode =
  | "blog_posts"
  | "faq_published"
  | "reviews_approved"
  | "reviews_pending"
  | "review_requests_queued"
  | "wishlist_items"
  | "warehouse_stock"
  | "parts_diagrams"
  | "installation_open"
  | "newsletter_confirmed"
  | "newsletter_pending"
  | "cart_reminders_queued"
  | "portfolio_published";

export interface NoticeLine {
  code: NoticeCode;
  count: number;
}

export interface FeatureImpact {
  blockers: ImpactLine[];
  notices: NoticeLine[];
}

type Counter = (db: Db) => Promise<number>;

const NOTICES: Partial<Record<FeatureKey, ReadonlyArray<readonly [NoticeCode, Counter]>>> = {
  blog: [
    [
      "blog_posts",
      (db) => db.blogPost.count({ where: { status: { in: ["published", "scheduled"] } } }),
    ],
  ],
  faq: [["faq_published", (db) => db.faq.count({ where: { status: "published" } })]],
  reviews: [
    ["reviews_approved", (db) => db.review.count({ where: { status: "approved" } })],
    ["reviews_pending", (db) => db.review.count({ where: { status: "pending" } })],
    ["review_requests_queued", (db) => db.reviewRequest.count({ where: { status: "queued" } })],
  ],
  wishlist: [["wishlist_items", (db) => db.wishlistItem.count()]],
  multiWarehouse: [
    [
      "warehouse_stock",
      (db) =>
        db.inventoryItem.count({
          where: { physical: { gt: 0 }, warehouse: { isDefault: false } },
        }),
    ],
  ],
  // prin magazinul serviciului de fișe (nu direct prin delegatele Prisma); numărătoarea se cere doar cu funcția pornită
  partsDiagrams: [
    ["parts_diagrams", async (db) => (await createPrismaPartsDiagramStore(db).list()).length],
  ],
  installationRequests: [
    [
      "installation_open",
      (db) =>
        db.order.count({
          where: {
            installationStatus: { in: ["requested", "contacted", "scheduled"] },
            status: { not: "cancelled" },
          },
        }),
    ],
  ],
  newsletter: [
    [
      "newsletter_confirmed",
      (db) => db.newsletterSubscriber.count({ where: { status: "confirmed" } }),
    ],
    ["newsletter_pending", (db) => db.newsletterSubscriber.count({ where: { status: "pending" } })],
  ],
  portfolio: [
    ["portfolio_published", (db) => db.portfolioWork.count({ where: { status: "published" } })],
  ],
  abandonedCart: [
    [
      "cart_reminders_queued",
      (db) => db.abandonedCartReminder.count({ where: { status: "queued" } }),
    ],
  ],
};

export async function readFeatureImpact(
  db: Db,
  key: FeatureKey,
  now: Date,
): Promise<FeatureImpact> {
  const notices: NoticeLine[] = [];
  // pe rând: apelantul poate fi într-o tranzacție, care are o singură conexiune
  for (const [code, counter] of NOTICES[key] ?? []) {
    const count = await counter(db);
    if (count > 0) notices.push({ code, count });
  }
  return { blockers: await readDisableBlockers(db, key, now), notices };
}
