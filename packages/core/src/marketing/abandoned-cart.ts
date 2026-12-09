import { ABANDONED_CART_STEPS, type AbandonedCartStep } from "@ecom/shared/marketing-constants";
import { isSellable } from "../catalog/product-lifecycle-rules";
import { inTx, type Db } from "../db-tx";
import { enqueueDispatches } from "../email/dispatch";
import { availabilityOfSource } from "../inventory/stock-overview";
import { createPrismaStockOverviewStore } from "../inventory/stock-overview-store";
import { getSettingSchema } from "../settings/registry";
import { readAbandonedCartSettings, type AbandonedCartSettings } from "./abandoned-cart-settings";
import { unsubscribeHeaders } from "./newsletter-prepare";
import { issueNewsletterUnsubscribeToken } from "./newsletter-tokens";

/**
 * Coșul abandonat (Faza 17c, flag `abandonedCart`): până la trei mementouri către un client cu CONT, email verificat și acord valid
 * de marketing (`CustomerPreference.marketingOptIn` și abonat confirmat), cu un coș nemodificat de cel puțin `stepsMinutes[0]`
 * minute, fără nicio comandă plasată de el după ultima modificare a coșului.
 *
 *  - **Episod**: începe la ultima modificare a coșului (`episodeAt = Cart.updatedAt`). Orice modificare, o comandă plasată sau
 *    ștergerea coșului îl închid: pașii rămași nu mai pleacă (se reverifică la trimitere). Pașii se numără de la `episodeAt`.
 *  - **Idempotență**: `AbandonedCartReminder` e unic pe (coș, pas, episod); emailul intră în outbox în aceeași tranzacție cu rândul,
 *    niciodată sincron. O rulare dublă sau simultană nu poate trimite același pas de două ori.
 *  - **Fără rafală**: dacă la rulare sunt datorați mai mulți pași (lucrătorul a stat oprit), pleacă doar cel mai mare, iar ceilalți
 *    se consemnează «depășiți» (`superseded`).
 *  - **Pauză între serii**: după un memento trimis, niciun episod NOU al aceluiași client nu primește nimic cel puțin
 *    `minDaysBetweenSeries` zile.
 *  - **Reverificare la trimitere** (`prepareAbandonedCartEmail`): funcția, acordul, coșul, comanda, produsele: orice a căzut între timp
 *    omite emailul.
 *  - Emailul numește cel mult 3 produse, fără prețuri și fără cupon; are linkul de dezabonare.
 */
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const BATCH = 200;
const NAMES_IN_EMAIL = 3;

export const ABANDONED_CART_TEMPLATES = [
  "marketing.abandoned_cart_1",
  "marketing.abandoned_cart_2",
  "marketing.abandoned_cart_3",
] as const;

export const abandonedCartTemplate = (step: AbandonedCartStep): string =>
  ABANDONED_CART_TEMPLATES[step - 1] ?? ABANDONED_CART_TEMPLATES[0];

export const abandonedCartEventKey = (cartId: string, step: number, episodeAt: Date): string =>
  `abandoned-cart:${cartId}:${step}:${episodeAt.getTime()}`;

export interface AbandonedCartRun {
  queued: number;
  skipped: number;
  failed: number;
  more: boolean;
}

type SkipReason =
  | "superseded"
  | "series_pause"
  | "order_placed"
  | "nothing_purchasable"
  | "consent_missing"
  | "cart_changed"
  | "too_old"
  | "email_failed"
  | "email_skipped";

interface StockDefaults {
  defaultLowStockSteps: number;
  defaultLeadTimeDays: number;
}

async function readStockDefaults(db: Db): Promise<StockDefaults> {
  const rows = await db.setting.findMany({
    where: { key: { in: ["inventory.lowStockSteps", "inventory.defaultLeadTimeDays"] } },
    select: { key: true, value: true },
  });
  const value = (key: string): number => {
    const schema = getSettingSchema(key)!;
    const stored = rows.find((row) => row.key === key);
    const parsed = stored ? schema.safeParse(stored.value) : null;
    return (parsed?.success ? parsed.data : schema.parse(undefined)) as number;
  };
  return {
    defaultLowStockSteps: value("inventory.lowStockSteps"),
    defaultLeadTimeDays: value("inventory.defaultLeadTimeDays"),
  };
}

/**
 * Produsele încă disponibile pentru cumpărare din coș, în ordinea liniilor, fără dubluri. Aceeași regulă ca în coș: produs vandabil
 * (activ, nesters) și variantă disponibilă după regula comună de disponibilitate; fără stoc simulat aici.
 */
