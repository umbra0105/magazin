"use server";

import { z } from "zod";
import { CartError, VoucherError, type CartMutation, type CartView } from "@ecom/core";
import { getLogger, quantityFromTicks, type Quantity } from "@ecom/shared";
import {
  allowCartMutation,
  clearCartCookie,
  getCartService,
  resolveCartOwner,
  resolveOwnerForWrite,
  setCartCookie,
} from "@/lib/cart";
import { couponReasonText, toCartDto, type CartDto } from "@/lib/cart-dto";
import { discountAttempts } from "@/lib/discount-attempts";
import { formatMoney } from "@/lib/money-input";
import { getStorefrontFormat } from "@/lib/storefront-catalog";
import { getMessages } from "@/messages";

/**
 * Acțiunile coșului (Faza 8), apelate din interfață. Fiecare: validează intrarea cu Zod, aplică limita de modificări pe minut,
 * lasă serviciul (`CartService`) să valideze pasul, stocul și plafoanele PE SERVER și întoarce coșul gata formatat. Coșul NU
 * rezervă stoc. Nicio acțiune nu primește id de coș sau de linie: proprietarul vine din sesiune sau din cookie, linia se
 * alege după variantă. Codul de reducere (Faza 17a) vine doar în corpul cererii: nu ajunge în adrese și nu se loghează.
 */

const variantId = z.string().min(1).max(64);
const ticks = z.string().regex(/^[0-9]{1,13}$/);

export type CartActionResult =
  { ok: true; cart: CartDto } | { ok: false; code: string; cart: CartDto | null };

async function dto(view: CartView): Promise<CartDto> {
  const format = await getStorefrontFormat();
  return toCartDto(view, format);
}

function quantityOf(text: string): Quantity | null {
  try {
    return quantityFromTicks(BigInt(text));
  } catch {
    return null;
  }
}

async function failure(code: string, view?: CartView): Promise<CartActionResult> {
  return { ok: false, code, cart: view ? await dto(view) : null };
}

/** Coșul curent (pentru sertar și pagină). Nu scrie nimic și nu atinge cookie-ul. */
export async function getCartAction(): Promise<CartDto> {
  const { owner } = await resolveCartOwner();
  return dto(await getCartService().view(owner));
}

/** Numărul de linii din coș (insigna din header). */
export async function getCartCountAction(): Promise<number> {
  const { owner } = await resolveCartOwner();
  return getCartService().lineCount(owner);
}

async function mutate(
  run: (owner: Awaited<ReturnType<typeof resolveOwnerForWrite>>["owner"]) => Promise<CartMutation>,
): Promise<CartActionResult> {
  if (!(await allowCartMutation())) return failure("rate_limited");
  const { owner } = await resolveOwnerForWrite();
  try {
    const result = await run(owner);
    if (result.newToken) await setCartCookie(result.newToken);
    return { ok: true, cart: await dto(result.view) };
  } catch (error) {
    if (error instanceof CartError) {
      return failure(error.rejection.reason, await getCartService().view(owner));
    }
    // datele destinatarului unui voucher cadou: eroarea are doar codul ei, nu ce a scris clientul
    if (error instanceof VoucherError) {
      return failure(error.code, await getCartService().view(owner));
    }
    getLogger().error({ err: error }, "operația pe coș a eșuat");
    return failure("failed");
  }
}

/** Adaugă o variantă în coș; fără `quantityTicks` se adaugă cantitatea minimă comandabilă (adăugare directă, ex. piese de schimb). */
export async function addToCartAction(input: unknown): Promise<CartActionResult> {
  const parsed = z
    .object({
      variantId,
      quantityTicks: ticks.optional(),
      /** Doar la un voucher cadou; serverul le validează din nou. */
      gift: z
        .object({ recipientEmail: z.string().max(254), message: z.string().max(600) })
        .optional(),
    })
    .safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  const quantity =
    parsed.data.quantityTicks === undefined ? "minimum" : quantityOf(parsed.data.quantityTicks);
  if (!quantity) return failure("invalid_input");
  return mutate((owner) =>
    getCartService().add(owner, {
      variantId: parsed.data.variantId,
      quantity,
      ...(parsed.data.gift ? { gift: parsed.data.gift } : {}),
    }),
  );
}

