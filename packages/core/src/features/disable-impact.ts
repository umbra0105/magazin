import type { Prisma } from "@ecom/db";
import type { Db } from "../db-tx";
import { OPEN_RETURN_STATUSES } from "../returns/return-constants";
import { readReturnWindowDays, resolveDeliveredAt } from "../returns/return-delivery";
import { returnWindowEnd } from "../returns/return-eligibility";
import { readLoyaltySettings } from "../loyalty/loyalty-settings";
import type { FeatureKey } from "./registry";

/**
 * Ce se pierde sau se ascunde la oprirea unei funcții (mini-faza `functii-optionale`, varianta A). Doar numere agregate: nicio
 * dată personală și niciun cod de voucher.
 *
 * «Sold» (decizia utilizatorului, 2026-12-27): voucherele active cu sold și neexpirate, punctele neexpirate, voucherele cumpărate și
 * încă neemise, comenzile neîncheiate care folosesc sau cumpără voucher ori puncte și punctele în așteptare.
 */
export type ImpactCode =
  | "vouchers_balance"
  | "vouchers_to_issue"
  | "voucher_orders_open"
  | "points_balance"
  | "points_pending"
  | "points_orders_open";

export interface ImpactLine {
  code: ImpactCode;
  /** Vouchere, comenzi sau clienți, după cod. */
  count: number;
  amountMinor?: number;
  points?: number;
}

const DEAD_PAYMENT = ["refunded", "chargeback"];
const CLOSED_STATUS = ["cancelled", "returned"];

/** Câmpurile după care se decide dacă o comandă mai poate schimba un sold. */
const OPEN_ORDER_SELECT = {
  id: true,
  status: true,
  paymentStatus: true,
  fulfillmentStatus: true,
  updatedAt: true,
  lines: { select: { isDigital: true } },
  returns: { where: { status: { in: [...OPEN_RETURN_STATUSES] } }, select: { id: true } },
} satisfies Prisma.OrderSelect;

type OpenCandidate = Prisma.OrderGetPayload<{ select: typeof OPEN_ORDER_SELECT }>;

/**
 * O comandă e ÎNCHEIATĂ când nu mai poate mișca niciun sold: anulată sau returnată, rambursată integral fără retur deschis, livrată
 * cu fereastra de retur trecută și fără retur deschis, sau doar digitală și plătită. Orice altceva e în curs.
 */
async function isOpen(db: Db, order: OpenCandidate, now: Date, windowDays: number) {
  if (CLOSED_STATUS.includes(order.status) || order.fulfillmentStatus === "returned") return false;
  if (order.returns.length > 0) return true;
  if (DEAD_PAYMENT.includes(order.paymentStatus)) return false;
  const paid = order.paymentStatus === "paid" || order.paymentStatus === "partially_refunded";
  if (!paid) return true;
  if (order.lines.every((line) => line.isDigital)) return false;
  if (order.fulfillmentStatus !== "delivered") return true;
  const deliveredAt = (await resolveDeliveredAt(db, order.id)) ?? order.updatedAt;
  return returnWindowEnd(deliveredAt, windowDays).getTime() > now.getTime();
}

async function openOrders<T extends OpenCandidate>(db: Db, rows: T[], now: Date): Promise<T[]> {
  const windowDays = await readReturnWindowDays(db);
  const open: T[] = [];
  for (const row of rows) if (await isOpen(db, row, now, windowDays)) open.push(row);
  return open;
}

/** Comenzile deja închise nu se mai citesc deloc (cele mai multe, într-un magazin vechi). */
const NOT_CLOSED = {
  status: { notIn: [...CLOSED_STATUS, "draft"] },
  fulfillmentStatus: { not: "returned" },
} satisfies Prisma.OrderWhereInput;

/**
 * Ce e în curs se citește ÎNAINTEA soldului: o emitere sau o anulare comisă între cele două citiri mută un rând din prima în a doua,
 * deci se numără cel mult de două ori, niciodată deloc.
 */