async function purchasableProducts(db: Db, cartId: string): Promise<string[]> {
  const items = await db.cartItem.findMany({
    where: { cartId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      variantId: true,
      variant: {
        select: { product: { select: { id: true, title: true, status: true, deletedAt: true } } },
      },
    },
  });
  if (items.length === 0) return [];
  const store = createPrismaStockOverviewStore(db);
  const warehouse = await store.defaultWarehouse();
  if (!warehouse) return [];
  const defaults = await readStockDefaults(db);
  const titles = new Map<string, string>();
  for (const item of items) {
    const product = item.variant.product;
    if (!isSellable(product) || titles.has(product.id)) continue;
    const source = await store.getSource(item.variantId, warehouse.id);
    if (!source) continue;
    if (!availabilityOfSource(source, defaults).purchasable) continue;
    titles.set(product.id, product.title);
  }
  return [...titles.values()];
}

interface CartFacts {
  userId: string;
  email: string;
  name: string;
  subscriberId: string;
  products: string[];
}

type Verdict = { ok: true; facts: CartFacts } | { ok: false; reason: SkipReason };

/**
 * Starea de ACUM a unui episod: acordul, contul, coșul (nemodificat de la `episodeAt`), comanda și produsele. Folosită și la
 * punerea în coadă, și la trimitere.
 */
async function judgeEpisode(
  db: Db,
  input: {
    cartId: string;
    userId: string;
    episodeAt: Date;
    now: Date;
    settings: AbandonedCartSettings;
  },
): Promise<Verdict> {
  const { cartId, userId, episodeAt, now, settings } = input;
  const cart = await db.cart.findUnique({
    where: { id: cartId },
    select: { userId: true, updatedAt: true, expiresAt: true, _count: { select: { items: true } } },
  });
  if (
    !cart ||
    cart.userId !== userId ||
    cart.updatedAt.getTime() !== episodeAt.getTime() ||
    cart.expiresAt.getTime() <= now.getTime() ||
    cart._count.items === 0
  ) {
    return { ok: false, reason: "cart_changed" };
  }
  if (now.getTime() - episodeAt.getTime() > settings.maxCartAgeDays * DAY_MS) {
    return { ok: false, reason: "too_old" };
  }
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      name: true,
      emailVerified: true,
      anonymizedAt: true,
      preference: { select: { marketingOptIn: true } },
      newsletterSubscriber: { select: { id: true, status: true } },
    },
  });
  if (
    !user ||
    !user.emailVerified ||
    user.anonymizedAt !== null ||
    user.preference?.marketingOptIn !== true ||
    user.newsletterSubscriber?.status !== "confirmed"
  ) {
    return { ok: false, reason: "consent_missing" };
  }
  const ordered = await db.order.findFirst({
    where: { customerId: userId, placedAt: { gt: episodeAt }, status: { not: "draft" } },
    select: { id: true },
  });
  if (ordered) return { ok: false, reason: "order_placed" };
  const products = await purchasableProducts(db, cartId);
  if (products.length === 0) return { ok: false, reason: "nothing_purchasable" };
  return {
    ok: true,
    facts: {
      userId,
      email: user.email.trim().toLowerCase(),
      name: user.name,
      subscriberId: user.newsletterSubscriber.id,
      products,
    },
  };
}

