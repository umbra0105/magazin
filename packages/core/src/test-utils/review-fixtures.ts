import { randomUUID } from "node:crypto";
import type { Db } from "../db-tx";
import { ReviewService, lockSummary, transitionReviewInTx } from "../reviews";
import type { ReviewServiceDeps, ReviewSettings } from "../reviews/review-service";
import { settingGroups } from "../settings/registry";
import type { TestTx } from "./rollback";

/**
 * Fixture-uri pentru testele recenziilor (Faza 17b). Totul se creează în tranzacția de test (anulată la sfârșit), fără date de
 * seed: clienți, produse cu o variantă, comenzi cu o linie și o livrare consemnată. Datele sunt RELATIVE la `Date.now()`.
 */
export const uid = (): string => randomUUID().replaceAll("-", "").slice(0, 12);

export interface TestCustomer {
  id: string;
  email: string;
  name: string;
}

export async function createCustomer(
  tx: TestTx,
  over: { name?: string; emailVerified?: boolean } = {},
): Promise<TestCustomer> {
  const id = `c_${uid()}`;
  const email = `client-${uid()}@exemplu.test`;
  const name = over.name ?? "Maria Popescu";
  await tx.user.create({
    data: { id, name, email, emailVerified: over.emailVerified ?? true },
  });
  return { id, email, name };
}

export interface TestProduct {
  id: string;
  slug: string;
  variantId: string;
}

export async function createProduct(
  tx: TestTx,
  over: { status?: string; type?: string } = {},
): Promise<TestProduct> {
  const slug = `produs-${uid()}`;
  const product = await tx.product.create({
    data: {
      slug,
      title: "Pompă de probă",
      status: over.status ?? "active",
      type: over.type ?? "physical",
    },
    select: { id: true },
  });
  const variant = await tx.productVariant.create({
    data: { productId: product.id, sku: `SKU-${uid()}`, price: 10_000, isDefault: true },
    select: { id: true },
  });
  return { id: product.id, slug, variantId: variant.id };
}

export interface OrderShape {
  customerId: string;
  email: string;
  /// Produsele comenzii (o linie pe produs, pe prima lui variantă).
  products: { variantId: string; digital?: boolean }[];
  status?: string;
  paymentStatus?: string;
  fulfillmentStatus?: string;
  /// Momentul livrării consemnate (expediere livrată). Omis = nelivrată.
  deliveredAt?: Date;
  placedAt?: Date;
}

const RATE = 2100;

/** O comandă minimă și coerentă (totaluri, TVA) cu linii pe variantele date și, opțional, o livrare consemnată. */
export async function createOrder(tx: TestTx, shape: OrderShape): Promise<{ id: string }> {
  const channel = await tx.salesChannel.create({ data: { code: `t_${uid()}`, name: "Canal" } });
  const lineTotal = 10_000;
  const lineTax = Math.round((lineTotal * RATE) / (10_000 + RATE));
  const count = shape.products.length;
  const order = await tx.order.create({
    select: { id: true },
    data: {
      number: `T-${uid()}`,
      channelId: channel.id,
      customerId: shape.customerId,
      email: shape.email,
      phone: "0722000000",
      status: shape.status ?? "completed",
      paymentStatus: shape.paymentStatus ?? "paid",
      fulfillmentStatus:
        shape.fulfillmentStatus ?? (shape.deliveredAt === undefined ? "unfulfilled" : "delivered"),
      subtotalMinor: lineTotal * count,
      shippingMinor: 0,
      taxMinor: lineTax * count,
      totalMinor: lineTotal * count,
      taxRateBps: RATE,
      shippingMethodCode: "courier",
      shippingSnapshot: {},
      paymentMethod: "cod",
      termsAcceptedAt: new Date(),
      termsConsentText: "Sunt de acord",
      termsConsentVersion: "t",
      idempotencyKey: randomUUID(),
      ...(shape.status === "cancelled" && { cancelledAt: new Date() }),
      ...(shape.placedAt && { placedAt: shape.placedAt }),
    },
  });
  for (const [index, product] of shape.products.entries()) {
    await tx.orderLine.create({
      data: {
        orderId: order.id,
        variantId: product.variantId,
        sku: `K-${uid()}-${index}`,
        title: "Produs",
        quantity: 10_000n,
        unitSymbol: "buc",
        unitDecimals: 0,
        unitPriceMinor: lineTotal,
        lineTotalMinor: lineTotal,
        netMinor: lineTotal - lineTax,
        taxMinor: lineTax,
        taxRateBps: RATE,
        stockState: "in_stock",
        shippingClass: "standard",
        productSnapshot: {},
        isDigital: product.digital ?? false,
      },
    });
  }
  if (shape.deliveredAt) {
    await tx.shipment.create({
      data: {
        orderId: order.id,
        mode: "manual",
        carrier: "Curier de probă",
        awb: `AWB-${uid()}`,
        status: "delivered",
        deliveredAt: shape.deliveredAt,
      },
    });
  }
  return order;
}

export const daysAgo = (days: number, now: number = Date.now()): Date =>
  new Date(now - days * 86_400_000);

/** Setările recenziilor cu valorile implicite din registru, cu ce vrea testul schimbat. */
export function reviewSettings(over: Partial<ReviewSettings> = {}): ReviewSettings {
  const base = Object.fromEntries(
    Object.entries(settingGroups.reviews).map(([key, schema]) => [key, schema.parse(undefined)]),
  ) as ReviewSettings;
  return { ...base, ...over };
}

/** Serviciul recenziilor peste baza (sau tranzacția) dată, cu ceasul și setările injectate. */
export function makeReviewService(
  db: Db,
  options: {
    settings?: Partial<ReviewSettings>;
    now?: () => Date;
    onPublicChange?: ReviewServiceDeps["onPublicChange"];
  } = {},
): ReviewService {
  return new ReviewService({
    db,
    getSettings: async () => reviewSettings(options.settings),
    anonymousLabel: "Anonim",
    ...(options.now && { now: options.now }),
    ...(options.onPublicChange && { onPublicChange: options.onPublicChange }),
  });
}

/** O recenzie aprobată direct (pentru teste de sumar, vitrină, editare), prin mașina de stări. */
export async function createApprovedReview(
  tx: TestTx,
  input: { productId: string; customerId: string; rating: number; body?: string },
): Promise<{ id: string }> {
  const review = await tx.review.create({
    select: { id: true },
    data: {
      productId: input.productId,
      customerId: input.customerId,
      rating: input.rating,
      body: input.body ?? "Recenzie de probă, suficient de lungă.",
      displayName: "Maria P.",
    },
  });
  await lockSummary(tx, input.productId);
  await transitionReviewInTx(tx, {
    reviewId: review.id,
    to: "approved",
    actor: { kind: "staff", userId: `staff_${uid()}` },
  });
  return review;
}