export async function setCartQuantityAction(input: unknown): Promise<CartActionResult> {
  const parsed = z.object({ variantId, quantityTicks: ticks }).safeParse(input);
  const quantity = parsed.success ? quantityOf(parsed.data.quantityTicks) : null;
  if (!parsed.success || !quantity) return failure("invalid_input");
  return mutate((owner) =>
    getCartService().setQuantity(owner, { variantId: parsed.data.variantId, quantity }),
  );
}

export async function removeCartLineAction(input: unknown): Promise<CartActionResult> {
  const parsed = z.object({ variantId }).safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return mutate((owner) => getCartService().remove(owner, parsed.data.variantId));
}

export async function acknowledgeCartPriceAction(input: unknown): Promise<CartActionResult> {
  const parsed = z.object({ variantId }).safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return mutate((owner) => getCartService().acknowledgePrice(owner, parsed.data.variantId));
}

export interface CouponActionResult {
  ok: boolean;
  /** Ce se anunță clientului. */
  message: string;
  cart: CartDto | null;
}

/** Aplică un cod de reducere pe coș. Codurile greșite sunt numărate pe adresă și pe coș. */
export async function applyCouponAction(input: unknown): Promise<CouponActionResult> {
  const text = getMessages().storefront.coupon;
  const refused = (message: string, cart: CartDto | null = null) => ({
    ok: false,
    message,
    cart,
  });
  const parsed = z.object({ code: z.string().trim().min(1).max(100) }).safeParse(input);
  if (!parsed.success) return refused(text.reasons.unavailable);
  if (!(await allowCartMutation())) return refused(text.rateLimited);
  try {
    const { owner } = await resolveOwnerForWrite();
    const attempts = await discountAttempts(owner);
    if (!(await attempts.allowed())) return refused(text.rateLimited);
    const result = await getCartService().applyDiscount(owner, parsed.data.code);
    const cart = await dto(result.view);
    if (result.refusal) {
      await attempts.recordFailure();
      const format = await getStorefrontFormat();
      const money = (minor: number) => formatMoney(minor, format.currency, format.locale);
      return refused(couponReasonText(result.refusal, result.minSubtotalMinor, money), cart);
    }
    return { ok: true, message: cart.coupon?.statusText ?? "", cart };
  } catch (error) {
    // doar numele erorii: mesajul unei erori de bază de date ar putea conține codul scris
    getLogger().error(
      { err: error instanceof Error ? error.name : "necunoscută" },
      "aplicarea codului de reducere a eșuat",
    );
    return refused(text.failed);
  }
}

export async function removeCouponAction(): Promise<CouponActionResult> {
  const text = getMessages().storefront.coupon;
  if (!(await allowCartMutation())) return { ok: false, message: text.rateLimited, cart: null };
  const { owner } = await resolveOwnerForWrite();
  const view = await getCartService().removeDiscount(owner);
  return { ok: true, message: text.removed, cart: await dto(view) };
}

/**
 * Apelată de formularul de autentificare după un login reușit: îmbină coșul de oaspete (din cookie) în coșul utilizatorului și
 * șterge cookie-ul. Fără sesiune sau fără cookie nu face nimic (idempotentă).
 */
export async function mergeGuestCartAction(): Promise<{ merged: number }> {
  const resolved = await resolveCartOwner();
  if (resolved.owner.kind !== "user" || !resolved.guestToken) return { merged: 0 };
  const result = await getCartService().mergeGuestIntoUser(
    resolved.guestToken,
    resolved.owner.userId,
  );
  await clearCartCookie();
  return { merged: result.merged };
}
