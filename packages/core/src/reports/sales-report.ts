import type { Prisma, PrismaClient } from "@ecom/db";
import { formatQuantity, quantityFromTicks } from "@ecom/shared";
import { assertCan, type PermissionSubject } from "../rbac/can";
import { addCalendarDays, averageOrderMinor, previousPeriod, variationTenths } from "./period";
import type { ReportPeriod } from "./period";
import {
  MAX_EXPORT_ROWS,
  clampPage,
  col,
  reportAccess,
  stripFinancial,
  type ReportAccess,
  type ReportRow,
  type ReportTable,
} from "./report-table";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Raportul «Vânzări» (Faza 20a, `docs/RAPOARTE.md` §2): comenzi plasate, bucăți, vânzări și încasat, pe zi sau pe lună, pe produs,
 * categorie, brand sau județ de livrare. Toate agregările sunt în SQL, într-un număr FIX de interogări (nu depinde de numărul de
 * rânduri), cu paginare pe server; sumele sunt cele STOCATE (nu se recalculează nimic). Doar parametri în șabloane (niciun fragment
 * SQL interpolat). Permisiunea se verifică AICI: `reports.read` pentru comenzi și bucăți, `reports.financial` pentru sume.
 *
 *  - **Comenzi plasate** = comenzi cu `status` ≠ `cancelled` și ≠ `draft`, după `placedAt` (ziua locală);
 *  - **Vânzări** = `Σ order.totalMinor` (cu TVA, transport inclus, dinaintea voucherului), după `placedAt`;
 *  - **Încasat** = plăți confirmate (`capturedAt` setat, stare `paid` sau `refunded`) după `capturedAt`, minus rambursările
 *    confirmate după `confirmedAt`;
 *  - pe produs/categorie/brand cifra de bani e `Σ order_line.lineTotalMinor` (valoarea liniilor, fără transport, înainte de cupon și
 *    de puncte), iar pe județ e `Σ order.totalMinor`.
 */

export const SALES_GROUPINGS = ["day", "month", "product", "category", "brand", "county"] as const;
export type SalesGrouping = (typeof SALES_GROUPINGS)[number];

export interface SalesReportInput {
  period: ReportPeriod;
  grouping: SalesGrouping;
  timeZone: string;
  page?: number;
  pageSize?: number;
  /** Fără paginare (export): până la `MAX_EXPORT_ROWS + 1` rânduri, ca apelantul să poată refuza un export prea mare. */
  all?: boolean;
}

export interface SalesFigures {
  orders: number;
  pieces: string;
  /** Doar cu `reports.financial`. */
  sales?: number;
  collected?: number;
  average?: number | null;
}

export interface SalesSummary {
  current: SalesFigures;
  previous: SalesFigures;
  /** Variația în zecimi de procent (`null` = perioada anterioară 0). Cifrele cu bani doar cu `reports.financial`. */
  variation: {
    orders: number | null;
    sales?: number | null;
    collected?: number | null;
    average?: number | null;
  };
}

export interface SalesReport {
  summary: SalesSummary;
  table: ReportTable;
}

interface Aggregates {
  orders: number;
  ticks: bigint;
  sales: number;
  collected: number;
}

