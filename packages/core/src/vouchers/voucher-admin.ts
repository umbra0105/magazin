import type { Prisma } from "@ecom/db";
import { localDateTime, vatFromGross } from "@ecom/shared";
import type { Db } from "../db-tx";
import { readStandardRateBps } from "../invoicing/invoice-settings";
import { formatVoucherCode, maskVoucherCode, voucherLastFour } from "./voucher-codes";
import { VoucherError } from "./voucher-errors";
import { verifyVoucherBalances } from "./voucher-ledger";
import { isVoucherTouched } from "./voucher-purchase-guards";
import { isWithinWithdrawalWindow } from "./voucher-purchase";

/**
 * Ecranele de administrare ale voucherelor (Faza 15c, D16 și D18). Lista și fișa nu conțin niciodată codul întreg: el apare
 * doar prin `revealVoucherCode`, cerut de o acțiune cu permisiunea ei, scrisă în audit FĂRĂ cod. Căutarea primește un email
 * sau ultimele 4 caractere, nu coduri întregi (textul căutat ajunge în adresă). Scrierile trec prin registru.
 */
export const VOUCHER_STATUSES = ["active", "used", "expired", "cancelled"] as const;
export type VoucherStatus = (typeof VOUCHER_STATUSES)[number];

export interface AdminVoucherQuery {
  status?: VoucherStatus;
  /** Email (sau o parte din el) ori ultimele 4 caractere ale codului. */
  search?: string;
  /** Creat în perioadă. */
  from?: Date;
  to?: Date;
  page: number;
  pageSize: number;
}

export interface AdminVoucherRow {
  id: string;
  maskedCode: string;
  status: string;
  balanceMinor: number;
  initialValueMinor: number;
  recipientEmail: string | null;
  createdAt: Date;
  expiresAt: Date;
  orderId: string | null;
  orderNumber: string | null;
}

const ROW_SELECT = {
  id: true,
  code: true,
  status: true,
  balanceMinor: true,
  initialValueMinor: true,
  issuedToEmail: true,
  createdAt: true,
  expiresAt: true,
  purchasedOrderId: true,
} satisfies Prisma.VoucherSelect;

type VoucherRecord = Prisma.VoucherGetPayload<{ select: typeof ROW_SELECT }>;

async function orderNumbers(db: Db, ids: ReadonlyArray<string | null>) {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  const orders = await db.order.findMany({
    where: { id: { in: wanted } },
    select: { id: true, number: true },
  });
  return new Map(orders.map((o) => [o.id, o.number]));
}

const toRow = (v: VoucherRecord, numbers: ReadonlyMap<string, string>): AdminVoucherRow => ({
  id: v.id,
  maskedCode: maskVoucherCode(v.code),
  status: v.status,
  balanceMinor: v.balanceMinor,
  initialValueMinor: v.initialValueMinor,
  recipientEmail: v.issuedToEmail,
  createdAt: v.createdAt,
  expiresAt: v.expiresAt,
  orderId: v.purchasedOrderId,
  orderNumber: v.purchasedOrderId ? (numbers.get(v.purchasedOrderId) ?? null) : null,
});

function searchWhere(search: string): Prisma.VoucherWhereInput {
  const text = search.trim();
  if (text === "") return {};
  const byEmail: Prisma.VoucherWhereInput = {
    issuedToEmail: { contains: text, mode: "insensitive" },
  };
  return /^[A-Za-z0-9]{4}$/.test(text)
    ? { OR: [byEmail, { code: { endsWith: text.toUpperCase() } }] }
    : byEmail;
}

