import type { Db } from "../db-tx";
import { countInvoicesNeedingAttention } from "../invoicing/invoice-read";
import { countOrderViews } from "../orders/admin-order-list";
import { paymentCounters } from "../payments/payment-admin";
import type { AdminCounters } from "./admin-notifications";

/**
 * Contoarele din meniul de admin (Faza 11), DOAR cu datele lor: comenzi de procesat, plăți care necesită atenție, notificări de
 * plată blocate, emailuri blocate, retururi noi, mesaje necitite și recenzii de moderat. Fiecare folosește aceeași condiție ca lista pe care o deschide (un test compară contorul cu
 * lista), cu interogări pe coloane indexate. Aplicația le ține în cache câteva secunde; adevărul rămâne în lista de sub ele.
 */
export async function adminCounters(db: Db, now: Date): Promise<AdminCounters> {
  const [
    views,
    payments,
    emailsFailed,
    invoicesAttention,
    returnsRequested,
    contactNew,
    reviewsPending,
  ] = await Promise.all([
    countOrderViews(db),
    paymentCounters(db, now),
    db.emailDispatch.count({ where: { status: "failed" } }),
    countInvoicesNeedingAttention(db),
    db.returnRequest.count({ where: { status: "requested" } }),
    db.contactMessage.count({ where: { status: "new" } }),
    db.review.count({ where: { status: "pending" } }),
  ]);
  return {
    ordersToProcess: views.to_process,
    paymentsAttention: payments.attention,
    stuckEvents: payments.stuckEvents,
    emailsFailed,
    invoicesAttention,
    returnsRequested,
    contactNew,
    reviewsPending,
  };
}
