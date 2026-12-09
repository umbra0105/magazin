import { inTx, type Db } from "../db-tx";
import { enqueueDispatches } from "../email/dispatch";
import { DELIVERY_EVENT_TYPES, resolveDeliveredAt } from "../returns/return-delivery";
import { issueUnsubscribeToken } from "./review-unsubscribe";
import { readReviewSettings, type ReviewSettingsWithFlag } from "./review-settings";

/**
 * Cererea automată de recenzie, după livrare (Faza 17b). Un job periodic alege comenzile livrate acum cel puțin
 * `reviews.requestDelayDays` și cel mult `reviews.requestMaxAgeDays` zile (frâna: comenzile mai vechi nu inundă clienții când
 * funcția se pornește), ale clienților cu cont și email verificat, care nu s-au dezabonat, cu cel puțin un produs încă neevaluat;
 * pune UN rând `ReviewRequest` (unic pe comandă) și emailul în outbox, în aceeași tranzacție, niciodată sincron. Cu flag-ul `reviews`
 * sau `reviews.requestsEnabled` oprite nu face nimic. Idempotent: a doua rulare nu mai găsește nimic de trimis.
 */
export const REVIEW_REQUEST_TEMPLATE = "marketing.review_request";

const DAY_MS = 86_400_000;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EXCLUDED_ORDER_STATUSES = ["cancelled", "returned", "draft"] as const;
const EXCLUDED_FULFILLMENT = ["cancelled", "returned"] as const;
const CANDIDATES_MAX = 2_000;
const BATCH = 200;
const NAMES_IN_EMAIL = 3;

export interface ReviewRequestRun {
  queued: number;
  skipped: number;
  failed: number;
  more: boolean;
}

interface OrderProducts {
  customerId: string;
  products: { id: string; title: string }[];
}

/** Produsele active ale comenzii pe care clientul nu le-a evaluat încă (în ordinea liniilor, fără dubluri). */
async function unreviewedProducts(
  db: Db,
  orderId: string,
  customerId: string,
): Promise<OrderProducts["products"]> {
  const lines = await db.orderLine.findMany({
    where: { orderId, variantId: { not: null } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      variant: { select: { product: { select: { id: true, title: true, status: true } } } },
    },
  });
  const products = new Map<string, { id: string; title: string }>();
  for (const line of lines) {
    const product = line.variant?.product;
    if (product && product.status === "active" && !products.has(product.id)) {
      products.set(product.id, { id: product.id, title: product.title });
    }
  }
  if (products.size === 0) return [];
  const reviewed = new Set(
    (
      await db.review.findMany({
        where: { customerId, productId: { in: [...products.keys()] } },
        select: { productId: true },
      })
    ).map((row) => row.productId),
  );
  return [...products.values()].filter((product) => !reviewed.has(product.id));
}