async function voucherBlockers(db: Db, now: Date): Promise<ImpactLine[]> {
  // aceeași condiție ca jobul de emitere (`createDueVouchers`), plus comenzile încă neplătite
  const [toIssue] = await db.$queryRaw<Array<{ count: number; amount: bigint }>>`
    SELECT COALESCE(COUNT(*), 0)::int AS count, COALESCE(SUM(l."lineTotalMinor"), 0)::bigint AS amount
    FROM order_line l
    JOIN customer_order o ON o.id = l."orderId"
    WHERE l."isGiftVoucher" = true
      AND o.status NOT IN ('cancelled', 'returned')
      AND o."paymentStatus" NOT IN ('refunded', 'chargeback')
      AND o."externalId" IS NULL
      AND NOT EXISTS (SELECT 1 FROM voucher v WHERE v."purchasedOrderLineId" = l.id)
  `;
  const used = await openOrders(
    db,
    await db.order.findMany({
      where: { ...NOT_CLOSED, voucherId: { not: null }, voucherAmountMinor: { gt: 0 } },
      select: { ...OPEN_ORDER_SELECT, voucherAmountMinor: true },
    }),
    now,
  );
  const balance = await db.voucher.aggregate({
    where: { status: "active", balanceMinor: { gt: 0 }, expiresAt: { gt: now } },
    _count: { _all: true },
    _sum: { balanceMinor: true },
  });
  return [
    {
      code: "vouchers_balance",
      count: balance._count._all,
      amountMinor: balance._sum.balanceMinor ?? 0,
    },
    {
      code: "vouchers_to_issue",
      count: toIssue?.count ?? 0,
      amountMinor: Number(toIssue?.amount ?? 0),
    },
    {
      code: "voucher_orders_open",
      count: used.length,
      amountMinor: used.reduce((sum, order) => sum + order.voucherAmountMinor, 0),
    },
  ];
}

async function loyaltyBlockers(db: Db, now: Date): Promise<ImpactLine[]> {
  const { pointValue } = await readLoyaltySettings(db);
  // comenzile care vor acorda puncte (aceleași excluderi ca jobul de acordare, fără termen: încă nu a sosit)
  const pending = await db.order.aggregate({
    where: {
      ...NOT_CLOSED,
      loyaltyEarnRateMinor: { not: null },
      loyaltyPointsToEarn: { gt: 0 },
      loyaltyGrantedAt: null,
      paymentStatus: { notIn: [...DEAD_PAYMENT] },
    },
    _count: { _all: true },
    _sum: { loyaltyPointsToEarn: true },
  });
  const used = await openOrders(
    db,
    await db.order.findMany({
      where: { ...NOT_CLOSED, loyaltyPointsUsed: { gt: 0 } },
      select: { ...OPEN_ORDER_SELECT, loyaltyPointsUsed: true },
    }),
    now,
  );
  const lots = await db.loyaltyLot.groupBy({
    by: ["customerId"],
    where: {
      remaining: { gt: 0 },
      expiresAt: { gt: now },
      account: { customer: { anonymizedAt: null } },
    },
    _sum: { remaining: true },
  });
  const held = lots.reduce((sum, row) => sum + (row._sum.remaining ?? 0), 0);
  return [
    {
      code: "points_balance",
      count: lots.length,
      points: held,
      amountMinor: held * pointValue,
    },
    {
      code: "points_pending",
      count: pending._count._all,
      points: pending._sum.loyaltyPointsToEarn ?? 0,
    },
    {
      code: "points_orders_open",
      count: used.length,
      points: used.reduce((sum, order) => sum + order.loyaltyPointsUsed, 0),
    },
  ];
}

/** Motivele pentru care funcția NU se poate opri acum; goală pentru funcțiile care nu țin banii sau drepturile nimănui. */
export async function readDisableBlockers(
  db: Db,
  key: FeatureKey,
  now: Date,
): Promise<ImpactLine[]> {
  const lines =
    key === "vouchers"
      ? await voucherBlockers(db, now)
      : key === "loyalty"
        ? await loyaltyBlockers(db, now)
        : [];
  return lines.filter((line) => line.count > 0);
}
