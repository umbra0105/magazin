import type { Prisma, PrismaClient } from "@ecom/db";
import { assertCan } from "../rbac/can";
import type { PermissionSubject } from "../rbac/can";
import { averageOrderMinor } from "./period";
import type { ReportPeriod } from "./period";
import {
  MAX_EXPORT_ROWS,
  clampPage,
  col,
  reportAccess,
  stripFinancial,
  type ReportRow,
  type ReportTable,
} from "./report-table";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Rapoartele «Retururi», «Cupoane și vouchere», «TVA de raportat» și «Clienți» (Faza 20a, `docs/RAPOARTE.md`). Doar citire, în SQL,
 * într-un număr fix de interogări, cu parametri (niciun fragment SQL interpolat); sumele sunt cele STOCATE. Permisiunea se verifică
 * în fiecare funcție. Niciun cod de cupon sau de voucher, nume, email, telefon sau adresă nu iese din aceste funcții.
 */

const emptyPage = { total: 0, page: 1, pageSize: 0 };

// ---------------------------------------------------------------------------------------------------------------------------
// Retururi
// ---------------------------------------------------------------------------------------------------------------------------

export const RETURN_GROUPINGS = ["reason", "status"] as const;
export type ReturnGrouping = (typeof RETURN_GROUPINGS)[number];

/**
 * Retururi cerute în perioadă (`requestedAt`): numărul și valoarea (cu `reports.financial`) pe motiv sau pe stare. Valoarea pe motiv e
 * `Σ return_item.refundLineMinor` (stabilită la propunerea rambursării; nulă = 0, încă nepropusă); pe stare e rambursarea
 * produselor plus a transportului de la nivelul returului. Cele două nu coincid între ele (un retur are mai multe motive).
 */