/** Pune în coadă cererile de recenzie care se cuvin acum. Doar cu `flagEnabled` și `settings.requestsEnabled` pornite. */
export async function sendReviewRequests(
  db: Db,
  options: {
    now: Date;
    settings: Pick<
      ReviewSettingsWithFlag,
      "requestsEnabled" | "requestDelayDays" | "requestMaxAgeDays"
    > & {
      featureOn?: boolean;
    };
    /** Flag-ul `reviews` (citit de apelant). */
    flagEnabled: boolean;
    limit?: number;
  },
): Promise<ReviewRequestRun> {
  const result: ReviewRequestRun = { queued: 0, skipped: 0, failed: 0, more: false };
  const { settings, now } = options;
  if (!options.flagEnabled || !settings.requestsEnabled) return result;
  const latest = new Date(now.getTime() - settings.requestDelayDays * DAY_MS);
  const earliest = new Date(now.getTime() - settings.requestMaxAgeDays * DAY_MS);
  // fereastră goală sau inversată: nu se trimite nimic (frâna nu se poate ocoli printr-un interval greșit)
  if (earliest.getTime() > latest.getTime()) return result;
  const limit = options.limit ?? BATCH;

  const candidates = await db.order.findMany({
    where: {
      customerId: { not: null },
      reviewRequest: null,
      status: { notIn: [...EXCLUDED_ORDER_STATUSES] },
      fulfillmentStatus: { notIn: [...EXCLUDED_FULFILLMENT] },
      OR: [
        {
          shipments: {
            some: {
              kind: "outbound",
              status: "delivered",
              deliveredAt: { gte: earliest, lte: latest },
            },
          },
        },
        {
          events: {
            some: {
              type: { in: [...DELIVERY_EVENT_TYPES] },
              createdAt: { gte: earliest, lte: latest },
            },
          },
        },
      ],
    },
    orderBy: [{ placedAt: "asc" }, { id: "asc" }],
    take: CANDIDATES_MAX,
    select: { id: true, customerId: true },
  });
  if (candidates.length === 0) return result;

  const customerIds = [
    ...new Set(candidates.flatMap((order) => (order.customerId ? [order.customerId] : []))),
  ];
  const [users, optedOut] = await Promise.all([
    db.user.findMany({
      where: { id: { in: customerIds }, emailVerified: true, anonymizedAt: null },
      select: { id: true, email: true },
    }),
    db.reviewRequestOptOut.findMany({
      where: { customerId: { in: customerIds } },
      select: { customerId: true },
    }),
  ]);
  const emailOf = new Map(users.map((user) => [user.id, user.email.trim().toLowerCase()]));
  const blocked = new Set(optedOut.map((row) => row.customerId));

  let processed = 0;
  for (const order of candidates) {
    const customerId = order.customerId;
    if (!customerId || blocked.has(customerId)) continue;
    const recipient = emailOf.get(customerId);
    if (!recipient || !EMAIL_SHAPE.test(recipient)) continue;
    if (processed >= limit) {
      result.more = true;
      break;
    }
    try {
      // prima livrare consemnată trebuie să cadă în fereastră (altfel comanda a depășit-o deja)
      const deliveredAt = await resolveDeliveredAt(db, order.id);
      if (
        !deliveredAt ||
        deliveredAt.getTime() < earliest.getTime() ||
        deliveredAt.getTime() > latest.getTime()
      )
        continue;
      processed += 1;
      const open = await unreviewedProducts(db, order.id, customerId);
      if (open.length === 0) {
        const created = await db.reviewRequest.createMany({
          data: [
            { orderId: order.id, customerId, status: "skipped", skipReason: "nothing_to_review" },
          ],
          skipDuplicates: true,
        });
        if (created.count > 0) result.skipped += 1;
        continue;
      }
      const queued = await inTx(db, async (tx) => {
        const created = await tx.reviewRequest.createMany({
          data: [{ orderId: order.id, customerId }],
          skipDuplicates: true,
        });
        if (created.count === 0) return false;
        await enqueueDispatches(tx, [
          {
            template: REVIEW_REQUEST_TEMPLATE,
            eventKey: `review-request:${order.id}`,
            recipient,
            audience: "customer",
            data: { orderId: order.id },
          },
        ]);
        return true;
      });
      if (queued) result.queued += 1;
    } catch {
      result.failed += 1;
    }
  }
  return result;
}

/**
 * Aduce `ReviewRequest` la zi după soarta emailului din outbox: `sent` (cu momentul trimiterii) sau `skipped` (emailul a fost
 * omis sau a eșuat definitiv). Nu retrimite nimic: o cerere nu se mai reface pentru aceeași comandă.
 */
