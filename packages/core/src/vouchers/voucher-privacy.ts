import { ownedOrdersWhere, type AccountUser } from "../account/order-ownership";
import type { Db } from "../db-tx";
import { voucherLastFour } from "./voucher-codes";

/**
 * Datele personale ale voucherelor cadou (Faza 15c, D17). Adresa destinatarului și mesajul sunt ale unor oameni; codul, soldul
 * și registrul sunt evidența banilor.
 *  - export: voucherele CUMPĂRATE (cui au fost trimise) și cele PRIMITE pe emailul verificat al contului (cu mesajul și
 *    mișcările). Codul apare doar cu ultimele 4 caractere; mesajul, doar la destinatar. Ce face destinatarul cu voucherul nu
 *    intră în datele cumpărătorului.
 *  - ștergere: pe emailul verificat se anonimizează destinatarul și mesajul; mesajul scris de cumpărător se șterge; adresa
 *    destinatarului unui voucher cumpărat rămâne a lui (voucherul e al lui). Soldurile și registrul nu se ating.
 */

const sameEmail = (email: string) => ({ equals: email, mode: "insensitive" as const });

async function ownedOrders(db: Db, user: AccountUser) {
  return db.order.findMany({
    where: ownedOrdersWhere(user),
    select: { id: true, number: true },
  });
}

export async function buildVoucherExport(db: Db, user: AccountUser) {
  const orders = await ownedOrders(db, user);
  const numberOf = new Map(orders.map((order) => [order.id, order.number]));
  const purchased = await db.voucher.findMany({
    where: { purchasedOrderId: { in: [...numberOf.keys()] } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      code: true,
      initialValueMinor: true,
      createdAt: true,
      expiresAt: true,
      issuedToEmail: true,
      purchasedOrderId: true,
    },
  });
  const received = user.emailVerified
    ? await db.voucher.findMany({
        where: { issuedToEmail: sameEmail(user.email) },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: {
          code: true,
          initialValueMinor: true,
          balanceMinor: true,
          status: true,
          createdAt: true,
          expiresAt: true,
          message: true,
          transactions: {
            orderBy: { seq: "asc" },
            select: { type: true, amountMinor: true, createdAt: true },
          },
        },
      })
    : [];
  if (purchased.length === 0 && received.length === 0) return null;
  return {
    purchased: purchased.map((v) => ({
      lastFour: voucherLastFour(v.code),
      orderNumber: numberOf.get(v.purchasedOrderId ?? "") ?? null,
      valueMinor: v.initialValueMinor,
      createdAt: v.createdAt.toISOString(),
      expiresAt: v.expiresAt.toISOString(),
      recipientEmail: v.issuedToEmail,
    })),
    received: received.map((v) => ({
      lastFour: voucherLastFour(v.code),
      valueMinor: v.initialValueMinor,
      balanceMinor: v.balanceMinor,
      status: v.status,
      createdAt: v.createdAt.toISOString(),
      expiresAt: v.expiresAt.toISOString(),
      message: v.message,
      movements: v.transactions.map((t) => ({
        type: t.type,
        amountMinor: t.amountMinor,
        at: t.createdAt.toISOString(),
      })),
    })),
  };
}

/** În tranzacția ștergerii contului, ÎNAINTE ca emailul contului să fie înlocuit. */
export async function anonymizeVoucherData(tx: Db, user: AccountUser): Promise<void> {
  const orderIds = (await ownedOrders(tx, user)).map((order) => order.id);
  // ce a scris contul, ca cumpărător
  await tx.voucher.updateMany({
    where: { purchasedOrderId: { in: orderIds } },
    data: { message: null },
  });
  await tx.orderLine.updateMany({
    where: { orderId: { in: orderIds }, isGiftVoucher: true },
    data: { giftMessage: null },
  });
  // voucherele din coș poartă adresa altcuiva
  await tx.cartItem.deleteMany({
    where: { cart: { userId: user.id }, giftRecipientEmail: { not: null } },
  });
  // ca destinatar: doar pe un email verificat (altfel oricine ar putea șterge datele altcuiva)
  if (!user.emailVerified) return;
  await tx.voucher.updateMany({
    where: { issuedToEmail: sameEmail(user.email) },
    data: { issuedToEmail: null, message: null },
  });
  await tx.orderLine.updateMany({
    where: { isGiftVoucher: true, giftRecipientEmail: sameEmail(user.email) },
    data: { giftRecipientEmail: null, giftMessage: null },
  });
}