/** Totalurile unei perioade, într-o singură interogare (comenzi, bucăți, vânzări, plăți confirmate minus rambursări). */
async function aggregates(db: Db, from: Date, to: Date): Promise<Aggregates> {
  const rows = await db.$queryRaw<
    Array<{ orders: number; ticks: bigint; sales: bigint; paid: bigint; refunded: bigint }>
  >`
    SELECT
      (SELECT COUNT(*)::int FROM customer_order o
        WHERE o.status NOT IN ('cancelled', 'draft') AND o."placedAt" >= ${from} AND o."placedAt" < ${to}) AS orders,
      (SELECT COALESCE(SUM(l.quantity), 0)::bigint FROM order_line l JOIN customer_order o ON o.id = l."orderId"
        WHERE o.status NOT IN ('cancelled', 'draft') AND o."placedAt" >= ${from} AND o."placedAt" < ${to}) AS ticks,
      (SELECT COALESCE(SUM(o."totalMinor"), 0)::bigint FROM customer_order o
        WHERE o.status NOT IN ('cancelled', 'draft') AND o."placedAt" >= ${from} AND o."placedAt" < ${to}) AS sales,
      (SELECT COALESCE(SUM(p."amountMinor"), 0)::bigint FROM payment p
        WHERE p."capturedAt" IS NOT NULL AND p.status IN ('paid', 'refunded')
          AND p."capturedAt" >= ${from} AND p."capturedAt" < ${to}) AS paid,
      (SELECT COALESCE(SUM(r."amountMinor"), 0)::bigint FROM refund r
        WHERE r.status = 'confirmed' AND r."confirmedAt" >= ${from} AND r."confirmedAt" < ${to}) AS refunded
  `;
  const row = rows[0];
  return {
    orders: row?.orders ?? 0,
    ticks: row?.ticks ?? 0n,
    sales: Number(row?.sales ?? 0n),
    collected: Number((row?.paid ?? 0n) - (row?.refunded ?? 0n)),
  };
}

const qty = (ticks: bigint): string => formatQuantity(quantityFromTicks(ticks));

function figuresOf(a: Aggregates, access: ReportAccess): SalesFigures {
  return {
    orders: a.orders,
    pieces: qty(a.ticks),
    ...(access.financial
      ? {
          sales: a.sales,
          collected: a.collected,
          average: averageOrderMinor(a.sales, a.orders),
        }
      : {}),
  };
}

function summaryOf(current: Aggregates, previous: Aggregates, access: ReportAccess): SalesSummary {
  const currentAverage = averageOrderMinor(current.sales, current.orders);
  const previousAverage = averageOrderMinor(previous.sales, previous.orders);
  return {
    current: figuresOf(current, access),
    previous: figuresOf(previous, access),
    variation: {
      orders: variationTenths(current.orders, previous.orders),
      ...(access.financial
        ? {
            sales: variationTenths(current.sales, previous.sales),
            collected: variationTenths(current.collected, previous.collected),
            average:
              currentAverage === null || previousAverage === null
                ? null
                : variationTenths(currentAverage, previousAverage),
          }
        : {}),
    },
  };
}

/** Zilele (sau lunile) perioadei, în ordine, ca etichete `AAAA-LL-ZZ` (luna: prima zi a lunii). */
function buckets(period: ReportPeriod, unit: "day" | "month"): string[] {
  const out: string[] = [];
  if (unit === "day") {
    for (let i = 0; i < period.days; i++) out.push(addCalendarDays(period.firstDay, i));
    return out;
  }
  let cursor = `${period.firstDay.slice(0, 8)}01`;
  while (cursor <= period.lastDay) {
    out.push(cursor);
    const [year, month] = [Number(cursor.slice(0, 4)), Number(cursor.slice(5, 7))];
    cursor =
      month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  }
  return out;
}