export async function listAdminVouchers(
  db: Db,
  query: AdminVoucherQuery,
): Promise<{ rows: AdminVoucherRow[]; total: number }> {
  const where: Prisma.VoucherWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.from || query.to
      ? {
          createdAt: {
            ...(query.from ? { gte: query.from } : {}),
            ...(query.to ? { lte: query.to } : {}),
          },
        }
      : {}),
    ...searchWhere(query.search ?? ""),
  };
  const [records, total] = await Promise.all([
    db.voucher.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (Math.max(1, query.page) - 1) * query.pageSize,
      take: query.pageSize,
      select: ROW_SELECT,
    }),
    db.voucher.count({ where }),
  ]);
  const numbers = await orderNumbers(
    db,
    records.map((v) => v.purchasedOrderId),
  );
  return { rows: records.map((v) => toRow(v, numbers)), total };
}

export interface AdminVoucherMovement {
  type: string;
  amountMinor: number;
  balanceAfterMinor: number;
  createdAt: Date;
  reason: string | null;
  orderId: string | null;
  orderNumber: string | null;
  /** Numele adminului care a ajustat sau a anulat; `null` la mișcările sistemului. */
  actorName: string | null;
}

export interface AdminVoucherDetail extends AdminVoucherRow {
  lastFour: string;
  message: string | null;
  warnedAt: Date | null;
  movements: AdminVoucherMovement[];
  canAdjust: boolean;
  canCancel: boolean;
  /** Voucher cumpărat, neatins, în cele 14 zile. */
  canWithdraw: boolean;
}

export async function getAdminVoucher(
  db: Db,
  id: string,
  now: Date,
): Promise<AdminVoucherDetail | null> {
  const voucher = await db.voucher.findUnique({
    where: { id },
    select: {
      ...ROW_SELECT,
      message: true,
      warnedAt: true,
      transactions: {
        orderBy: { seq: "asc" },
        select: {
          type: true,
          amountMinor: true,
          balanceAfterMinor: true,
          createdAt: true,
          reason: true,
          orderId: true,
          actorId: true,
        },
      },
    },
  });
  if (!voucher) return null;
  const numbers = await orderNumbers(db, [
    voucher.purchasedOrderId,
    ...voucher.transactions.map((t) => t.orderId),
  ]);
  const actorIds = voucher.transactions.flatMap((t) => (t.actorId ? [t.actorId] : []));
  const actors = await db.user.findMany({
    where: { id: { in: actorIds } },
    select: { id: true, name: true },
  });
  const nameOf = new Map(actors.map((a) => [a.id, a.name]));
  const usable = voucher.status === "active" && voucher.expiresAt > now;
  const canWithdraw =
    usable &&
    voucher.purchasedOrderId !== null &&
    !(await isVoucherTouched(db, id)) &&
    (await isWithinWithdrawalWindow(db, voucher.purchasedOrderId, now));
  return {
    ...toRow(voucher, numbers),
    lastFour: voucherLastFour(voucher.code),
    message: voucher.message,
    warnedAt: voucher.warnedAt,
    movements: voucher.transactions.map((t) => ({
      type: t.type,
      amountMinor: t.amountMinor,
      balanceAfterMinor: t.balanceAfterMinor,
      createdAt: t.createdAt,
      reason: t.reason,
      orderId: t.orderId,
      orderNumber: t.orderId ? (numbers.get(t.orderId) ?? null) : null,
      actorName: t.actorId ? (nameOf.get(t.actorId) ?? null) : null,
    })),
    canAdjust: usable && voucher.balanceMinor > 0,
    canCancel: voucher.status !== "cancelled",
    canWithdraw,
  };
}

/** ⚠️ Codul în clar, formatat. Apelantul verifică permisiunea și scrie auditul FĂRĂ cod; rezultatul nu se loghează. */
export async function revealVoucherCode(db: Db, id: string): Promise<string> {
  const voucher = await db.voucher.findUnique({ where: { id }, select: { code: true } });
  if (!voucher) throw new VoucherError("VOUCHER_NOT_FOUND", "Voucherul nu există");
  return formatVoucherCode(voucher.code);
}

// ------------------------------------------------------------------------------------------------ «datorie în vouchere»

