"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { markOrderPickedUp, markPickedUpAndCollected } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getAudit } from "@/lib/admin-writes";
import { collectedAtFromDay } from "@/lib/collected-at";
import { errorCodeOf } from "@/lib/error-code";
import { parseMoneyInput } from "@/lib/money-input";
import { withPermission } from "@/lib/session";

/**
 * «Marchează ridicată» (Faza 14): pentru comenzile cu ridicare personală, adminul consemnează momentul ridicării; acesta pornește
 * fereastra de retur a clientului. Cere `orders.fulfill` (verificată pe server la fiecare apel); scrie auditul fără date ale clientului.
 */
export type PickupResult = { ok: true } | { ok: false; code: string };

export const markPickedUpAction = withPermission(
  "orders.fulfill",
  async (raw: unknown, subject): Promise<PickupResult> => {
    const parsed = z.strictObject({ orderId: z.string().min(1).max(64) }).safeParse(raw);
    if (!parsed.success) return { ok: false, code: "failed" };
    try {
      await markOrderPickedUp(getDb(), parsed.data.orderId, subject.email, new Date());
      await getAudit().record({
        actorId: subject.userId,
        actorLabel: subject.email,
        action: "order.picked_up",
        entity: "order",
        entityId: parsed.data.orderId,
        after: {},
      });
      revalidatePath(`/admin/comenzi/${parsed.data.orderId}`);
      return { ok: true };
    } catch (error) {
      return { ok: false, code: errorCodeOf(error, ["ORDER_"]) ?? "failed" };
    }
  },
  { action: "order.picked_up", entity: "order" },
);

const collectForm = z.strictObject({
  orderId: z.string().min(1).max(64),
  amount: z.string().max(40),
  /** AAAA-LL-ZZ, în ora magazinului. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  acceptDifference: z.boolean(),
});

export type PickupCollectResult =
  { ok: true; already: boolean; differenceMinor: number } | { ok: false; code: string };

/**
 * «Marchează ridicată și încasată»: doar ramburs cu ridicare personală (serviciul refuză orice altceva). Cere `orders.mark_paid`,
 * aceeași permisiune ca «Marchează încasat» din rambursurile curierului. Auditul păstrează sume, niciodată date ale clientului.
 */
export const markPickedUpAndCollectedAction = withPermission(
  "orders.mark_paid",
  async (raw: unknown, subject): Promise<PickupCollectResult> => {
    const parsed = collectForm.safeParse(raw);
    if (!parsed.success) return { ok: false, code: "invalid" };
    const amountMinor = parseMoneyInput(parsed.data.amount);
    if (amountMinor === null || amountMinor < 1) {
      return { ok: false, code: "ORDER_PAYMENT_AMOUNT_INVALID" };
    }
    const now = new Date();
    const collectedAt = collectedAtFromDay(parsed.data.date, now);
    if (!collectedAt) return { ok: false, code: "ORDER_PAYMENT_DATE_INVALID" };
    const { orderId, acceptDifference } = parsed.data;
    try {
      const result = await markPickedUpAndCollected(getDb(), orderId, {
        amountMinor,
        collectedAt,
        acceptDifference,
        actorLabel: subject.email,
        now,
      });
      if (!result.alreadyPaid) {
        await getAudit().record({
          actorId: subject.userId,
          actorLabel: subject.email,
          action: "order.cod-pickup-collected",
          entity: "order",
          entityId: orderId,
          after: {
            receivedMinor: amountMinor,
            differenceMinor: result.differenceMinor,
            acceptedDifference: acceptDifference,
          },
        });
      }
      revalidatePath(`/admin/comenzi/${orderId}`);
      revalidatePath("/admin/comenzi/rambursuri");
      return { ok: true, already: result.alreadyPaid, differenceMinor: result.differenceMinor };
    } catch (error) {
      return { ok: false, code: errorCodeOf(error, ["ORDER_"]) ?? "failed" };
    }
  },
  { action: "order.cod-pickup-collected", entity: "order" },
);