async function seriesTable(
  db: Db,
  input: SalesReportInput,
  unit: "day" | "month",
  totals: Aggregates,
): Promise<ReportTable> {
  const { from, to } = input.period;
  const tz = input.timeZone;
  const [orderRows, pieceRows, paidRows, refundRows] = await Promise.all([
    db.$queryRaw<Array<{ bucket: string; orders: number; sales: bigint }>>`
      SELECT to_char(date_trunc(${unit}::text, (o."placedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}::text), 'YYYY-MM-DD') AS bucket,
             COUNT(*)::int AS orders, COALESCE(SUM(o."totalMinor"), 0)::bigint AS sales
      FROM customer_order o
      WHERE o.status NOT IN ('cancelled', 'draft') AND o."placedAt" >= ${from} AND o."placedAt" < ${to}
      GROUP BY 1`,
    db.$queryRaw<Array<{ bucket: string; ticks: bigint }>>`
      SELECT to_char(date_trunc(${unit}::text, (o."placedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}::text), 'YYYY-MM-DD') AS bucket,
             COALESCE(SUM(l.quantity), 0)::bigint AS ticks
      FROM order_line l JOIN customer_order o ON o.id = l."orderId"
      WHERE o.status NOT IN ('cancelled', 'draft') AND o."placedAt" >= ${from} AND o."placedAt" < ${to}
      GROUP BY 1`,
    db.$queryRaw<Array<{ bucket: string; amount: bigint }>>`
      SELECT to_char(date_trunc(${unit}::text, (p."capturedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}::text), 'YYYY-MM-DD') AS bucket,
             COALESCE(SUM(p."amountMinor"), 0)::bigint AS amount
      FROM payment p
      WHERE p."capturedAt" IS NOT NULL AND p.status IN ('paid', 'refunded')
        AND p."capturedAt" >= ${from} AND p."capturedAt" < ${to}
      GROUP BY 1`,
    db.$queryRaw<Array<{ bucket: string; amount: bigint }>>`
      SELECT to_char(date_trunc(${unit}::text, (r."confirmedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}::text), 'YYYY-MM-DD') AS bucket,
             COALESCE(SUM(r."amountMinor"), 0)::bigint AS amount
      FROM refund r
      WHERE r.status = 'confirmed' AND r."confirmedAt" >= ${from} AND r."confirmedAt" < ${to}
      GROUP BY 1`,
  ]);
  const byOrders = new Map(orderRows.map((r) => [r.bucket, r]));
  const byPieces = new Map(pieceRows.map((r) => [r.bucket, r.ticks]));
  const byPaid = new Map(paidRows.map((r) => [r.bucket, r.amount]));
  const byRefund = new Map(refundRows.map((r) => [r.bucket, r.amount]));
  const rows: ReportRow[] = buckets(input.period, unit).map((bucket) => ({
    period: bucket,
    orders: byOrders.get(bucket)?.orders ?? 0,
    pieces: qty(byPieces.get(bucket) ?? 0n),
    sales: Number(byOrders.get(bucket)?.sales ?? 0n),
    collected: Number((byPaid.get(bucket) ?? 0n) - (byRefund.get(bucket) ?? 0n)),
  }));
  return {
    columns: [
      col("period", "text"),
      col("orders", "int"),
      col("pieces", "quantity"),
      col("sales", "money", true),
      col("collected", "money", true),
    ],
    rows,
    totals: {
      period: null,
      orders: totals.orders,
      pieces: qty(totals.ticks),
      sales: totals.sales,
      collected: totals.collected,
    },
    total: rows.length,
    page: 1,
    pageSize: rows.length,
  };
}

interface DimensionRow {
  key: string | null;
  label: string | null;
  orders: number;
  ticks: bigint;
  sales: bigint;
  total: number;
}