export async function reconcileReviewRequests(
  db: Db,
  now: Date,
): Promise<{ sent: number; skipped: number }> {
  const out = { sent: 0, skipped: 0 };
  const queued = await db.reviewRequest.findMany({
    where: { status: "queued" },
    orderBy: { createdAt: "asc" },
    take: BATCH,
    select: { id: true, orderId: true },
  });
  if (queued.length === 0) return out;
  const dispatches = await db.emailDispatch.findMany({
    where: {
      template: REVIEW_REQUEST_TEMPLATE,
      eventKey: { in: queued.map((request) => `review-request:${request.orderId}`) },
    },
    select: { eventKey: true, status: true, sentAt: true },
  });
  const byKey = new Map(dispatches.map((dispatch) => [dispatch.eventKey, dispatch]));
  for (const request of queued) {
    const dispatch = byKey.get(`review-request:${request.orderId}`);
    if (!dispatch) continue;
    if (dispatch.status === "sent") {
      const updated = await db.reviewRequest.updateMany({
        where: { id: request.id, status: "queued" },
        data: { status: "sent", sentAt: dispatch.sentAt ?? now },
      });
      out.sent += updated.count;
    } else if (dispatch.status === "skipped" || dispatch.status === "failed") {
      const updated = await db.reviewRequest.updateMany({
        where: { id: request.id, status: "queued" },
        data: {
          status: "skipped",
          skipReason: dispatch.status === "failed" ? "email_failed" : "email_skipped",
        },
      });
      out.skipped += updated.count;
    }
  }
  return out;
}

export interface ReviewRequestEmail {
  kind: "ready";
  to: string;
  /** Variabilele șablonului (cele din catalogul `marketing.review_request`). */
  vars: { client: string; numar: string; produse: string; link: string; dezabonare: string };
}

/**
 * Datele emailului, citite în momentul TRIMITERII (nu al punerii în coadă): se reverifică totul. Un email care nu mai are rost
 * (funcția oprită, clientul dezabonat, anonimizat sau cu emailul schimbat, comanda anulată sau returnată, toate produsele deja
 * evaluate) se omite. Jetonul de dezabonare se emite aici, nu se păstrează nicăieri.
 */
export async function prepareReviewRequestEmail(
  db: Db,
  input: { orderId: string; recipient: string; appKey: string; appUrl: string; now: Date },
): Promise<ReviewRequestEmail | { kind: "skip"; reason: string }> {
  const settings = await readReviewSettings(db);
  if (!settings.featureOn || !settings.requestsEnabled)
    return { kind: "skip", reason: "funcția recenziilor e oprită" };
  const request = await db.reviewRequest.findUnique({
    where: { orderId: input.orderId },
    select: { id: true, customerId: true },
  });
  if (!request) return { kind: "skip", reason: "cererea de recenzie nu mai există" };
  const [user, optOut, order] = await Promise.all([
    db.user.findUnique({
      where: { id: request.customerId },
      select: { name: true, email: true, emailVerified: true, anonymizedAt: true },
    }),
    db.reviewRequestOptOut.findUnique({
      where: { customerId: request.customerId },
      select: { id: true },
    }),
    db.order.findUnique({
      where: { id: input.orderId },
      select: { number: true, status: true, fulfillmentStatus: true },
    }),
  ]);
  if (
    !user ||
    !user.emailVerified ||
    user.anonymizedAt !== null ||
    user.email.trim().toLowerCase() !== input.recipient
  ) {
    return { kind: "skip", reason: "destinatarul nu mai e titularul contului verificat" };
  }
  if (optOut) return { kind: "skip", reason: "clientul s-a dezabonat" };
  if (
    !order ||
    (EXCLUDED_ORDER_STATUSES as readonly string[]).includes(order.status) ||
    (EXCLUDED_FULFILLMENT as readonly string[]).includes(order.fulfillmentStatus)
  ) {
    return { kind: "skip", reason: "comanda e anulată sau returnată" };
  }
  const open = await unreviewedProducts(db, input.orderId, request.customerId);
  if (open.length === 0) return { kind: "skip", reason: "toate produsele sunt deja evaluate" };
  const base = new URL(input.appUrl).origin;
  const expiresAt = new Date(input.now.getTime() + settings.unsubscribeValidDays * DAY_MS);
  const names = open.slice(0, NAMES_IN_EMAIL).map((product) => product.title);
  return {
    kind: "ready",
    to: input.recipient,
    vars: {
      client: user.name,
      numar: order.number,
      produse: names.join(", "),
      link: `${base}/cont/recenzii`,
      dezabonare: `${base}/dezabonare-recenzii/${issueUnsubscribeToken(input.appKey, request.id, expiresAt)}`,
    },
  };
}