/** Pune în coadă mementourile care se cuvin acum. Doar cu `settings.featureOn`. Idempotent; sigur la rulări simultane. */
export async function queueAbandonedCartReminders(
  db: Db,
  options: { now: Date; settings: AbandonedCartSettings; limit?: number },
): Promise<AbandonedCartRun> {
  const result: AbandonedCartRun = { queued: 0, skipped: 0, failed: 0, more: false };
  const { now, settings } = options;
  if (!settings.featureOn) return result;
  const steps = settings.stepsMinutes;
  const firstDue = new Date(now.getTime() - (steps[0] ?? 60) * MINUTE_MS);
  const oldest = new Date(now.getTime() - settings.maxCartAgeDays * DAY_MS);
  // fereastră goală sau inversată: nu se trimite nimic (frâna nu se poate ocoli printr-un interval greșit)
  if (oldest.getTime() > firstDue.getTime()) return result;
  const limit = options.limit ?? BATCH;

  const carts = await db.cart.findMany({
    where: {
      userId: { not: null },
      updatedAt: { lte: firstDue, gte: oldest },
      expiresAt: { gt: now },
      items: { some: {} },
      user: {
        is: {
          emailVerified: true,
          anonymizedAt: null,
          preference: { is: { marketingOptIn: true } },
          newsletterSubscriber: { is: { status: "confirmed" } },
        },
      },
    },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    take: limit + 1,
    select: { id: true, userId: true, updatedAt: true },
  });
  if (carts.length > limit) {
    result.more = true;
    carts.length = limit;
  }

  for (const cart of carts) {
    const userId = cart.userId;
    if (!userId) continue;
    try {
      const elapsedMinutes = Math.floor((now.getTime() - cart.updatedAt.getTime()) / MINUTE_MS);
      const due = ABANDONED_CART_STEPS.filter((step) => steps[step - 1]! <= elapsedMinutes);
      const top = due[due.length - 1];
      if (top === undefined) continue;
      const existing = await db.abandonedCartReminder.findMany({
        where: { cartId: cart.id, episodeAt: cart.updatedAt },
        select: { step: true },
      });
      const done = new Set(existing.map((row) => row.step));
      const missing = due.filter((step) => !done.has(step));
      if (missing.length === 0) continue;

      const verdict = await judgeEpisode(db, {
        cartId: cart.id,
        userId,
        episodeAt: cart.updatedAt,
        now,
        settings,
      });
      let reason: SkipReason | null = verdict.ok ? null : verdict.reason;
      if (!reason && !done.has(top)) {
        // pauza dintre serii: un memento TRIMIS al aceluiași client, dintr-un alt episod, în ultimele zile
        const pauseFrom = new Date(now.getTime() - settings.minDaysBetweenSeries * DAY_MS);
        const recent = await db.abandonedCartReminder.findFirst({
          where: {
            userId,
            status: "sent",
            sentAt: { gt: pauseFrom },
            NOT: { cartId: cart.id, episodeAt: cart.updatedAt },
          },
          select: { id: true },
        });
        if (recent) reason = "series_pause";
      }
      const facts = verdict.ok ? verdict.facts : null;
      const queuedNow = await inTx(db, async (tx) => {
        let queued = false;
        for (const step of missing) {
          const isTop = step === top;
          const skipWith: SkipReason | null = reason ?? (isTop ? null : "superseded");
          if (skipWith !== null) {
            const created = await tx.abandonedCartReminder.createMany({
              data: [
                {
                  cartId: cart.id,
                  userId,
                  step,
                  episodeAt: cart.updatedAt,
                  status: "skipped",
                  skipReason: skipWith,
                },
              ],
              skipDuplicates: true,
            });
            if (created.count > 0) result.skipped += 1;
            continue;
          }
          const created = await tx.abandonedCartReminder.createMany({
            data: [{ cartId: cart.id, userId, step, episodeAt: cart.updatedAt }],
            skipDuplicates: true,
          });
          if (created.count === 0 || !facts) continue;
          const row = await tx.abandonedCartReminder.findUniqueOrThrow({
            where: { cartId_step_episodeAt: { cartId: cart.id, step, episodeAt: cart.updatedAt } },
            select: { id: true },
          });
          await enqueueDispatches(tx, [
            {
              template: abandonedCartTemplate(step),
              eventKey: abandonedCartEventKey(cart.id, step, cart.updatedAt),
              recipient: facts.email,
              audience: "customer",
              data: { reminderId: row.id },
            },
          ]);
          queued = true;
        }
        return queued;
      });
      if (queuedNow) result.queued += 1;
    } catch {
      result.failed += 1;
    }
  }
  return result;
}

/**
 * Aduce `AbandonedCartReminder` la zi după soarta emailului din outbox: `sent` (cu momentul trimiterii) sau `skipped` (emailul a
 * fost omis sau a eșuat definitiv). Nu retrimite nimic.
 */
