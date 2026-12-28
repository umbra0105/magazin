import type { Prisma, PrismaClient } from "@ecom/db";
import { countInvoicesNeedingAttention } from "../invoicing/invoice-read";
import { buildOrderWhere, countOrderViews } from "../orders/admin-order-list";
import { paymentCounters } from "../payments/payment-admin";
import { can, type PermissionSubject } from "../rbac/can";
import { OPEN_RETURN_STATUSES } from "../returns/return-constants";
import { listLateShipments, type LateSettings } from "../shipping/late-shipments";
import { previousPeriod, resolveReportPeriod, type ReportPeriod } from "./period";
import { dailySales, salesSummary, type DailySalesPoint, type SalesSummary } from "./sales-report";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Coada comenzilor din Panou (mini-faza `admin-panou-comenzi`): aceleași vederi ca lista de comenzi, deci aceleași numere.
 */
export interface DashboardOrders {
  toProcess: number;
  attention: number;
  paymentPending: number;
  supplier: number;
  /** Cea mai veche comandă de procesat. */
  oldestToProcessAt: Date | null;
  /** De încasat în comenzile cu plata în așteptare. Doar cu `reports.financial`. */
  pendingTotalMinor?: number;
}

async function dashboardOrders(db: Db, money: boolean): Promise<DashboardOrders> {
  const [views, oldest, pending] = await Promise.all([
    countOrderViews(db),
    db.order.findFirst({
      where: buildOrderWhere({ view: "to_process" }),
      orderBy: [{ placedAt: "asc" }, { id: "asc" }],
      select: { placedAt: true },
    }),
    money
      ? db.order.aggregate({
          where: buildOrderWhere({ view: "payment_pending" }),
          _sum: { totalMinor: true },
        })
      : null,
  ]);
  return {
    toProcess: views.to_process,
    attention: views.attention,
    paymentPending: views.payment_pending,
    supplier: views.supplier,
    oldestToProcessAt: oldest?.placedAt ?? null,
    ...(pending ? { pendingTotalMinor: pending._sum.totalMinor ?? 0 } : {}),
  };
}

/**
 * Indicatorii din Panou (Faza 20a). Fiecare card apare DOAR dacă utilizatorul are permisiunea sursei lui (cardurile cu bani cer
 * `reports.financial`); o cifră pe care utilizatorul n-o poate vedea nu se calculează și nu se trimite. Un card care nu se poate
 * încărca nu strică Panoul: întoarce `{ ok: false }` și interfața arată «nu se poate încărca acum». Interogări în paralel, în număr fix.
 * Sursele cifrelor sunt aceleași ca ale ecranelor spre care duc cardurile (nu se definește nimic a doua oară).
 */

export type CardResult<T> = { ok: true; value: T } | { ok: false };

async function guard<T>(run: () => Promise<T>): Promise<CardResult<T>> {
  try {
    return { ok: true, value: await run() };
  } catch {
    return { ok: false };
  }
}

export interface DashboardIndicators {
  /** Ultimele 7 zile și cele 7 dinaintea lor (comenzi, vânzări, valoare medie). Absente fără permisiune. */
  sales?: CardResult<SalesSummary>;
  /** La fel pentru ultimele 30 de zile (perioada graficului). */
  sales30?: CardResult<SalesSummary>;
  /** Coada comenzilor. Doar cu `orders.read`. */
  orders?: CardResult<DashboardOrders>;
  /** Mesajele de contact noi. Doar cu `contact.read`. */
  contactNew?: CardResult<number>;
  /** Recenziile în așteptare. Doar cu `reviews.read` și funcția pornită. */
  reviewsPending?: CardResult<number>;
  paymentsAttention?: CardResult<number>;
  openReturns?: CardResult<number>;
  lateShipments?: CardResult<number>;
  invoiceProblems?: CardResult<number>;
  /** Vânzările pe zi, ultimele 30 de zile, și perioada anterioară (linia punctată). Doar cu `reports.financial`. */
  chart?: CardResult<{ current: DailySalesPoint[]; previous: DailySalesPoint[] }>;
  periods: { cards: ReportPeriod; chart: ReportPeriod };
}

export interface DashboardInput {
  now: Date;
  timeZone: string;
  late: LateSettings;
  features?: { reviews: boolean };
}

export async function dashboardIndicators(
  db: Db,
  subject: PermissionSubject | null,
  input: DashboardInput,
): Promise<DashboardIndicators> {
  const cards = resolveReportPeriod({ preset: "last7" }, input.timeZone, input.now);
  const chart = resolveReportPeriod({ preset: "last30" }, input.timeZone, input.now);
  const canRead = can(subject, "reports.read");
  const canMoney = canRead && can(subject, "reports.financial");
  const [
    sales,
    sales30,
    orders,
    contactNew,
    reviewsPending,
    paymentsAttention,
    openReturns,
    lateShipments,
    invoiceProblems,
    chartData,
  ] = await Promise.all([
    canRead ? guard(() => salesSummary(db, subject, cards, input.timeZone)) : undefined,
    canRead ? guard(() => salesSummary(db, subject, chart, input.timeZone)) : undefined,
    can(subject, "orders.read") ? guard(() => dashboardOrders(db, canMoney)) : undefined,
    can(subject, "contact.read")
      ? guard(() => db.contactMessage.count({ where: { status: "new" } }))
      : undefined,
    can(subject, "reviews.read") && input.features?.reviews
      ? guard(() => db.review.count({ where: { status: "pending" } }))
      : undefined,
    can(subject, "payments.read")
      ? guard(async () => (await paymentCounters(db, input.now)).attention)
      : undefined,
    can(subject, "returns.view")
      ? guard(() =>
          db.returnRequest.count({ where: { status: { in: [...OPEN_RETURN_STATUSES] } } }),
        )
      : undefined,
    canRead
      ? guard(async () => (await listLateShipments(db, subject, input.late, input.now)).length)
      : undefined,
    can(subject, "invoices.read") ? guard(() => countInvoicesNeedingAttention(db)) : undefined,
    canMoney
      ? guard(async () => {
          const [current, previous] = await Promise.all([
            dailySales(db, subject, chart, input.timeZone),
            dailySales(db, subject, previousPeriod(chart, input.timeZone), input.timeZone),
          ]);
          return { current, previous };
        })
      : undefined,
  ]);
  return {
    ...(sales ? { sales } : {}),
    ...(sales30 ? { sales30 } : {}),
    ...(orders ? { orders } : {}),
    ...(contactNew ? { contactNew } : {}),
    ...(reviewsPending ? { reviewsPending } : {}),
    ...(paymentsAttention ? { paymentsAttention } : {}),
    ...(openReturns ? { openReturns } : {}),
    ...(lateShipments ? { lateShipments } : {}),
    ...(invoiceProblems ? { invoiceProblems } : {}),
    ...(chartData ? { chart: chartData } : {}),
    periods: { cards, chart },
  };
}
