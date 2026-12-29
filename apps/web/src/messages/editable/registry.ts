/**
 * Catalogul textelor din magazin, pentru editor și pentru verificarea la salvare: cheia, zona, textul din cod, variabilele și,
 * unde e cazul, motivul pentru care nu se poate schimba. Se citește din obiectul brut, deci nu vede schimbările publicate.
 */
import { emailTextEntries } from "@ecom/jobs/email-texts";
import { storeTexts } from "../store-ro";
import { isEditableTextPath, variantKey } from "./live";
import { TEXT_SPECS } from "./specs";
import { defaultTemplate } from "./templates";

export type TextArea =
  | "header"
  | "footer"
  | "catalog"
  | "product"
  | "cart"
  | "checkout"
  | "payment"
  | "order"
  | "account"
  | "auth"
  | "digital"
  | "reviews"
  | "newsletter"
  | "content"
  | "legal"
  | "system"
  | "emailOrder"
  | "emailAfterSale"
  | "emailAccount";

/** De ce nu se poate schimba un text (explicația se vede în editor). */
export type LockReason = "withdrawal" | "guarantee" | "anpc" | "consent" | "price" | "legal";

export interface TextEntry {
  /** Cheia sub care se salvează schimbarea (cu `#variantă` la textele cu mai multe forme). */
  key: string;
  /** Calea din mesaje. */
  path: string;
  area: TextArea;
  original: string;
  vars: readonly string[];
  /** Când se folosește forma aceasta; `""` la textele cu o singură formă. */
  variant: string;
  locked: LockReason | null;
}

interface LockRule {
  paths: string;
  reason: LockReason;
  matches: (path: string) => boolean;
}

/** O cale exactă sau, cu `.*` la coadă, tot ce e sub ea. */
const rule = (reason: LockReason, paths: string): LockRule => ({
  paths,
  reason,
  matches: paths.endsWith(".*")
    ? (path) => path.startsWith(paths.slice(0, -1))
    : (path) => path === paths,
});

/**
 * Textele cerute de lege (sau păstrate ca dovadă a acordului): se văd în listă, dar nu se editează. Nimic nu se poate goli
 * sau ascunde prin editarea textelor, deci restul mențiunilor rămân mereu pe pagină.
 */
export const LOCKED_TEXTS: readonly LockRule[] = [
  rule("withdrawal", "storefront.withdrawal.link"),
  rule("withdrawal", "storefront.withdrawal.statement"),
  rule("withdrawal", "storefront.withdrawal.confirm"),
  rule("withdrawal", "storefront.withdrawal.window"),
  rule("withdrawal", "storefront.withdrawal.daysCount"),
  rule("guarantee", "storefront.guarantee.*"),
  rule("guarantee", "digital.product.legalGuarantee"),
  rule("anpc", "storefront.footer.anpc"),
  rule("anpc", "storefront.footer.sal"),
  rule("consent", "storefront.consent.*"),
  rule("consent", "newsletter.consentText"),
  rule("consent", "newsletter.checkout.label"),
  rule("consent", "account.profile.marketing"),
  rule("consent", "storefront.contact.consent"),
  rule("consent", "storefront.catalog.product.notifyConsent"),
  rule("consent", "storefront.catalog.product.notifyPrivacy"),
  rule("consent", "storefront.checkout.voucher.consentTitle"),
  rule("consent", "digital.checkout.consentTitle"),
  rule("consent", "storefront.order.digitalAccess.consentHeading"),
  rule("price", "storefront.catalog.product.priceVat"),
  rule("price", "storefront.catalog.product.lowestPrice"),
  rule("price", "storefront.catalog.product.energy.label"),
  rule("price", "storefront.cart.total"),
  rule("price", "storefront.cart.vatIncluded"),
  rule("price", "storefront.checkout.total"),
  rule("price", "storefront.checkout.vatIncluded"),
  rule("price", "storefront.checkout.placeOrder"),
  rule("price", "storefront.offer.vat"),
  rule("price", "storefront.offer.total"),
  rule("price", "storefront.offer.pay"),
  rule("legal", "storefront.legalPage.version"),
];