async function dimensionRows(
  db: Db,
  input: SalesReportInput,
  offset: number,
  limit: number,
): Promise<DimensionRow[]> {
  const { from, to } = input.period;
  switch (input.grouping) {
    case "product":
      return db.$queryRaw<DimensionRow[]>`
        SELECT l.sku AS key, MAX(l.title) AS label, COUNT(DISTINCT l."orderId")::int AS orders,
               COALESCE(SUM(l.quantity), 0)::bigint AS ticks, COALESCE(SUM(l."lineTotalMinor"), 0)::bigint AS sales,
               COUNT(*) OVER ()::int AS total
        FROM order_line l JOIN customer_order o ON o.id = l."orderId"
        WHERE o.status NOT IN ('cancelled', 'draft') AND o."placedAt" >= ${from} AND o."placedAt" < ${to}
        GROUP BY l.sku
        ORDER BY sales DESC, l.sku
        LIMIT ${limit} OFFSET ${offset}`;
    case "category":
      return db.$queryRaw<DimensionRow[]>`
        SELECT c.id AS key, c.name AS label, COUNT(DISTINCT l."orderId")::int AS orders,
               COALESCE(SUM(l.quantity), 0)::bigint AS ticks, COALESCE(SUM(l."lineTotalMinor"), 0)::bigint AS sales,
               COUNT(*) OVER ()::int AS total
        FROM order_line l JOIN customer_order o ON o.id = l."orderId"
        LEFT JOIN product_variant v ON v.id = l."variantId"
        LEFT JOIN product_category pc ON pc."productId" = v."productId" AND pc."isPrimary"
        LEFT JOIN category c ON c.id = pc."categoryId"
        WHERE o.status NOT IN ('cancelled', 'draft') AND o."placedAt" >= ${from} AND o."placedAt" < ${to}
        GROUP BY c.id, c.name
        ORDER BY sales DESC, c.name NULLS LAST
        LIMIT ${limit} OFFSET ${offset}`;
    case "brand":
      return db.$queryRaw<DimensionRow[]>`
        SELECT b.id AS key, b.name AS label, COUNT(DISTINCT l."orderId")::int AS orders,
               COALESCE(SUM(l.quantity), 0)::bigint AS ticks, COALESCE(SUM(l."lineTotalMinor"), 0)::bigint AS sales,
               COUNT(*) OVER ()::int AS total
        FROM order_line l JOIN customer_order o ON o.id = l."orderId"
        LEFT JOIN product_variant v ON v.id = l."variantId"
        LEFT JOIN product p ON p.id = v."productId"
        LEFT JOIN brand b ON b.id = p."brandId"
        WHERE o.status NOT IN ('cancelled', 'draft') AND o."placedAt" >= ${from} AND o."placedAt" < ${to}
        GROUP BY b.id, b.name
        ORDER BY sales DESC, b.name NULLS LAST
        LIMIT ${limit} OFFSET ${offset}`;
    default:
      return db.$queryRaw<DimensionRow[]>`
        SELECT a."countyName" AS key, a."countyName" AS label, COUNT(*)::int AS orders,
               COALESCE(SUM(pieces.ticks), 0)::bigint AS ticks, COALESCE(SUM(o."totalMinor"), 0)::bigint AS sales,
               COUNT(*) OVER ()::int AS total
        FROM customer_order o
        LEFT JOIN address a ON a."orderId" = o.id AND a.kind = 'shipping'
        LEFT JOIN (
          SELECT l."orderId", SUM(l.quantity) AS ticks FROM order_line l GROUP BY l."orderId"
        ) pieces ON pieces."orderId" = o.id
        WHERE o.status NOT IN ('cancelled', 'draft') AND o."placedAt" >= ${from} AND o."placedAt" < ${to}
        GROUP BY a."countyName"
        ORDER BY sales DESC, a."countyName" NULLS LAST
        LIMIT ${limit} OFFSET ${offset}`;
  }
}

/** Totalul pe linii (pentru produs, categorie, brand): comenzi distincte, bucăți și valoarea liniilor. */
async function lineTotals(db: Db, period: ReportPeriod) {
  const rows = await db.$queryRaw<Array<{ orders: number; ticks: bigint; sales: bigint }>>`
    SELECT COUNT(DISTINCT l."orderId")::int AS orders, COALESCE(SUM(l.quantity), 0)::bigint AS ticks,
           COALESCE(SUM(l."lineTotalMinor"), 0)::bigint AS sales
    FROM order_line l JOIN customer_order o ON o.id = l."orderId"
    WHERE o.status NOT IN ('cancelled', 'draft') AND o."placedAt" >= ${period.from} AND o."placedAt" < ${period.to}`;
  const row = rows[0];
  return { orders: row?.orders ?? 0, ticks: row?.ticks ?? 0n, sales: Number(row?.sales ?? 0n) };
}

