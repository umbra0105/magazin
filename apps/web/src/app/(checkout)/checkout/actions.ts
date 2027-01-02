"use server";

import { z } from "zod";
import {
  PAYMENT_METHODS,
  readPickupHours,
  validateCui,
  verifyCuiForCheckout,
  type LocalityOption,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger, localDateTime } from "@ecom/shared";
import { getCartService, resolveCartOwner, resolveOwnerForWrite } from "@/lib/cart";
import {
  allowCheckoutRequest,
  anafPort,
  getCheckoutService,
  getGeoService,
  readCheckoutSettings,
  setOrderAccessCookie,
} from "@/lib/checkout";
import { toCheckoutPreviewDto, type CheckoutPreviewDto } from "@/lib/checkout-dto";
import { discountAttempts } from "@/lib/discount-attempts";
import { isDomainError } from "@/lib/domain-error";
import { subscribeFromPlacedOrder } from "@/lib/newsletter";
import { getCardPayments } from "@/lib/payments";
import { getStorefrontFormat } from "@/lib/storefront-catalog";
import { voucherAttempts } from "@/lib/voucher-attempts";
import { loggableCheckoutError } from "@/lib/voucher-loggable";
import { getMessages } from "@/messages";

/**
 * Acțiunile checkout-ului (Faza 9), apelate din interfață. Fiecare validează intrarea cu Zod, aplică limita de cereri pe IP și
 * lasă serviciile din `@ecom/core` să decidă PE SERVER (livrare, metode de plată, totaluri, plasare). Proprietarul coșului vine
 * din sesiune sau din cookie; clientul nu trimite niciodată id de coș, prețuri sau text juridic. Cardul (Faza 10) se oferă doar cu un furnizor activ.
 */

const m = () => getMessages().storefront.checkout;

const destination = z.object({
  countyCode: z.number().int().positive(),
  localityCode: z.number().int().positive(),
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/),
});

export async function getLocalitiesAction(input: unknown): Promise<LocalityOption[] | null> {
  const parsed = z.number().int().positive().safeParse(input);
  if (!parsed.success) return null;
  if (!(await allowCheckoutRequest("geo"))) return null;
  return getGeoService().localities(parsed.data);
}

export type PreviewActionResult =
  | { ok: true; preview: CheckoutPreviewDto }
  | { ok: false; code: "invalid_input" | "rate_limited" | "failed" };

const previewInput = z.object({
  destination: destination.nullable(),
  offerCode: z.string().min(1).max(100).nullable().optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).nullable().optional(),
  vatId: z.string().trim().max(20).nullable().optional(),
  loyaltyPoints: z.number().int().min(0).max(1_000_000_000).optional(),
  /** Codul de voucher (Faza 15c): vine doar în corpul cererii și nu se loghează. */
  voucherCode: z.string().trim().min(1).max(100).optional(),
});

export async function previewCheckoutAction(input: unknown): Promise<PreviewActionResult> {
  const parsed = previewInput.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid_input" };
  if (!(await allowCheckoutRequest("geo"))) return { ok: false, code: "rate_limited" };
  try {
    const { owner } = await resolveCartOwner();
    const vatId = parsed.data.vatId && validateCui(parsed.data.vatId).ok ? parsed.data.vatId : null;
    // limita de încercări: peste ea codul nu se mai verifică deloc; se numără doar codurile greșite
    let voucherCode = parsed.data.voucherCode ?? null;
    const attempts = voucherCode ? await voucherAttempts(owner) : null;
    const limited = attempts !== null && !(await attempts.allowed());
    if (limited) voucherCode = null;
    const preview = await getCheckoutService().preview({
      owner,
      destination: parsed.data.destination,
      offerCode: parsed.data.offerCode ?? null,
      paymentMethod: parsed.data.paymentMethod ?? null,
      vatId,
      ...(parsed.data.loyaltyPoints ? { loyaltyPoints: parsed.data.loyaltyPoints } : {}),
      ...(voucherCode ? { voucherCode } : {}),
    });
    if (attempts && preview.voucher?.error?.code === "VOUCHER_INVALID") {
      await attempts.recordFailure();
    }
    const [format, settings, pickupHours] = await Promise.all([
      getStorefrontFormat(),
      readCheckoutSettings(),
      readPickupHours(getDb()),
    ]);
    const dto = toCheckoutPreviewDto(preview, { ...format, pickupHours }, settings, {
      isCompany: vatId !== null,
    });
    return {
      ok: true,
      preview:
        limited && dto.voucher
          ? { ...dto, voucher: { ...dto.voucher, errorText: m().errors.VOUCHER_RATE_LIMITED } }
          : dto,
    };
  } catch (error) {
    if (isDomainError(error)) return { ok: false, code: "invalid_input" };
    getLogger().error(
      { err: loggableCheckoutError(error, parsed.data.voucherCode !== undefined) },
      "previzualizarea checkout-ului a eșuat",
    );
    return { ok: false, code: "failed" };
  }
}

export type CuiActionResult =
  | { ok: false; reason: "format" | "check_digit" | "rate_limited" }
  | {
      ok: true;
      verification: "verified" | "unverified";
      digits: string;
      company: { name: string; address: string; tradeRegisterNo: string | null } | null;
    };

