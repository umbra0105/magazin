import type { Prisma } from "@ecom/db";
import { inTx, type Db } from "../db-tx";
import { OrderError } from "../orders/order-errors";
import { BANK_REFERENCE_MAX, BANK_REFERENCE_MIN } from "../orders/order-payments-admin";
import { markOrderPickedUpInTx } from "../orders/order-pickup";
import { lockOrder, transitionOrder } from "../orders/order-service";
import { flagAttention } from "../payments/payment-db";

/**
 * Reconcilierea rambursului (Faza 12, D7): comenzile cu ramburs EXPEDIATE și încă nevirate de curier, și acțiunea «Marchează
 * încasat» (suma, referința și data virării). Reface exact mecanismul «Marchează plătit» din Faza 11 (`markBankTransferPaid`), pentru
 * ramburs:
 *  - cere SUMA virată, REFERINȚA din extras și DATA;
 *  - o sumă diferită de totalul comenzii se REFUZĂ fără decizie explicită (`acceptDifference`); cu decizie, plata se înregistrează cu
 *    suma primită (`capturedAmountMinor`) și intră în «necesită atenție» (`amount_mismatch`), ca diferența să nu se piardă;
 *  - e idempotentă (o comandă deja încasată nu scrie alt eveniment) și sub blocarea comenzii;
 *  - NU adaugă reguli noi pe bani: fără comisioane, fără alt moment de încasare decât virarea confirmată de admin, fără recalculare
 *    de sume. Spre deosebire de transferul bancar, stocul nu se atinge (la ramburs stocul s-a angajat la plasare).
 * Evenimentul e `payment.cod_collected` (fără email către client: plata la curier a fost deja făcută la livrare); permisiunea
 * (`orders.mark_paid`) și auditul sunt ale acțiunii din admin.
 */
export interface CodRow {
  orderId: string;
  number: string;
  /** Totalul comenzii = ce trebuie să vireze curierul. */
  totalMinor: number;
  shipmentId: string;
  carrier: string;
  awb: string;
  shipmentStatus: string;
  shippedAt: Date;
  deliveredAt: Date | null;
}

/** Comenzile cu ramburs expediate (în tranzit sau livrate) și încă neîncasate, cele mai vechi întâi. */
export async function listCodReconciliation(
  db: Db,
  options: { limit?: number; offset?: number } = {},
): Promise<{ rows: CodRow[]; total: number }> {
  const where: Prisma.OrderWhereInput = {
    paymentMethod: "cod",
    paymentStatus: "pending",
    status: { in: ["confirmed", "processing"] },
    fulfillmentStatus: { in: ["in_transit", "delivered"] },
    shipments: { some: { kind: "outbound", status: { not: "cancelled" } } },
  };
  const [rows, total] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: [{ placedAt: "asc" }, { id: "asc" }],
      take: options.limit ?? 50,
      skip: options.offset ?? 0,
      select: {
        id: true,
        number: true,
        totalMinor: true,
        shipments: {
          where: { kind: "outbound", status: { not: "cancelled" } },
          take: 1,
          select: {
            id: true,
            carrier: true,
            awb: true,
            status: true,
            createdAt: true,
            deliveredAt: true,
          },
        },
      },
    }),
    db.order.count({ where }),
  ]);
  return {
    total,
    rows: rows.flatMap((order) => {
      const shipment = order.shipments[0];
      if (!shipment) return [];
      return [
        {
          orderId: order.id,
          number: order.number,
          totalMinor: order.totalMinor,
          shipmentId: shipment.id,
          carrier: shipment.carrier,
          awb: shipment.awb,
          shipmentStatus: shipment.status,
          shippedAt: shipment.createdAt,
          deliveredAt: shipment.deliveredAt,
        },
      ];
    }),
  };
}

export interface MarkCodCollectedInput {
  /** Suma virată de curier, în bani. */
  amountMinor: number;
  /** Referința operațiunii din extras. */
  reference: string;
  /** Data virării (nu în viitor, nu înaintea plasării comenzii). */
  collectedAt: Date;
  /** Decizia explicită de a înregistra o sumă diferită de total. */
  acceptDifference?: boolean;
  actorLabel: string;
  now: Date;
}

export interface MarkCodCollectedResult {
  alreadyPaid: boolean;
  differenceMinor: number;
}

