import { QUANTITY_FACTOR, isMultipleOf, quantityFromTicks, stepsIn } from "./quantity";

/** Simbolul unității implicite («buc»); aceeași valoare ca `DEFAULT_MEASURE_UNIT_CODE` din nucleu (un test o verifică). */
export const GA4_PIECE_UNIT = "buc";

/**
 * Evenimentele de comerț GA4 (Faza 17d): structura lor, construită din date DEJA calculate pe server (prețuri publice din
 * funcția paginii, valori din motorul de prețuri sau din comanda confirmată). Funcții pure. ⚠️ Fiecare obiect se construiește
 * câmp cu câmp, dintr-o listă ÎNCHISĂ: un câmp în plus pe intrare (email, telefon, cod de cupon, cost, identificator de client)
 * nu poate ieși. Sumele sunt bani întregi; zecimalele GA4 se formează din întregi, fără aritmetică `float`.
 */

export const GA4_LIST_MAX = 20;

export const GA4_EVENT_NAMES = [
  "view_item",
  "view_item_list",
  "add_to_cart",
  "remove_from_cart",
  "view_cart",
  "begin_checkout",
  "purchase",
] as const;
export type Ga4EventName = (typeof GA4_EVENT_NAMES)[number];

export interface Ga4Item {
  item_id: string;
  item_name: string;
  item_variant?: string;
  item_brand?: string;
  item_category?: string;
  price?: number;
  quantity: number;
}

export type Ga4Params = Record<string, string | number | readonly Ga4Item[]>;
export interface Ga4Event {
  name: Ga4EventName;
  params: Ga4Params;
}

/** Bani întregi → valoare zecimală GA4 («19990» → 199.9). Din șir întreg, nu din împărțire. */
export function minorToDecimal(minor: number): number {
  if (!Number.isSafeInteger(minor) || minor < 0) {
    throw new RangeError("Suma e un număr întreg, nenegativ, de bani");
  }
  const cents = minor % 100;
  return Number(`${(minor - cents) / 100}.${String(cents).padStart(2, "0")}`);
}

export interface LineItemInput {
  sku: string;
  title: string;
  variantLabel: string | null;
  brand: string | null;
  category: string | null;
  basis: "unit" | "step";
  unitSymbol: string;
  unitDecimals: number;
  /** Cantitatea în zecimi de miime, ca șir. */
  quantityTicks: string;
  /** Prețul pe bază (unitate sau pas); `null` = necunoscut (articolul iese fără preț). */
  unitPriceMinor: number | null;
  /** Valoarea liniei; `null` = necunoscută. */
  lineTotalMinor: number | null;
}

/** O unitate întreagă, prin modulul `Quantity` (singurul loc cu aritmetică de cantități). */
const ONE_UNIT = quantityFromTicks(QUANTITY_FACTOR);

/**
 * Un articol GA4. Bucăți întregi cu preț pe bucată: prețul pe bucată și numărul de bucăți. Orice altceva (ml, mp, kg, preț pe
 * pas): valoarea liniei și cantitatea 1, ca prețul × cantitatea să rămână valoarea reală a liniei.
 */
export function ga4LineItem(input: LineItemInput): Ga4Item {
  const amount = quantityFromTicks(BigInt(input.quantityTicks));
  const wholePieces =
    input.basis === "unit" &&
    input.unitSymbol === GA4_PIECE_UNIT &&
    input.unitDecimals === 0 &&
    isMultipleOf(amount, ONE_UNIT);
  const pieces = wholePieces ? Number.parseInt(stepsIn(amount, ONE_UNIT).toString(), 10) : 1;
  const priceMinor = wholePieces ? input.unitPriceMinor : input.lineTotalMinor;
  return {
    item_id: input.sku,
    item_name: input.title,
    ...(input.variantLabel ? { item_variant: input.variantLabel } : {}),
    ...(input.brand ? { item_brand: input.brand } : {}),
    ...(input.category ? { item_category: input.category } : {}),
    ...(priceMinor === null ? {} : { price: minorToDecimal(priceMinor) }),
    quantity: pieces,
  };
}

export interface Ga4EventInput {
  /** Moneda din setări, trei litere mari. */
  currency: string;
  valueMinor?: number | null;
  items: readonly Ga4Item[];
  /** Numele listei, doar la `view_item_list`. */
  listName?: string;
  /** Doar la `purchase`. */
  purchase?: { transactionId: string; taxMinor: number; shippingMinor: number };
}

function ga4Items(items: readonly Ga4Item[]): Ga4Item[] {
  // fiecare articol e reconstruit din câmpurile permise
  return items.map((item) => ({
    item_id: item.item_id,
    item_name: item.item_name,
    ...(item.item_variant ? { item_variant: item.item_variant } : {}),
    ...(item.item_brand ? { item_brand: item.item_brand } : {}),
    ...(item.item_category ? { item_category: item.item_category } : {}),
    ...(item.price === undefined ? {} : { price: item.price }),
    quantity: item.quantity,
  }));
}

export function ga4Event(name: Ga4EventName, input: Ga4EventInput): Ga4Event {
  if (!/^[A-Z]{3}$/.test(input.currency)) {
    throw new RangeError("Moneda GA4 are trei litere mari");
  }
  const items = ga4Items(
    name === "view_item_list" ? input.items.slice(0, GA4_LIST_MAX) : input.items,
  );
  const params: Ga4Params = {
    currency: input.currency,
    ...(input.valueMinor === undefined || input.valueMinor === null
      ? {}
      : { value: minorToDecimal(input.valueMinor) }),
    items,
  };
  if (name === "view_item_list" && input.listName) params["item_list_name"] = input.listName;
  if (name === "purchase") {
    if (!input.purchase || input.purchase.transactionId === "") {
      throw new RangeError("Un purchase cere transaction_id");
    }
    params["transaction_id"] = input.purchase.transactionId;
    params["tax"] = minorToDecimal(input.purchase.taxMinor);
    params["shipping"] = minorToDecimal(input.purchase.shippingMinor);
  }
  return { name, params };
}
