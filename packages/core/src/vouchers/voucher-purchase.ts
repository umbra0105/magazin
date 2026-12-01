import { localDateTime, quantityFromTicks, zonedLocalToUtc } from "@ecom/shared";
import { inTx, type Db } from "../db-tx";
import { enqueueDispatches } from "../email/dispatch";
import { selectedInvoiceProvider } from "../invoicing/invoice-schedule";
import { queuePartialStorno } from "../invoicing/partial-storno";
import { DIGITAL_PORTS, addOrderEvent, lockOrder } from "../orders/order-service";
import { requestOrderRefund, type OrderRefundDeps } from "../payments/order-refund";
import { settingGroups } from "../settings/registry";
import { VoucherError } from "./voucher-errors";
import { cancelVoucher, issueVoucher, lockVoucher } from "./voucher-ledger";
import { VOUCHER_WITHDRAWAL_KEY_PREFIX, isVoucherTouched } from "./voucher-purchase-guards";
import { readVoucherSettings } from "./voucher-settings";

/**
 * Viața unui voucher cadou CUMPĂRAT (Faza 15c): crearea lui de către job, după confirmarea plății (o linie, un voucher),
 * avertizarea de expirare și retragerea în 14 zile. Crearea și retragerea merg și cu voucherele oprite: vânzarea s-a făcut
 * deja. ⚠️ Codul nu intră în evenimente, în datele emailurilor sau în loguri: emailul îl citește din voucher la trimitere.
 */

/** Termenul legal de retragere pentru un voucher neatins (textul bifei de la cumpărare spune același număr). */
export const VOUCHER_WITHDRAWAL_DAYS = 14;
export const VOUCHER_WITHDRAWAL_REASON = "Retragere în 14 zile";

const DAY_MS = 86_400_000;
const PAID_STATES: readonly string[] = ["paid", "partially_refunded"];
const DEAD_STATUSES: readonly string[] = ["cancelled", "returned"];

/** Sfârșitul zilei locale (fusul magazinului) în care cade `at + days`. */
function endOfLocalDayAfter(at: Date, days: number, timeZone: string): Date {
  const local = localDateTime(new Date(at.getTime() + days * DAY_MS), timeZone);
  return zonedLocalToUtc(
    {
      year: local.year,
      month: local.month,
      day: local.day,
      hour: 23,
      minute: 59,
      second: 59,
      millisecond: 999,
    },
    timeZone,
  );
}

async function readTimeZone(db: Db): Promise<string> {
  const row = await db.setting.findUnique({ where: { key: "regional.timezone" } });
  const parsed = settingGroups.regional.timezone.safeParse(row?.value);
  return parsed.success ? parsed.data : settingGroups.regional.timezone.parse(undefined);
}

async function issueForOrder(tx: Db, orderId: string, now: Date): Promise<number> {
  const states = await lockOrder(tx, orderId);
  if (
    !states ||
    !PAID_STATES.includes(states.paymentStatus) ||
    DEAD_STATUSES.includes(states.status)
  ) {
    return 0;
  }
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      email: true,
      confirmedAt: true,
      fulfillmentStatus: true,
      lines: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          isDigital: true,
          isGiftVoucher: true,
          lineTotalMinor: true,
          giftRecipientEmail: true,
          giftMessage: true,
        },
      },
    },
  });
  const settings = await readVoucherSettings(tx);
  // termenul curge de la confirmarea plății, nu de la momentul la care rulează jobul
  const expiresAt = endOfLocalDayAfter(
    order.confirmedAt ?? now,
    settings.validityDays,
    await readTimeZone(tx),
  );
  let created = 0;
  for (const line of order.lines.filter((l) => l.isGiftVoucher)) {
    const issued = await issueVoucher(tx, {
      valueMinor: line.lineTotalMinor,
      expiresAt,
      prefix: settings.codePrefix,
      now,
      email: line.giftRecipientEmail,
      message: line.giftMessage,
      purchasedOrderId: orderId,
      purchasedOrderLineId: line.id,
    });
    if (!issued.created) continue;
    created += 1;
    const dispatch = {
      eventKey: `voucher:${issued.voucherId}`,
      audience: "customer" as const,
      orderId,
      data: { voucherId: issued.voucherId },
    };
    await enqueueDispatches(tx, [
      ...(line.giftRecipientEmail
        ? [
            {
              ...dispatch,
              template: "voucher.received",
              recipient: line.giftRecipientEmail.trim().toLowerCase(),
            },
          ]
        : []),
      { ...dispatch, template: "voucher.purchased", recipient: order.email.trim().toLowerCase() },
    ]);
    await addOrderEvent(
      tx,
      orderId,
      {
        type: "voucher.issued",
        message: "Voucherul cadou cumpărat a fost creat",
        data: { amountMinor: line.lineTotalMinor, orderLineId: line.id },
      },
      now,
    );
  }
  // o comandă doar cu produse digitale nu are nimic de expediat
  if (
    created > 0 &&
    order.fulfillmentStatus === "unfulfilled" &&
    order.lines.every((l) => l.isDigital)
  ) {
    await DIGITAL_PORTS.fulfill(tx, orderId, now);
  }
  return created;
}