/** Regulile de intrare ale unei încasări de ramburs: suma e un număr întreg pozitiv de bani, data nu e în viitor. */
function assertCollection(input: { amountMinor: number; collectedAt: Date; now: Date }): void {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new OrderError("ORDER_PAYMENT_AMOUNT_INVALID", "Suma virată trebuie să fie pozitivă");
  }
  if (
    Number.isNaN(input.collectedAt.getTime()) ||
    input.collectedAt.getTime() > input.now.getTime()
  ) {
    throw new OrderError("ORDER_PAYMENT_DATE_INVALID", "Data virării nu poate fi în viitor");
  }
}

function assertNotBeforeOrder(collectedAt: Date, placedAt: Date): void {
  if (collectedAt.getTime() < placedAt.getTime()) {
    throw new OrderError("ORDER_PAYMENT_DATE_INVALID", "Data virării e înaintea plasării comenzii");
  }
}

/** O sumă diferită de total se REFUZĂ fără decizie explicită. Întoarce diferența (primit minus total). */
function decideDifference(
  expectedMinor: number,
  receivedMinor: number,
  acceptDifference: boolean | undefined,
): number {
  const difference = receivedMinor - expectedMinor;
  if (difference !== 0 && acceptDifference !== true) {
    throw new OrderError(
      "ORDER_PAYMENT_AMOUNT_MISMATCH",
      "Suma virată diferă de totalul comenzii: confirmă decizia explicit",
      { expectedMinor, receivedMinor, differenceMinor: difference },
    );
  }
  return difference;
}

interface CodPaymentRecord {
  amountMinor: number;
  differenceMinor: number;
  collectedAt: Date;
  /** Ce se păstrează pe plată (de unde vine înregistrarea). */
  rawPayload: Record<string, string>;
  event: { message: string; data: Record<string, string | number> };
  actorLabel: string;
  now: Date;
}

/**
 * SINGURUL loc care încasează un ramburs: plata în așteptare devine «încasată» cu suma primită, comanda trece la «plătită» prin
 * state machine (`payment.cod_collected`), iar o diferență intră în «necesită atenție». Apelantul ține comanda blocată și a
 * verificat că are voie.
 */
async function recordCodPaymentInTx(
  tx: Db,
  orderId: string,
  record: CodPaymentRecord,
): Promise<void> {
  const payment = await tx.payment.findFirstOrThrow({
    where: { orderId, status: "pending" },
    orderBy: { attemptNo: "asc" },
    select: { id: true },
  });
  await tx.payment.update({
    where: { id: payment.id },
    data: {
      status: "paid",
      capturedAt: record.collectedAt,
      capturedAmountMinor: record.amountMinor,
      capturedCurrency: "RON",
      rawPayload: record.rawPayload,
    },
  });
  await transitionOrder(
    tx,
    orderId,
    { paymentStatus: "paid" },
    {
      type: "payment.cod_collected",
      message: record.event.message,
      data: record.event.data,
      actorLabel: record.actorLabel,
    },
    record.now,
  );
  if (record.differenceMinor !== 0) {
    await flagAttention(tx, payment.id, "amount_mismatch", record.now);
  }
}

export async function markCodCollected(
  db: Db,
  orderId: string,
  input: MarkCodCollectedInput,
): Promise<MarkCodCollectedResult> {
  const reference = input.reference.trim();
  if (reference.length < BANK_REFERENCE_MIN || reference.length > BANK_REFERENCE_MAX) {
    throw new OrderError(
      "ORDER_PAYMENT_REFERENCE_INVALID",
      `Referința din extras are între ${BANK_REFERENCE_MIN} și ${BANK_REFERENCE_MAX} de caractere`,
    );
  }
  assertCollection(input);
  return inTx(db, async (tx) => {
    const states = await lockOrder(tx, orderId);
    if (!states) throw new OrderError("ORDER_NOT_FOUND", "Comanda nu există", { orderId });
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { totalMinor: true, paymentMethod: true, placedAt: true },
    });
    if (order.paymentMethod !== "cod") {
      throw new OrderError("ORDER_PAYMENT_NOT_PENDING", "Comanda nu se plătește cu ramburs");
    }
    if (states.paymentStatus === "paid") return { alreadyPaid: true, differenceMinor: 0 };
    assertNotBeforeOrder(input.collectedAt, order.placedAt);
    if (
      states.paymentStatus !== "pending" ||
      !["confirmed", "processing"].includes(states.status) ||
      !["in_transit", "delivered"].includes(states.fulfillmentStatus)
    ) {
      throw new OrderError(
        "ORDER_PAYMENT_NOT_PENDING",
        "Rambursul se încasează doar pentru o comandă expediată și neplătită",
        { status: states.status, fulfillmentStatus: states.fulfillmentStatus },
      );
    }
    const difference = decideDifference(
      order.totalMinor,
      input.amountMinor,
      input.acceptDifference,
    );
    await recordCodPaymentInTx(tx, orderId, {
      amountMinor: input.amountMinor,
      differenceMinor: difference,
      collectedAt: input.collectedAt,
      rawPayload: { source: "admin", reference },
      event: {
        message:
          difference === 0
            ? "Rambursul a fost încasat (virat de curier) și înregistrat de admin"
            : "Rambursul a fost înregistrat de admin cu o sumă diferită de total",
        data: { reference, receivedMinor: input.amountMinor, differenceMinor: difference },
      },
      actorLabel: input.actorLabel,
      now: input.now,
    });
    return { alreadyPaid: false, differenceMinor: difference };
  });
}