async function dimensionTable(
  db: Db,
  input: SalesReportInput,
  totals: Aggregates,
): Promise<ReportTable> {
  const paged = clampPage(input.page, input.pageSize);
  const { page, pageSize, offset } = input.all
    ? { page: 1, pageSize: MAX_EXPORT_ROWS + 1, offset: 0 }
    : paged;
  const rows = await dimensionRows(db, input, offset, pageSize);
  const lineBased = input.grouping !== "county";
  const sum = lineBased ? await lineTotals(db, input.period) : null;
  const cells: ReportRow[] = rows.map((row): ReportRow =>
    input.grouping === "product"
      ? {
          sku: row.key,
          title: row.label,
          orders: row.orders,
          pieces: qty(row.ticks),
          sales: Number(row.sales),
        }
      : {
          label: row.label,
          orders: row.orders,
          pieces: qty(row.ticks),
          sales: Number(row.sales),
        },
  );
  const first = input.grouping === "product" ? "sku" : "label";
  return {
    columns: [
      col(first, "text"),
      ...(input.grouping === "product" ? [col("title", "text")] : []),
      col("orders", "int"),
      col("pieces", "quantity"),
      col("sales", "money", true),
    ],
    rows: cells,
    totals: {
      [first]: null,
      ...(input.grouping === "product" ? { title: null } : {}),
      orders: sum ? sum.orders : totals.orders,
      pieces: qty(sum ? sum.ticks : totals.ticks),
      sales: sum ? sum.sales : totals.sales,
    },
    total: rows[0]?.total ?? 0,
    page,
    pageSize: input.all ? rows.length : pageSize,
  };
}

/** Raportul «Vânzări». Cere `reports.read`; coloanele și cifrele cu bani se trimit doar cu `reports.financial`. */
export async function salesReport(
  db: Db,
  subject: PermissionSubject | null,
  input: SalesReportInput,
): Promise<SalesReport> {
  const access = reportAccess(subject);
  const previous = previousPeriod(input.period, input.timeZone);
  const [current, before] = await Promise.all([
    aggregates(db, input.period.from, input.period.to),
    aggregates(db, previous.from, previous.to),
  ]);
  const table =
    input.grouping === "day" || input.grouping === "month"
      ? await seriesTable(db, input, input.grouping, current)
      : await dimensionTable(db, input, current);
  return { summary: summaryOf(current, before, access), table: stripFinancial(table, access) };
}

/** Pentru Panou: aceleași totaluri și variații ca raportul, fără tabel. */
export async function salesSummary(
  db: Db,
  subject: PermissionSubject | null,
  period: ReportPeriod,
  timeZone: string,
): Promise<SalesSummary> {
  const access = reportAccess(subject);
  const previous = previousPeriod(period, timeZone);
  const [current, before] = await Promise.all([
    aggregates(db, period.from, period.to),
    aggregates(db, previous.from, previous.to),
  ]);
  return summaryOf(current, before, access);
}

export interface DailySalesPoint {
  day: string;
  sales: number;
}

/**
 * Vânzările pe zi (cu TVA, după `placedAt`, ziua locală), toate zilele perioadei, cu zero unde nu au fost comenzi: graficul din Panou.
 * O singură interogare. Cere `reports.financial` (sumele nu se trimit fără el).
 */
export async function dailySales(
  db: Db,
  subject: PermissionSubject | null,
  period: ReportPeriod,
  timeZone: string,
): Promise<DailySalesPoint[]> {
  assertCan(subject, "reports.financial");
  assertCan(subject, "reports.read");
  const rows = await db.$queryRaw<Array<{ bucket: string; sales: bigint }>>`
    SELECT to_char(date_trunc('day', (o."placedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone}::text), 'YYYY-MM-DD') AS bucket,
           COALESCE(SUM(o."totalMinor"), 0)::bigint AS sales
    FROM customer_order o
    WHERE o.status NOT IN ('cancelled', 'draft') AND o."placedAt" >= ${period.from} AND o."placedAt" < ${period.to}
    GROUP BY 1`;
  const byDay = new Map(rows.map((r) => [r.bucket, Number(r.sales)]));
  return buckets(period, "day").map((day) => ({ day, sales: byDay.get(day) ?? 0 }));
}