export interface VoucherDebtReport {
  from: Date;
  to: Date;
  timeZone: string;
  /** Soldurile voucherelor active, pe luna (locală) în care expiră; sume cu TVA. */
  byExpiryMonth: Array<{ month: string; vouchers: number; balanceMinor: number }>;
  activeMinor: number;
  /** Soldurile expirate în perioadă; suma fără TVA e informativă (extrasă din total cu cota standard). */
  expired: { grossMinor: number; netMinor: number };
  /** Folosit în perioadă, net de eliberări și restituiri. */
  usedMinor: number;
  /** Vouchere al căror sold păstrat diferă de registru (așteptat: 0). */
  mismatches: number;
}

export async function voucherDebtReport(
  db: Db,
  input: { from: Date; to: Date; timeZone: string },
): Promise<VoucherDebtReport> {
  const active = await db.voucher.findMany({
    where: { status: "active", balanceMinor: { gt: 0 } },
    select: { balanceMinor: true, expiresAt: true },
  });
  const months = new Map<string, { vouchers: number; balanceMinor: number }>();
  for (const v of active) {
    const local = localDateTime(v.expiresAt, input.timeZone);
    const month = `${local.year}-${String(local.month).padStart(2, "0")}`;
    const entry = months.get(month) ?? { vouchers: 0, balanceMinor: 0 };
    months.set(month, {
      vouchers: entry.vouchers + 1,
      balanceMinor: entry.balanceMinor + v.balanceMinor,
    });
  }
  const period = { gte: input.from, lte: input.to };
  const [expired, used, rateBps, mismatches] = await Promise.all([
    db.voucherTransaction.aggregate({
      where: { type: "expire", createdAt: period },
      _sum: { amountMinor: true },
    }),
    db.voucherTransaction.aggregate({
      where: { type: { in: ["redeem", "release", "refund"] }, createdAt: period },
      _sum: { amountMinor: true },
    }),
    readStandardRateBps(db),
    verifyVoucherBalances(db),
  ]);
  const grossMinor = -(expired._sum.amountMinor ?? 0);
  return {
    from: input.from,
    to: input.to,
    timeZone: input.timeZone,
    byExpiryMonth: [...months.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, entry]) => ({ month, ...entry })),
    activeMinor: active.reduce((sum, v) => sum + v.balanceMinor, 0),
    expired: { grossMinor, netMinor: grossMinor - vatFromGross(grossMinor, rateBps) },
    usedMinor: -(used._sum.amountMinor ?? 0),
    mismatches: mismatches.length,
  };
}

/** Suma pentru foaia de calcul: «1234,50», din întregi. */
const lei = (minor: number): string => {
  const abs = Math.abs(minor);
  return `${minor < 0 ? "-" : ""}${Math.trunc(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
};

/** Rândurile raportului pentru CSV (antetul primul); fișierul îl scrie funcția comună (`csvResponse`). */
export function voucherDebtRows(report: VoucherDebtReport): string[][] {
  const day = (at: Date): string => {
    const local = localDateTime(at, report.timeZone);
    return `${local.year}-${String(local.month).padStart(2, "0")}-${String(local.day).padStart(2, "0")}`;
  };
  const period = `${day(report.from)} – ${day(report.to)}`;
  const section = "Datorie în vouchere";
  return [
    ["Secțiune", "Luna expirării", "Număr de vouchere", "Sumă (lei)"],
    ...report.byExpiryMonth.map((m) => [section, m.month, String(m.vouchers), lei(m.balanceMinor)]),
    [section, "Total", "", lei(report.activeMinor)],
    [`Expirate în perioada ${period} (cu TVA)`, "", "", lei(report.expired.grossMinor)],
    [`Expirate în perioada ${period} (fără TVA, informativ)`, "", "", lei(report.expired.netMinor)],
    [`Folosite în perioada ${period}`, "", "", lei(report.usedMinor)],
    ["Diferențe între registru și solduri (număr)", "", String(report.mismatches), ""],
  ];
}