export async function reconcileAbandonedCartReminders(
  db: Db,
  now: Date,
): Promise<{ sent: number; skipped: number }> {
  const out = { sent: 0, skipped: 0 };
  const queued = await db.abandonedCartReminder.findMany({
    where: { status: "queued" },
    orderBy: { createdAt: "asc" },
    take: BATCH,
    select: { id: true, cartId: true, step: true, episodeAt: true },
  });
  if (queued.length === 0) return out;
  const keys = queued.map((row) => abandonedCartEventKey(row.cartId, row.step, row.episodeAt));
  const dispatches = await db.emailDispatch.findMany({
    where: { template: { in: [...ABANDONED_CART_TEMPLATES] }, eventKey: { in: keys } },
    select: { eventKey: true, status: true, sentAt: true },
  });
  const byKey = new Map(dispatches.map((dispatch) => [dispatch.eventKey, dispatch]));
  for (const row of queued) {
    const dispatch = byKey.get(abandonedCartEventKey(row.cartId, row.step, row.episodeAt));
    if (!dispatch) continue;
    if (dispatch.status === "sent") {
      const updated = await db.abandonedCartReminder.updateMany({
        where: { id: row.id, status: "queued" },
        data: { status: "sent", sentAt: dispatch.sentAt ?? now },
      });
      out.sent += updated.count;
    } else if (dispatch.status === "skipped" || dispatch.status === "failed") {
      const updated = await db.abandonedCartReminder.updateMany({
        where: { id: row.id, status: "queued" },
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

export interface AbandonedCartEmail {
  kind: "ready";
  to: string;
  step: AbandonedCartStep;
  /** Variabilele șablonului (cele din catalogul `marketing.abandoned_cart_1..3`): fără prețuri și fără cupon. */
  vars: { client: string; produse: string; link: string; dezabonare: string };
  headers: Record<string, string>;
}

/**
 * Datele emailului, citite în momentul TRIMITERII: se reverifică totul (funcția, acordul, coșul nemodificat, fără comandă nouă,
 * produse încă disponibile). Un email care nu mai are rost se omite. Jetonul de dezabonare se emite aici, nu se păstrează.
 */
export async function prepareAbandonedCartEmail(
  db: Db,
  input: { reminderId: string; recipient: string; appKey: string; appUrl: string; now: Date },
): Promise<AbandonedCartEmail | { kind: "skip"; reason: string }> {
  const settings = await readAbandonedCartSettings(db);
  if (!settings.featureOn) return { kind: "skip", reason: "funcția coșului abandonat e oprită" };
  const reminder = await db.abandonedCartReminder.findUnique({
    where: { id: input.reminderId },
    select: { cartId: true, userId: true, step: true, episodeAt: true, status: true },
  });
  if (!reminder) return { kind: "skip", reason: "mementoul nu mai există" };
  if (reminder.status !== "queued") return { kind: "skip", reason: "mementoul nu mai e în coadă" };
  const verdict = await judgeEpisode(db, {
    cartId: reminder.cartId,
    userId: reminder.userId,
    episodeAt: reminder.episodeAt,
    now: input.now,
    settings,
  });
  if (!verdict.ok) return { kind: "skip", reason: skipText(verdict.reason) };
  if (verdict.facts.email !== input.recipient) {
    return { kind: "skip", reason: "destinatarul nu mai e titularul contului" };
  }
  const base = new URL(input.appUrl).origin;
  const token = issueNewsletterUnsubscribeToken(input.appKey, verdict.facts.subscriberId);
  return {
    kind: "ready",
    to: verdict.facts.email,
    step: reminder.step as AbandonedCartStep,
    vars: {
      client: verdict.facts.name,
      produse: verdict.facts.products.slice(0, NAMES_IN_EMAIL).join(", "),
      link: `${base}/cos`,
      dezabonare: `${base}/dezabonare-newsletter/${token}`,
    },
    headers: unsubscribeHeaders(base, token),
  };
}

const SKIP_TEXT: Record<SkipReason, string> = {
  superseded: "pas depășit",
  series_pause: "pauză între serii",
  order_placed: "clientul a plasat o comandă",
  nothing_purchasable: "niciun produs din coș nu mai e disponibil",
  consent_missing: "clientul nu mai are acord valid de marketing",
  cart_changed: "coșul s-a modificat sau a dispărut",
  too_old: "coșul e prea vechi",
  email_failed: "emailul a eșuat",
  email_skipped: "emailul a fost omis",
};
const skipText = (reason: SkipReason): string => SKIP_TEXT[reason];

/** Un ciclu al jobului periodic: pune în coadă ce se cuvine și aduce la zi mementourile după soarta emailurilor. */
export async function runAbandonedCartCycle(
  db: Db,
  now: Date,
): Promise<AbandonedCartRun & { sent: number; reconciledSkipped: number }> {
  const settings = await readAbandonedCartSettings(db);
  const queue = await queueAbandonedCartReminders(db, { now, settings });
  // soarta emailurilor deja puse în coadă se consemnează și cu funcția oprită (mementourile omise nu rămân «în coadă»)
  const reconciled = await reconcileAbandonedCartReminders(db, now);
  return { ...queue, sent: reconciled.sent, reconciledSkipped: reconciled.skipped };
}
