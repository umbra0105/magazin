/**
 * Registrul cookie-urilor pe care le scrie aplicația (Faza 16d): UN SINGUR loc. Din el se citesc numele în cod, lista din
 * ciorna politicii de cookie-uri și testul de arhitectură care refuză un cookie nou fără intrare aici. Fără dependențe.
 */
export type CookieCategory = "necessary" | "analytics" | "marketing";

export type CookiePurpose = "cart" | "orderAccess" | "consent" | "session";

/** Cât trăiește: fix (în secunde) sau după o setare a magazinului (în zile). */
export type CookieDuration =
  { seconds: number } | { daysFromSetting: "cart.guestCartDays" | "auth.customerSessionDays" };

export interface CookieEntry {
  name: string;
  /** Numele sub care apare pe HTTPS în producție, când diferă (prefixul `__Secure-` al sesiunii). */
  secureName?: string;
  category: CookieCategory;
  purpose: CookiePurpose;
  duration: CookieDuration;
  httpOnly: boolean;
  /** Toate sunt proprii; un cookie al altei firme ar veni doar cu un script terț (Faza 17), cu consimțământ. */
  provider: "own";
}

export const CART_COOKIE_NAME = "ecom_cart";
export const ORDER_ACCESS_COOKIE_NAME = "ecom_order";
export const CONSENT_COOKIE_NAME = "ecom_consent";
export const SESSION_COOKIE_NAME = "better-auth.session_token";

export const ORDER_ACCESS_COOKIE_SECONDS = 2 * 60 * 60;
export const CONSENT_COOKIE_SECONDS = 60 * 60 * 24 * 365;

export const COOKIE_REGISTRY: readonly CookieEntry[] = [
  {
    name: CART_COOKIE_NAME,
    category: "necessary",
    purpose: "cart",
    duration: { daysFromSetting: "cart.guestCartDays" },
    httpOnly: true,
    provider: "own",
  },
  {
    name: ORDER_ACCESS_COOKIE_NAME,
    category: "necessary",
    purpose: "orderAccess",
    duration: { seconds: ORDER_ACCESS_COOKIE_SECONDS },
    httpOnly: true,
    provider: "own",
  },
  {
    name: CONSENT_COOKIE_NAME,
    category: "necessary",
    purpose: "consent",
    duration: { seconds: CONSENT_COOKIE_SECONDS },
    httpOnly: false,
    provider: "own",
  },
  {
    name: SESSION_COOKIE_NAME,
    secureName: `__Secure-${SESSION_COOKIE_NAME}`,
    category: "necessary",
    purpose: "session",
    duration: { daysFromSetting: "auth.customerSessionDays" },
    httpOnly: true,
    provider: "own",
  },
];
