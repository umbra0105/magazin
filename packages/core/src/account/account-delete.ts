import { inTx, type Db } from "../db-tx";
import { anonymizeAccessLogs } from "../digital/digital-privacy";
import { OPEN_RETURN_STATUSES } from "../returns/return-constants";
import { eraseMarketingData } from "../marketing/marketing-privacy";
import { lockSummary, recomputeSummaryInTx } from "../reviews/review-summary";
import { anonymizeVoucherData } from "../vouchers/voucher-privacy";
import { AccountError } from "./account-errors";
import { ownedOrdersWhere, type AccountUser } from "./order-ownership";

/**
 * Ștergerea contului = ANONIMIZAREA lui (decizia 2026-11-22, D4). Comenzile, facturile și `OrderLine.productSnapshot` rămân
 * NESCHIMBATE (obligație fiscală; termenul de păstrare e o setare, de confirmat cu avocatul, INTREBARI-AVOCAT 3.3).
 *
 * Se anonimizează: numele, emailul, telefonul, adresele salvate, wishlist-ul, preferințele; conturile de autentificare (parola) și
 * sesiunile se șterg, deci contul nu se mai poate autentifica. Rândul `user` rămâne (comenzile și retururile îl referă), cu un email
 * de înlocuire care nu mai aparține nimănui. Refuzată cât timp clientul are comenzi nefinalizate (`pending`, `confirmed`,
 * `processing`) sau un retur deschis. Parola o verifică apelantul (acțiunea de server), înaintea acestui apel.
 *
 * Emailul clientului NU se scrie în jurnalul de audit (imuabil): apelantul folosește doar identificatorul intern.
 *
 * Recenziile (Faza 17b, decizia utilizatorului din 2026-12-09, varianta A): se șterg TOATE recenziile clientului (în așteptare,
 * aprobate, respinse), cu răspunsurile magazinului, în aceeași tranzacție; sumarul fiecărui produs afectat se reface tot acolo
 * (sub blocarea rândului de sumar, în ordinea id-urilor). Apelantul primește produsele afectate ca să invalideze cache-ul și să
 * scrie în audit DOAR numărul și produsele, niciodată textul.
 */
export const UNFINISHED_ORDER_STATUSES = ["pending", "confirmed", "processing"] as const;

export interface DeleteBlockers {
  unfinishedOrders: number;
  openReturns: number;
}

export async function accountDeleteBlockers(db: Db, user: AccountUser): Promise<DeleteBlockers> {
  const [unfinishedOrders, openReturns] = await Promise.all([
    db.order.count({
      where: { AND: [ownedOrdersWhere(user), { status: { in: [...UNFINISHED_ORDER_STATUSES] } }] },
    }),
    db.returnRequest.count({
      where: { userId: user.id, status: { in: [...OPEN_RETURN_STATUSES] } },
    }),
  ]);
  return { unfinishedOrders, openReturns };
}

/** Adresa de înlocuire: nu aparține nimănui (domeniul rezervat `.invalid`). */
export const anonymizedEmail = (userId: string): string => `sters-${userId}@anonimizat.invalid`;

export interface AnonymizeResult {
  deletedReviews: number;
  /** Produsele ale căror recenzii s-au șters (sumarul lor s-a refăcut). */
  productIds: string[];
}

export async function anonymizeAccount(
  db: Db,
  user: AccountUser,
  now: Date,
): Promise<AnonymizeResult> {
  return inTx(db, async (tx) => {
    // blocarea contului: două cereri simultane de ștergere se serializează
    await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${user.id} FOR UPDATE`;
    const fresh = await tx.user.findUnique({
      where: { id: user.id },
      select: { anonymizedAt: true, email: true, emailVerified: true },
    });
    if (!fresh) throw new AccountError("ACCOUNT_PROFILE_INVALID", "Contul nu există");
    if (fresh.anonymizedAt) return { deletedReviews: 0, productIds: [] }; // idempotent
    const current: AccountUser = {
      ...user,
      email: fresh.email,
      emailVerified: fresh.emailVerified,
    };
    if ((await tx.userRole.count({ where: { userId: user.id } })) > 0) {
      // conturile cu rol în administrare nu se șterg din cont (se dezactivează de un administrator)
      throw new AccountError(
        "ACCOUNT_DELETE_BLOCKED",
        "Un cont cu acces în administrare nu se șterge din cont",
        { staff: true },
      );
    }
    const blockers = await accountDeleteBlockers(tx, current);
    if (blockers.unfinishedOrders > 0 || blockers.openReturns > 0) {
      throw new AccountError(
        "ACCOUNT_DELETE_BLOCKED",
        "Contul nu se poate șterge cât ai comenzi nefinalizate sau un retur deschis",
        { ...blockers },
      );
    }
    // IP-ul și user-agent-ul din jurnalul accesărilor digitale nu rămân după ștergerea contului (Faza 14b)
    await anonymizeAccessLogs(tx, user.id);
    // destinatarul și mesajul voucherelor cadou (Faza 15c), cât emailul contului e încă cel real
    await anonymizeVoucherData(tx, current);
    // recenziile clientului: șterse, apoi sumarul produselor afectate refăcut (aceeași tranzacție ca anonimizarea)
    const owned = await tx.review.findMany({
      where: { customerId: user.id },
      select: { productId: true },
    });
    const productIds = [...new Set(owned.map((review) => review.productId))].sort();
    for (const productId of productIds) await lockSummary(tx, productId);
    const deleted = await tx.review.deleteMany({ where: { customerId: user.id } });
    for (const productId of productIds) await recomputeSummaryInTx(tx, productId);
    // abonarea la newsletter și mementourile de coș: șterse cu adresa REALĂ (încă neanonimizată), în aceeași tranzacție
    await eraseMarketingData(tx, { userId: user.id, email: fresh.email });
    await tx.session.deleteMany({ where: { userId: user.id } });
    await tx.account.deleteMany({ where: { userId: user.id } });
    await tx.customerAddress.deleteMany({ where: { userId: user.id } });
    await tx.wishlistItem.deleteMany({ where: { userId: user.id } });
    await tx.customerPreference.deleteMany({ where: { userId: user.id } });
    await tx.user.update({
      where: { id: user.id },
      data: {
        name: "Cont șters",
        email: anonymizedEmail(user.id),
        emailVerified: false,
        image: null,
        anonymizedAt: now,
      },
    });
    return { deletedReviews: deleted.count, productIds };
  });
}