export async function returnsReport(
  db: Db,
  subject: PermissionSubject | null,
  input: { period: ReportPeriod; grouping: ReturnGrouping },
): Promise<ReportTable> {
  const access = reportAccess(subject);
  const { from, to } = input.period;
  const totals = await db.$queryRaw<Array<{ returns: number; value: bigint }>>`
    SELECT COUNT(*)::int AS returns,
           COALESCE(SUM(COALESCE(rr."refundProductsMinor", 0) + rr."refundShippingMinor"), 0)::bigint AS value
    FROM return_request rr WHERE rr."requestedAt" >= ${from} AND rr."requestedAt" < ${to}`;
  const rows =
    input.grouping === "reason"
      ? await db.$queryRaw<Array<{ label: string; returns: number; items: number; value: bigint }>>`
          SELECT ri."reasonCode" AS label, COUNT(DISTINCT rr.id)::int AS returns, COUNT(*)::int AS items,
                 COALESCE(SUM(COALESCE(ri."refundLineMinor", 0)), 0)::bigint AS value
          FROM return_item ri JOIN return_request rr ON rr.id = ri."returnId"
          WHERE rr."requestedAt" >= ${from} AND rr."requestedAt" < ${to}
          GROUP BY ri."reasonCode" ORDER BY returns DESC, label`
      : await db.$queryRaw<Array<{ label: string; returns: number; items: number; value: bigint }>>`
          SELECT rr.status AS label, COUNT(*)::int AS returns,
                 (SELECT COUNT(*)::int FROM return_item x JOIN return_request y ON y.id = x."returnId"
                    WHERE y.status = rr.status AND y."requestedAt" >= ${from} AND y."requestedAt" < ${to}) AS items,
                 COALESCE(SUM(COALESCE(rr."refundProductsMinor", 0) + rr."refundShippingMinor"), 0)::bigint AS value
          FROM return_request rr WHERE rr."requestedAt" >= ${from} AND rr."requestedAt" < ${to}
          GROUP BY rr.status ORDER BY returns DESC, label`;
  const cells: ReportRow[] = rows.map((r) => ({
    label: r.label,
    returns: r.returns,
    items: r.items,
    value: Number(r.value),
  }));
  const grand = totals[0];
  return stripFinancial(
    {
      columns: [
        col("label", "text"),
        col("returns", "int"),
        col("items", "int"),
        col("value", "money", true),
      ],
      rows: cells,
      totals: {
        label: null,
        returns: grand?.returns ?? 0,
        items: cells.reduce((sum, r) => sum + Number(r["items"]), 0),
        value: Number(grand?.value ?? 0n),
      },
      ...emptyPage,
      total: cells.length,
      pageSize: cells.length,
    },
    access,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------
// Cupoane și vouchere
// ---------------------------------------------------------------------------------------------------------------------------

export interface DiscountsReport {
  discounts: ReportTable;
  vouchers: ReportTable;
}

/**
 * Cupoane: folosirile active din perioadă (`discount_usage.createdAt`) pe cupon (NUMELE intern, nu codul), cu reducerea pe produse
 * plus transportul acoperit. Vouchere: operațiile din registru din perioadă, pe tip, cu efectul asupra soldului (suma cu semn);
 * **niciun cod nu iese**: voucherul cadou e un instrument la purtător. Valorile cer `reports.financial`.
 */
export async function discountsReport(
  db: Db,
  subject: PermissionSubject | null,
  input: { period: ReportPeriod; page?: number; pageSize?: number; all?: boolean },
): Promise<DiscountsReport> {
  const access = reportAccess(subject);
  const { from, to } = input.period;
  const paged = clampPage(input.page, input.pageSize);
  const { page, pageSize, offset } = input.all
    ? { page: 1, pageSize: MAX_EXPORT_ROWS + 1, offset: 0 }
    : paged;
  const [couponRows, couponTotals, voucherRows] = await Promise.all([
    db.$queryRaw<
      Array<{ name: string; type: string; uses: number; amount: bigint; total: number }>
    >`
      SELECT d.name AS name, d.type AS type, COUNT(*)::int AS uses,
             COALESCE(SUM(du."discountMinor" + du."shippingDiscountMinor"), 0)::bigint AS amount,
             COUNT(*) OVER ()::int AS total
      FROM discount_usage du JOIN discount d ON d.id = du."discountId"
      WHERE du.status = 'active' AND du."createdAt" >= ${from} AND du."createdAt" < ${to}
      GROUP BY d.id, d.name, d.type
      ORDER BY uses DESC, d.name, d.id
      LIMIT ${pageSize} OFFSET ${offset}`,
    db.$queryRaw<Array<{ uses: number; amount: bigint }>>`
      SELECT COUNT(*)::int AS uses,
             COALESCE(SUM(du."discountMinor" + du."shippingDiscountMinor"), 0)::bigint AS amount
      FROM discount_usage du
      WHERE du.status = 'active' AND du."createdAt" >= ${from} AND du."createdAt" < ${to}`,
    db.$queryRaw<Array<{ type: string; operations: number; effect: bigint }>>`
      SELECT vt.type AS type, COUNT(*)::int AS operations, COALESCE(SUM(vt."amountMinor"), 0)::bigint AS effect
      FROM voucher_transaction vt
      WHERE vt."createdAt" >= ${from} AND vt."createdAt" < ${to}
      GROUP BY vt.type ORDER BY vt.type`,
  ]);
  const discounts: ReportTable = {
    columns: [
      col("name", "text"),
      col("type", "text"),
      col("uses", "int"),
      col("amount", "money", true),
    ],
    rows: couponRows.map((r) => ({
      name: r.name,
      type: r.type,
      uses: r.uses,
      amount: Number(r.amount),
    })),
    totals: {
      name: null,
      type: null,
      uses: couponTotals[0]?.uses ?? 0,
      amount: Number(couponTotals[0]?.amount ?? 0n),
    },
    total: couponRows[0]?.total ?? 0,
    page,
    pageSize: input.all ? couponRows.length : pageSize,
  };
  const vouchers: ReportTable = {
    columns: [col("type", "text"), col("operations", "int"), col("effect", "money", true)],
    rows: voucherRows.map((r) => ({
      type: r.type,
      operations: r.operations,
      effect: Number(r.effect),
    })),
    totals: {
      type: null,
      operations: voucherRows.reduce((sum, r) => sum + r.operations, 0),
      effect: voucherRows.reduce((sum, r) => sum + Number(r.effect), 0),
    },
    total: voucherRows.length,
    page: 1,
    pageSize: voucherRows.length,
  };
  return {
    discounts: stripFinancial(discounts, access),
    vouchers: stripFinancial(vouchers, access),
  };
}

// ---------------------------------------------------------------------------------------------------------------------------
// TVA de raportat (informativ)
// ---------------------------------------------------------------------------------------------------------------------------

export interface VatReport {
  table: ReportTable;
  documents: { invoices: number; stornos: number };
  /** Totalul TVA al documentelor (cu semn) citit direct din antetul facturilor: trebuie să fie egal cu totalul tabelului. */
  documentTaxMinor: number;
}

/**
 * TVA-ul DEJA STOCAT pe facturile emise în perioadă (`invoice.issuedAt`), pe cotă: baza (net), TVA-ul și totalul din liniile
 * documentelor. Facturile numără cu +, stornourile cu −; rândurile care se scad (`discount`, `voucher`, `refund_offset`) se scad (aceeași regulă ca la
 * emitere). Proformele și documentele SIMULATE (DEMO) nu intră. **Nimic nu se recalculează**: dacă suma pe cote nu coincide cu
 * TVA-ul din antetele facturilor, raportul nu e de încredere și paritatea (testul de integrare) pică. Cere `reports.financial`;
 * Informativ: nu este document fiscal; sursa de adevăr este programul de facturare.
 */
export async function vatReport(
  db: Db,
  subject: PermissionSubject | null,
  input: { period: ReportPeriod },
): Promise<VatReport> {
  assertCan(subject, "reports.financial");
  assertCan(subject, "reports.read");
  const { from, to } = input.period;
  const [rates, headers] = await Promise.all([
    db.$queryRaw<Array<{ bps: number; net: bigint; tax: bigint; total: bigint }>>`
      SELECT il."taxRateBps" AS bps,
             COALESCE(SUM((CASE WHEN i.kind = 'storno' THEN -1 ELSE 1 END)
               * (CASE WHEN il.kind IN ('discount', 'voucher', 'refund_offset') THEN -1 ELSE 1 END) * il."netMinor"), 0)::bigint AS net,
             COALESCE(SUM((CASE WHEN i.kind = 'storno' THEN -1 ELSE 1 END)
               * (CASE WHEN il.kind IN ('discount', 'voucher', 'refund_offset') THEN -1 ELSE 1 END) * il."taxMinor"), 0)::bigint AS tax,
             COALESCE(SUM((CASE WHEN i.kind = 'storno' THEN -1 ELSE 1 END)
               * (CASE WHEN il.kind IN ('discount', 'voucher', 'refund_offset') THEN -1 ELSE 1 END) * il."lineTotalMinor"), 0)::bigint AS total
      FROM invoice_line il JOIN invoice i ON i.id = il."invoiceId"
      WHERE i.status = 'issued' AND i.kind IN ('invoice', 'storno') AND i.simulated = false
        AND i."issuedAt" >= ${from} AND i."issuedAt" < ${to}
      GROUP BY il."taxRateBps" ORDER BY il."taxRateBps"`,
    db.$queryRaw<Array<{ invoices: number; stornos: number; tax: bigint }>>`
      SELECT COUNT(*) FILTER (WHERE i.kind = 'invoice')::int AS invoices,
             COUNT(*) FILTER (WHERE i.kind = 'storno')::int AS stornos,
             COALESCE(SUM((CASE WHEN i.kind = 'storno' THEN -1 ELSE 1 END) * i."taxMinor"), 0)::bigint AS tax
      FROM invoice i
      WHERE i.status = 'issued' AND i.kind IN ('invoice', 'storno') AND i.simulated = false
        AND i."issuedAt" >= ${from} AND i."issuedAt" < ${to}`,
  ]);
  const rows: ReportRow[] = rates.map((r) => ({
    rate: `${r.bps / 100}`.replace(".", ",") + "%",
    base: Number(r.net),
    vat: Number(r.tax),
    total: Number(r.total),
  }));
  const sum = (key: "base" | "vat" | "total") => rows.reduce((acc, r) => acc + Number(r[key]), 0);
  return {
    table: {
      columns: [
        col("rate", "text"),
        col("base", "money", true),
        col("vat", "money", true),
        col("total", "money", true),
      ],
      rows,
      totals: { rate: null, base: sum("base"), vat: sum("vat"), total: sum("total") },
      total: rows.length,
      page: 1,
      pageSize: rows.length,
    },
    documents: { invoices: headers[0]?.invoices ?? 0, stornos: headers[0]?.stornos ?? 0 },
    documentTaxMinor: Number(headers[0]?.tax ?? 0n),
  };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Clienți (doar agregate)
// ---------------------------------------------------------------------------------------------------------------------------

/**
 * Clienți noi și recurenți în perioadă, DOAR agregate. Un client e identificat prin cont (`customerId`) sau, la oaspete, prin emailul
 * normalizat; identificatorul se folosește doar în interogare și nu iese din ea. **Nou** = prima lui comandă plasată (necanceleată, non-ciornă)
 * cade în perioadă; **recurent** = a mai comandat înainte de perioadă. Comenzile și vânzările din perioadă se atribuie segmentului
 * clientului. Valorile (vânzări, medie) cer `reports.financial`.
 */
export async function customersReport(
  db: Db,
  subject: PermissionSubject | null,
  input: { period: ReportPeriod },
): Promise<ReportTable> {
  const access = reportAccess(subject);
  const { from, to } = input.period;
  const rows = await db.$queryRaw<
    Array<{ isNew: boolean; customers: number; orders: number; sales: bigint }>
  >`
    WITH in_period AS (
      SELECT COALESCE(o."customerId", lower(o.email)) AS ident, o."totalMinor" AS total
      FROM customer_order o
      WHERE o.status NOT IN ('cancelled', 'draft') AND o."placedAt" >= ${from} AND o."placedAt" < ${to}
    ), firsts AS (
      SELECT COALESCE(o."customerId", lower(o.email)) AS ident, MIN(o."placedAt") AS first_at
      FROM customer_order o
      WHERE o.status NOT IN ('cancelled', 'draft')
        AND COALESCE(o."customerId", lower(o.email)) IN (SELECT ident FROM in_period)
      GROUP BY 1
    )
    SELECT (f.first_at >= ${from}) AS "isNew", COUNT(DISTINCT p.ident)::int AS customers, COUNT(*)::int AS orders,
           COALESCE(SUM(p.total), 0)::bigint AS sales
    FROM in_period p JOIN firsts f ON f.ident = p.ident
    GROUP BY 1`;
  const segment = (isNew: boolean): ReportRow => {
    const r = rows.find((x) => x.isNew === isNew);
    const sales = Number(r?.sales ?? 0n);
    const orders = r?.orders ?? 0;
    return {
      segment: isNew ? "new" : "returning",
      customers: r?.customers ?? 0,
      orders,
      sales,
      average: averageOrderMinor(sales, orders),
    };
  };
  const data = [segment(true), segment(false)];
  const totalOrders = data.reduce((acc, r) => acc + Number(r["orders"]), 0);
  const totalSales = data.reduce((acc, r) => acc + Number(r["sales"]), 0);
  return stripFinancial(
    {
      columns: [
        col("segment", "text"),
        col("customers", "int"),
        col("orders", "int"),
        col("sales", "money", true),
        col("average", "money", true),
      ],
      rows: data,
      totals: {
        segment: null,
        customers: data.reduce((acc, r) => acc + Number(r["customers"]), 0),
        orders: totalOrders,
        sales: totalSales,
        average: averageOrderMinor(totalSales, totalOrders),
      },
      total: data.length,
      page: 1,
      pageSize: data.length,
    },
    access,
  );
}