/** «Marchează ridicată și încasată»: la fel ca virarea de la curier, dar fără referință de extras. */
export type MarkPickedUpAndCollectedInput = Omit<MarkCodCollectedInput, "reference">;

/**
 * Ramburs CU ridicare personală (decizia utilizatorului, 2026-11-26): clientul ia comanda și plătește în magazin, deci ridicarea
 * și încasarea sunt O SINGURĂ acțiune, într-o singură tranzacție, cu comanda blocată. Nu e o a doua cale de plată: ridicarea e
 * `markOrderPickedUpInTx`, încasarea e `recordCodPaymentInTx`, cu aceleași reguli de sumă și dată ca la virarea de la curier.
 * La ramburs factura s-a emis la plasare: aici nu se emite și nu se stornează nimic. La orice altă combinație (card, transfer,
 * ramburs prin curier) refuză. O comandă deja încasată nu se mai modifică; una deja marcată ridicată, dar neîncasată, doar se
 * încasează. Permisiunea (`orders.mark_paid`) și auditul sunt ale acțiunii din admin.
 */
export async function markPickedUpAndCollected(
  db: Db,
  orderId: string,
  input: MarkPickedUpAndCollectedInput,
): Promise<MarkCodCollectedResult> {
  assertCollection(input);
  return inTx(db, async (tx) => {
    const states = await lockOrder(tx, orderId);
    if (!states) throw new OrderError("ORDER_NOT_FOUND", "Comanda nu există", { orderId });
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { totalMinor: true, paymentMethod: true, placedAt: true, shippingSnapshot: true },
    });
    if (order.paymentMethod !== "cod") {
      throw new OrderError("ORDER_PAYMENT_NOT_PENDING", "Comanda nu se plătește cu ramburs");
    }
    if ((order.shippingSnapshot as { kind?: unknown } | null)?.kind !== "pickup") {
      throw new OrderError(
        "ORDER_PICKUP_INVALID",
        "Doar o comandă cu ridicare personală se marchează «ridicată și încasată»",
      );
    }
    if (states.paymentStatus === "paid") return { alreadyPaid: true, differenceMinor: 0 };
    if (
      states.paymentStatus !== "pending" ||
      !["confirmed", "processing"].includes(states.status)
    ) {
      throw new OrderError(
        "ORDER_PAYMENT_NOT_PENDING",
        "Rambursul se încasează doar pentru o comandă activă și neplătită",
        { status: states.status, paymentStatus: states.paymentStatus },
      );
    }
    assertNotBeforeOrder(input.collectedAt, order.placedAt);
    const difference = decideDifference(
      order.totalMinor,
      input.amountMinor,
      input.acceptDifference,
    );
    await markOrderPickedUpInTx(tx, orderId, input.actorLabel, input.now);
    await recordCodPaymentInTx(tx, orderId, {
      amountMinor: input.amountMinor,
      differenceMinor: difference,
      collectedAt: input.collectedAt,
      rawPayload: { source: "admin", at: "pickup" },
      event: {
        message:
          difference === 0
            ? "Rambursul a fost încasat la ridicare și înregistrat de admin"
            : "Rambursul încasat la ridicare a fost înregistrat de admin cu o sumă diferită de total",
        data: { receivedMinor: input.amountMinor, differenceMinor: difference },
      },
      actorLabel: input.actorLabel,
      now: input.now,
    });
    return { alreadyPaid: false, differenceMinor: difference };
  });
}