/** Zona din listă, după începutul căii; prima potrivire câștigă. */
const AREAS: readonly (readonly [prefix: string, area: TextArea])[] = [
  ["storefront.header.", "header"],
  ["storefront.announcementLabel", "header"],
  ["storefront.skipToContent", "header"],
  ["storefront.footer.", "footer"],
  ["storefront.catalog.product.", "product"],
  ["storefront.catalog.", "catalog"],
  ["storefront.searchSelect.", "catalog"],
  ["storefront.cart.", "cart"],
  ["storefront.coupon.", "cart"],
  ["storefront.checkout.", "checkout"],
  ["storefront.cardPayment.", "payment"],
  ["storefront.order.", "order"],
  ["storefront.offer.", "order"],
  ["storefront.withdrawal.", "legal"],
  ["storefront.guarantee.", "legal"],
  ["storefront.consent.", "legal"],
  ["storefront.legalPage.", "legal"],
  ["storefront.legalDraft.", "legal"],
  ["storefront.states.", "system"],
  ["storefront.", "content"],
  ["account.", "account"],
  ["auth.", "auth"],
  ["digital.", "digital"],
  ["reviews.", "reviews"],
  ["newsletter.", "newsletter"],
  ["states.", "system"],
  ["richText.", "content"],
  ["downloads.", "system"],
];

const areaOf = (path: string): TextArea =>
  AREAS.find(([prefix]) => path === prefix || path.startsWith(prefix))?.[1] ?? "content";

const lockOf = (path: string): LockReason | null =>
  LOCKED_TEXTS.find((lock) => lock.matches(path))?.reason ?? null;

function entriesOf(value: object, prefix: string): TextEntry[] {
  return Object.entries(value).flatMap(([name, child]): TextEntry[] => {
    const path = prefix === "" ? name : `${prefix}.${name}`;
    if (!isEditableTextPath(path)) return [];
    const base = { path, area: areaOf(path), locked: lockOf(path) };
    if (typeof child === "string") {
      return [{ ...base, key: path, original: child, vars: [], variant: "" }];
    }
    if (typeof child === "function") {
      const spec = TEXT_SPECS[path];
      if (!spec) return [];
      return spec.variants.map((variant) => ({
        ...base,
        key: variantKey(path, variant.id),
        original: defaultTemplate(spec, variant, child as (...args: never[]) => string),
        vars: spec.vars,
        variant: variant.label,
      }));
    }
    return child !== null && typeof child === "object" ? entriesOf(child, path) : [];
  });
}

/** Textele emailurilor către client: se schimbă din același loc; cele cerute de lege nu sunt în listă (rămân în cod). */
const emailEntries = (): TextEntry[] =>
  emailTextEntries().map((entry) => ({
    key: entry.key,
    path: entry.key.split("#")[0] as string,
    area: entry.group,
    original: entry.original,
    vars: entry.vars,
    variant: entry.variant,
    locked: null,
  }));

let cache: {
  store: readonly TextEntry[];
  editor: readonly TextEntry[];
  byKey: ReadonlyMap<string, TextEntry>;
} | null = null;

function catalog() {
  if (!cache) {
    const store = entriesOf(storeTexts, "");
    const editor = [...store, ...emailEntries()];
    cache = { store, editor, byKey: new Map(editor.map((entry) => [entry.key, entry])) };
  }
  return cache;
}

/** Textele vitrinei. */
export const textCatalog = (): readonly TextEntry[] => catalog().store;

/** Tot ce se poate schimba din editor: vitrina și emailurile. */
export const editorCatalog = (): readonly TextEntry[] => catalog().editor;

export const textEntry = (key: string): TextEntry | undefined => catalog().byKey.get(key);
