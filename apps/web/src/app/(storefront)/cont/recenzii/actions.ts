"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import {
  ReviewError,
  ReviewValidationError,
  resolveClientIp,
  setReviewRequestOptOut,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { getCustomer } from "@/lib/account";
import { getReviewService, reviewsEnabled } from "@/lib/reviews";
import { getCounterStore, getSettings } from "@/lib/services";

/**
 * Acțiunile clientului pentru recenzii (Faza 17b). Fiecare: (1) cere funcția `reviews` pornită, (2) cere clientul autentificat,
 * (3) validează intrarea cu Zod, (4) apelează serviciul, care verifică proprietatea (IDOR: recenzia altuia «nu există»). Identificatorul
 * clientului vine DOAR din sesiune; `isVerified`, `orderId`, `status` și `reply` nu există în intrare. Limita pe client e în serviciu
 * (setări); limita pe adresa IP, aici.
 */
export type ReviewActionFailure = { ok: false; code: string; fields?: Record<string, string> };
export type ReviewActionResult<T = object> = ({ ok: true } & T) | ReviewActionFailure;

const fail = (code: string, fields?: Record<string, string>): ReviewActionFailure => ({
  ok: false,
  code,
  ...(fields && { fields }),
});

function codeOf(error: unknown): ReviewActionFailure {
  if (error instanceof ReviewValidationError)
    return fail("VALIDATION", error.fields as Record<string, string>);
  if (error instanceof ReviewError) return fail(error.code);
  // doar felul erorii în jurnal (textul recenziei nu intră niciodată)
  const { name, code } = error as { name?: unknown; code?: unknown };
  getLogger().error({ name, code }, "acțiune de recenzie eșuată");
  return fail("failed");
}

/** Limita pe adresa IP, pe oră (din setări). Fără IP de încredere nu se aplică (rămâne limita pe client). */
async function ipAllowed(): Promise<boolean> {
  const settings = getSettings();
  const [{ trustedProxyHops }, { maxPerIpPerHour }] = await Promise.all([
    settings.getGroup("auth"),
    settings.getGroup("reviews"),
  ]);
  const ip = resolveClientIp(await headers(), trustedProxyHops);
  if (ip === null) return true;
  const counter = await getCounterStore().increment(`reviews:ip:${ip}`, 3_600);
  return counter.count <= maxPerIpPerHour;
}

const id = z.string().min(1).max(64);
const content = {
  rating: z.number(),
  title: z.string().max(2_000).optional(),
  body: z.string().max(20_000),
  displayChoice: z.enum(["initial", "anonymous"]).optional(),
};

async function guard(): Promise<{ customerId: string } | ReviewActionFailure> {
  if (!(await reviewsEnabled())) return fail("REVIEW_DISABLED");
  const customer = await getCustomer();
  if (!customer) return fail("unauthenticated");
  return { customerId: customer.user.id };
}

const isFailure = (
  value: { customerId: string } | ReviewActionFailure,
): value is ReviewActionFailure => "ok" in value;

export async function submitReviewAction(
  raw: unknown,
): Promise<ReviewActionResult<{ id: string }>> {
  const parsed = z.object({ productId: id, ...content }).safeParse(raw);
  if (!parsed.success) return fail("VALIDATION");
  const who = await guard();
  if (isFailure(who)) return who;
  if (!(await ipAllowed())) return fail("REVIEW_RATE_LIMITED");
  try {
    const created = await getReviewService().submit(who.customerId, parsed.data);
    revalidatePath("/cont/recenzii");
    return { ok: true, id: created.id };
  } catch (error) {
    return codeOf(error);
  }
}

export async function editReviewAction(raw: unknown): Promise<ReviewActionResult> {
  const parsed = z.object({ id, ...content }).safeParse(raw);
  if (!parsed.success) return fail("VALIDATION");
  const who = await guard();
  if (isFailure(who)) return who;
  if (!(await ipAllowed())) return fail("REVIEW_RATE_LIMITED");
  try {
    const { id: reviewId, ...data } = parsed.data;
    await getReviewService().edit(who.customerId, reviewId, data);
    revalidatePath("/cont/recenzii");
    return { ok: true };
  } catch (error) {
    return codeOf(error);
  }
}

export async function deleteOwnReviewAction(raw: unknown): Promise<ReviewActionResult> {
  const parsed = z.object({ id }).safeParse(raw);
  if (!parsed.success) return fail("VALIDATION");
  const who = await guard();
  if (isFailure(who)) return who;
  try {
    await getReviewService().deleteOwn(who.customerId, parsed.data.id);
    revalidatePath("/cont/recenzii");
    return { ok: true };
  } catch (error) {
    return codeOf(error);
  }
}

/** «Nu mai primi cereri de recenzie» (și opusul): preferința clientului din sesiune. */
export async function setReviewRequestsAction(raw: unknown): Promise<ReviewActionResult> {
  const parsed = z.object({ optedOut: z.boolean() }).safeParse(raw);
  if (!parsed.success) return fail("VALIDATION");
  const who = await guard();
  if (isFailure(who)) return who;
  try {
    await setReviewRequestOptOut(getDb(), who.customerId, parsed.data.optedOut);
    revalidatePath("/cont/recenzii");
    return { ok: true };
  } catch (error) {
    return codeOf(error);
  }
}