/** Verifică CUI-ul: local mereu, apoi ANAF (cu timp limită). Un ANAF picat NU blochează: rezultatul e «neverificat». */
export async function lookupCuiAction(input: unknown): Promise<CuiActionResult> {
  const parsed = z.object({ vatId: z.string().trim().min(1).max(20) }).safeParse(input);
  if (!parsed.success) return { ok: false, reason: "format" };
  if (!(await allowCheckoutRequest("cui"))) return { ok: false, reason: "rate_limited" };
  const settings = await readCheckoutSettings();
  const l = localDateTime(new Date(), settings.timeZone);
  const today = `${l.year}-${String(l.month).padStart(2, "0")}-${String(l.day).padStart(2, "0")}`;
  const result = await verifyCuiForCheckout(parsed.data.vatId, anafPort, today);
  if (!result.ok) return { ok: false, reason: result.reason };
  return {
    ok: true,
    verification: result.verification,
    digits: result.digits,
    company: result.company,
  };
}

export type PlaceActionResult =
  | {
      ok: true;
      number: string;
      /** Card: unde merge clientul (pagina procesatorului, sau pagina de plată dacă pornirea a eșuat); altfel lipsește. */
      redirect?: string;
    }
  | {
      ok: false;
      code: string;
      message: string;
      /** Câmpuri cu probleme (căi din formular), ca interfața să pună focusul pe primul. */
      fields: string[];
      /** Totalul s-a schimbat: interfața reîncarcă previzualizarea. */
      refresh: boolean;
    };

function fail(
  code: string,
  extra: Partial<Extract<PlaceActionResult, { ok: false }>> = {},
): PlaceActionResult {
  const messages: Record<string, string> = m().errors;
  return {
    ok: false,
    code,
    message: messages[code] ?? messages["failed"] ?? "",
    fields: [],
    refresh: false,
    ...extra,
  };
}

/** Plasează comanda. Totalul, livrarea, metoda de plată și textul acordului se verifică din nou pe server. */
export async function placeOrderAction(
  input: unknown,
  extras?: unknown,
): Promise<PlaceActionResult> {
  const wantsNewsletter = z.object({ newsletter: z.literal(true) }).safeParse(extras).success;
  if (!(await allowCheckoutRequest("place"))) return fail("rateLimited");
  const hasVoucher =
    typeof input === "object" &&
    input !== null &&
    "voucher" in input &&
    input.voucher !== undefined;
  let attempts: Awaited<ReturnType<typeof voucherAttempts>> | null = null;
  // un coș cu cupon: respingerile se numără în limita de coduri greșite, altfel răspunsurile s-ar putea încerca la nesfârșit
  let couponAttempts: Awaited<ReturnType<typeof discountAttempts>> | null = null;
  try {
    const { owner } = await resolveOwnerForWrite();
    if (hasVoucher) {
      attempts = await voucherAttempts(owner);
      if (!(await attempts.allowed())) return fail("VOUCHER_RATE_LIMITED", { refresh: true });
    }
    if (await getCartService().appliedDiscount(owner)) {
      couponAttempts = await discountAttempts(owner);
      if (!(await couponAttempts.allowed())) return fail("COUPON_RATE_LIMITED", { refresh: true });
    }
    const result = await getCheckoutService().place(owner, input);
    await setOrderAccessCookie(result.orderId);
    // bifa de newsletter (opțională, nepre-bifată): după plasare, în afara comenzii; nu poate strica comanda
    if (wantsNewsletter) await subscribeFromPlacedOrder(result.orderId);
    if (result.paymentId) {
      // card: pornirea plăților se face în afara tranzacției de plasare, cu timp limită; la eșec comanda rămâne în așteptare
      const started = await getCardPayments().initiate(result.paymentId);
      return {
        ok: true,
        number: result.number,
        redirect:
          started.kind === "redirect"
            ? started.redirect.url
            : `/comanda/plata/${encodeURIComponent(result.paymentId)}`,
      };
    }
    return { ok: true, number: result.number };
  } catch (error) {
    if (isDomainError(error)) {
      if (error.code === "VOUCHER_INVALID") await attempts?.recordFailure();
      const issues = (error.details as { issues?: Array<{ path: string }> } | undefined)?.issues;
      // un formular incomplet (`issues`) nu încearcă nimic; orice altă respingere, da
      if (!issues) await couponAttempts?.recordFailure();
      const refresh =
        error.code.startsWith("VOUCHER_") ||
        [
          "ORDER_TOTAL_CHANGED",
          "ORDER_CART_CHANGED",
          "ORDER_OFFER_UNAVAILABLE",
          "ORDER_SHIPPING_UNAVAILABLE",
          "ORDER_PAYMENT_METHOD_UNAVAILABLE",
          "ORDER_POINTS_UNAVAILABLE",
          "ORDER_POINTS_INVALID",
          "LOYALTY_INSUFFICIENT_POINTS",
        ].includes(error.code);
      return fail(error.code, { fields: issues?.map((issue) => issue.path) ?? [], refresh });
    }
    getLogger().error(
      { err: loggableCheckoutError(error, hasVoucher || couponAttempts !== null) },
      "plasarea comenzii a eșuat",
    );
    return fail("failed");
  }
}