/** Jobul de creare: comenzile plătite cu linii de voucher fără voucher. Idempotent și sigur la mai multe instanțe. */
export async function createDueVouchers(
  db: Db,
  options: { now: Date; limit?: number },
): Promise<{ created: number; failed: number; more: boolean }> {
  const limit = options.limit ?? 50;
  const due = await db.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT o.id FROM customer_order o
    JOIN order_line l ON l."orderId" = o.id
    WHERE l."isGiftVoucher" = true
      AND o."paymentStatus" IN ('paid', 'partially_refunded')
      AND o."status" NOT IN ('cancelled', 'returned')
      AND o."externalId" IS NULL
      AND NOT EXISTS (SELECT 1 FROM voucher v WHERE v."purchasedOrderLineId" = l.id)
    ORDER BY o.id
    LIMIT ${limit + 1}`;
  let created = 0;
  let failed = 0;
  for (const { id } of due.slice(0, limit)) {
    try {
      created += await inTx(db, (tx) => issueForOrder(tx, id, options.now));
    } catch {
      failed += 1;
    }
  }
  return { created, failed, more: due.length > limit };
}

/** Avertizarea de expirare: o singură dată pe voucher, doar cu sold rămas și destinatar cunoscut. */
export async function warnExpiringVouchers(
  db: Db,
  options: { now: Date; limit?: number },
): Promise<{ warned: number }> {
  const { expiryWarningDays } = await readVoucherSettings(db);
  if (expiryWarningDays <= 0) return { warned: 0 };
  const due = await db.voucher.findMany({
    where: {
      status: "active",
      balanceMinor: { gt: 0 },
      warnedAt: null,
      issuedToEmail: { not: null },
      expiresAt: {
        gt: options.now,
        lte: new Date(options.now.getTime() + expiryWarningDays * DAY_MS),
      },
    },
    orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
    take: options.limit ?? 200,
    select: { id: true, issuedToEmail: true, purchasedOrderId: true },
  });
  let warned = 0;
  for (const voucher of due) {
    const done = await inTx(db, async (tx) => {
      // revendicare atomică: doar cine pune data trimite
      const claimed = await tx.voucher.updateMany({
        where: { id: voucher.id, warnedAt: null, status: "active", balanceMinor: { gt: 0 } },
        data: { warnedAt: options.now },
      });
      if (claimed.count !== 1 || !voucher.issuedToEmail) return false;
      await enqueueDispatches(tx, [
        {
          template: "voucher.expiring",
          eventKey: `voucher-warning:${voucher.id}`,
          recipient: voucher.issuedToEmail.trim().toLowerCase(),
          audience: "customer",
          data: { voucherId: voucher.id },
        },
      ]);
      return true;
    });
    if (done) warned += 1;
  }
  return { warned };
}

/** `true` cât comanda de cumpărare e în cele 14 zile de la confirmarea plății (până la sfârșitul ultimei zile). */
export async function isWithinWithdrawalWindow(
  db: Db,
  orderId: string,
  now: Date,
): Promise<boolean> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: { confirmedAt: true, placedAt: true },
  });
  if (!order) return false;
  const deadline = endOfLocalDayAfter(
    order.confirmedAt ?? order.placedAt,
    VOUCHER_WITHDRAWAL_DAYS,
    await readTimeZone(db),
  );
  return now <= deadline;
}

const refused = (message: string): VoucherError =>
  new VoucherError("VOUCHER_WITHDRAW_REFUSED", message);

export interface WithdrawVoucherInput {
  voucherId: string;
  /** Pentru jurnalul comenzii și rambursare (ca la orice acțiune de admin pe comandă). */
  actorLabel: string;
  /** Contul adminului, pentru registrul voucherului (fără email sau nume). */
  actorId: string;
}

/**
 * Retragerea în 14 zile a unui voucher NEATINS: o singură operație, idempotentă. Voucherul se anulează (nu mai poate fi
 * folosit), pe o comandă cu mai multe linii se cere stornoul doar al liniei lui, iar prețul se rambursează pe aceeași cale cu
 * plata. Pe o comandă doar cu voucherul, rambursarea întreagă aduce stornoul total. Permisiunea (`payments.refund`) și auditul
 * sunt ale acțiunii din admin.
 */
export async function withdrawVoucher(
  deps: OrderRefundDeps,
  input: WithdrawVoucherInput,
): Promise<{ refundId: string; amountMinor: number }> {
  const head = await deps.db.voucher.findUnique({
    where: { id: input.voucherId },
    select: { purchasedOrderId: true, purchasedOrderLineId: true },
  });
  if (!head) throw new VoucherError("VOUCHER_NOT_FOUND", "Voucherul nu există");
  const { purchasedOrderId: orderId, purchasedOrderLineId: lineId } = head;
  if (!orderId || !lineId) throw refused("Voucherul nu a fost cumpărat de pe site");

  const prepared = await inTx(deps.db, async (tx) => {
    const states = await lockOrder(tx, orderId);
    const now = deps.now();
    const voucher = await lockVoucher(tx, input.voucherId, now);
    if (!states || !voucher) throw new VoucherError("VOUCHER_NOT_FOUND", "Voucherul nu există");
    const line = await tx.orderLine.findUniqueOrThrow({
      where: { id: lineId },
      select: { lineTotalMinor: true, quantity: true },
    });
    const base = `${VOUCHER_WITHDRAWAL_KEY_PREFIX}${input.voucherId}`;
    const prior = await tx.refund.findMany({
      where: { idempotencyKey: { startsWith: base } },
      orderBy: { createdAt: "asc" },
      select: { id: true, idempotencyKey: true, status: true, amountMinor: true },
    });
    const last = prior.at(-1);
    if (last && last.status !== "failed") {
      return { existing: last, key: last.idempotencyKey, amountMinor: last.amountMinor };
    }
    const key = last ? `${base}:${prior.length + 1}` : base;
    if (voucher.status === "cancelled") {
      // reluare după o rambursare nereușită: doar dacă anularea e chiar a unei retrageri
      const cancel = await tx.voucherTransaction.findFirst({
        where: { voucherId: input.voucherId, type: "cancel" },
        select: { reason: true },
      });
      if (cancel?.reason !== VOUCHER_WITHDRAWAL_REASON) {
        throw refused("Voucherul e anulat din alt motiv: nu se rambursează prin retragere");
      }
      return { existing: null, key, amountMinor: line.lineTotalMinor };
    }
    if (
      voucher.status !== "active" ||
      voucher.expired ||
      (await isVoucherTouched(tx, input.voucherId))
    ) {
      throw refused(
        "Retragerea e posibilă doar cât voucherul nu a fost folosit deloc și e încă valabil",
      );
    }
    if (!PAID_STATES.includes(states.paymentStatus) || DEAD_STATUSES.includes(states.status)) {
      throw refused("Comanda de cumpărare nu are o plată de rambursat");
    }
    if (!(await isWithinWithdrawalWindow(tx, orderId, now))) {
      throw refused("Au trecut cele 14 zile în care voucherul se poate returna");
    }
    const mixed = (await tx.orderLine.count({ where: { orderId } })) > 1;
    const invoicing = (await selectedInvoiceProvider(tx)) !== null;
    if (mixed && invoicing) {
      const invoice = await tx.invoice.findUnique({
        where: { orderId_docKey: { orderId, docKey: "invoice" } },
        select: { status: true },
      });
      if (invoice?.status !== "issued") {
        throw refused("Factura comenzii nu e emisă: emite-o înainte de retragere");
      }
    }
    await cancelVoucher(tx, {
      voucherId: input.voucherId,
      reason: VOUCHER_WITHDRAWAL_REASON,
      actorId: input.actorId,
      orderId,
      now,
    });
    if (mixed && invoicing) {
      await queuePartialStorno(
        tx,
        orderId,
        `voucher-${input.voucherId}`,
        [{ orderLineId: lineId, quantityTicks: quantityFromTicks(line.quantity) }],
        input.actorLabel,
      );
    }
    await addOrderEvent(
      tx,
      orderId,
      {
        type: "voucher.withdrawn",
        message: "Voucherul cadou cumpărat a fost returnat în 14 zile și anulat",
        data: { amountMinor: line.lineTotalMinor },
        actorLabel: input.actorLabel,
      },
      now,
    );
    return { existing: null, key, amountMinor: line.lineTotalMinor };
  });
  if (prepared.existing) {
    return { refundId: prepared.existing.id, amountMinor: prepared.amountMinor };
  }
  const result = await requestOrderRefund(deps, {
    orderId,
    amountMinor: prepared.amountMinor,
    reason: "Retragere voucher cadou în 14 zile",
    idempotencyKey: prepared.key,
    actorLabel: input.actorLabel,
    actorUnlimited: true,
  });
  return { refundId: result.refundId, amountMinor: prepared.amountMinor };
}
