/**
 * Registrul cookie-urilor pe care le scrie aplicația (Faza 16d): UN SINGUR loc. Din el se citesc numele în cod, lista din
 * ciorna politicii de cookie-uri și testul de arhitectură care refuză un cookie nou fără intrare aici. Fără dependențe.
 */
export type CookieCategory = "necessary" | "analytics" | "marketing";

export type CookiePurpose =
  "cart" | "orderAccess" | "consent" | "session" | "analytics" | "installer" | "editing";

/** Cât trăiește: fix (în secunde), după o setare a magazinului (în zile) sau până la închiderea browserului. */
export type CookieDuration =
  | { seconds: number }
  | { daysFromSetting: "cart.guestCartDays" | "auth.customerSessionDays" }
  | { session: true };

export interface CookieEntry {
  name: string;
  /** Numele sub care apare pe HTTPS în producție, când diferă (prefixul `__Secure-` al sesiunii). */
  secureName?: string;
  category: CookieCategory;
  purpose: CookiePurpose;
  duration: CookieDuration;
  httpOnly: boolean;
  /** Cele strict necesare sunt ale magazinului; un cookie al altei firme vine doar cu un script terț, după consimțământ. */
  provider: "own" | "google";
}

export const CART_COOKIE_NAME = "ecom_cart";
export const ORDER_ACCESS_COOKIE_NAME = "ecom_order";
/** Modul de editare din magazin: cookie-ul pus de `draftMode()` din Next, doar pentru personalul cu drept de conținut. */
export const EDITING_COOKIE_NAME = "__prerender_bypass";
export const CONSENT_COOKIE_NAME = "ecom_consent";
export const SESSION_COOKIE_NAME = "better-auth.session_token";

/** Sesiunea asistentului `/install`, după codul de instalare. */
export const INSTALL_COOKIE_NAME = "ecom_install";
export const INSTALL_COOKIE_SECONDS = 30 * 60;

export const ORDER_ACCESS_COOKIE_SECONDS = 2 * 60 * 60;
export const CONSENT_COOKIE_SECONDS = 60 * 60 * 24 * 365;

/** Cât trăiesc cookie-urile Google Analytics: 2 ani (valoarea implicită a Google). */
export const GA_COOKIE_SECONDS = 2 * 365 * 24 * 60 * 60;

export const COOKIE_REGISTRY: readonly CookieEntry[] = [
  {
    name: INSTALL_COOKIE_NAME,
    category: "necessary",
    purpose: "installer",
    duration: { seconds: INSTALL_COOKIE_SECONDS },
    httpOnly: true,
    provider: "own",
  },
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
  {
    name: EDITING_COOKIE_NAME,
    category: "necessary",
    purpose: "editing",
    duration: { session: true },
    httpOnly: true,
    provider: "own",
  },
  // Google Analytics 4 (Faza 17d): le pune scriptul Google, DOAR după acordul pentru «analitice»; numele din registru e cel din
  // lista afișată vizitatorilor (`_ga_*` = unul pe proprietatea de măsurare). Aplicația nu le scrie.
  {
    name: "_ga",
    category: "analytics",
    purpose: "analytics",
    duration: { seconds: GA_COOKIE_SECONDS },
    httpOnly: false,
    provider: "google",
  },
  {
    name: "_ga_*",
    category: "analytics",
    purpose: "analytics",
    duration: { seconds: GA_COOKIE_SECONDS },
    httpOnly: false,
    provider: "google",
  },
];
