"use server";

import { z } from "zod";
import { getLogger } from "@ecom/shared";
import { allowCheckoutRequest, setOrderAccessCookie } from "@/lib/checkout";
import { isDomainError, isValidationError } from "@/lib/domain-error";
import { getOfferService } from "@/lib/offers";
import { getCardPayments } from "@/lib/payments";

/**
 * «Plătește» din pagina unei oferte (Faza 11). Clientul trimite DOAR jetonul din adresă și bifa Termenilor; adresa, produsele,
 * prețurile, transportul și metoda de plată (cardul) vin din oferta înghețată, pe server. Limita de cereri pe IP e verificată
 * întâi; un jeton necunoscut, expirat, anulat sau «stale» dă același cod («unavailable»).
 */
export type PayOfferResult =
  | { ok: true; redirect: string }
  | {
      ok: false;
      code:
        "consent" | "consentChanged" | "unavailable" | "cardUnavailable" | "rateLimited" | "failed";
    };

const input = z.object({
  token: z.string().min(1).max(100),
  consent: z.object({ accepted: z.boolean(), version: z.string().max(50) }),
});

export async function payOfferAction(raw: unknown): Promise<PayOfferResult> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "unavailable" };
  if (!(await allowCheckoutRequest("offerPay"))) return { ok: false, code: "rateLimited" };
  try {
    const result = await getOfferService().convert(parsed.data.token, parsed.data.consent);
    await setOrderAccessCookie(result.orderId);
    if (!result.paymentId) return { ok: true, redirect: "/comanda/urmarire" };
    const page = `/comanda/plata/${encodeURIComponent(result.paymentId)}`;
    // a doua plată pe același link: comanda există deja, clientul continuă de pe pagina ei de plată (cu «Reîncearcă plata»)
    if (result.replayed) return { ok: true, redirect: page };
    const started = await getCardPayments().initiate(result.paymentId);
    return { ok: true, redirect: started.kind === "redirect" ? started.redirect.url : page };
  } catch (error) {
    if (isValidationError(error)) return { ok: false, code: "consent" };
    if (isDomainError(error) && error.code === "CHECKOUT_CONSENT_CHANGED") {
      return { ok: false, code: "consentChanged" };
    }
    if (isDomainError(error)) {
      if (error.code === "OFFER_CARD_UNAVAILABLE") return { ok: false, code: "cardUnavailable" };
      return { ok: false, code: "unavailable" };
    }
    getLogger().error({ err: error }, "plata ofertei a eșuat");
    return { ok: false, code: "failed" };
  }
}

/**
 * «Continuă plata» pe linkul unei oferte DEJA transformate în comandă, cu plata cu cardul în așteptare (Faza 11, C8). Nu există logică
 * de bani aici și nu se creează nicio comandă: serverul verifică (după jeton) că plata mai poate fi continuată, emite jetonul
 * «reîncearcă plata» din Faza 10 (`CardPaymentService.issueRetryToken`) și trimite clientul pe pagina de reîncercare existentă, care
 * re-validează stocul și pornește o tentativă nouă. Orice altceva (jeton necunoscut, ofertă neplătibilă, comandă plătită sau anulată,
 * fereastră trecută) dă același cod «unavailable».
 */
export type ContinueOfferResult =
  { ok: true; redirect: string } | { ok: false; code: "unavailable" | "rateLimited" | "failed" };

const continueInput = z.object({ token: z.string().min(1).max(100) });

export async function continueOfferPaymentAction(raw: unknown): Promise<ContinueOfferResult> {
  const parsed = continueInput.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "unavailable" };
  if (!(await allowCheckoutRequest("offerPay"))) return { ok: false, code: "rateLimited" };
  try {
    const continuation = await getOfferService().paymentContinuation(parsed.data.token);
    if (!continuation) return { ok: false, code: "unavailable" };
    const retry = await getCardPayments().issueRetryToken(continuation.orderId);
    return { ok: true, redirect: `/comanda/plateste/${encodeURIComponent(retry.token)}` };
  } catch (error) {
    if (isDomainError(error)) return { ok: false, code: "unavailable" };
    getLogger().error({ err: error }, "continuarea plății ofertei a eșuat");
    return { ok: false, code: "failed" };
  }
}
