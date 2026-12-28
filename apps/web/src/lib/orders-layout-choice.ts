/**
 * «Tablă» sau «Tabel» la comenzi, pe calculator (mini-faza `admin-panou-comenzi`): alegerea se ține în `localStorage`, ca tema și
 * bara laterală (fără cookie, deci fără schimbare în politica de cookie-uri a magazinului). Stă pe <html> ca atribut, pus de
 * scriptul din <head> înainte de primul paint; CSS-ul din globals.css arată una dintre cele două. Adresa (`afisare=`) câștigă.
 */
export const ORDERS_LAYOUT_STORAGE_KEY = "ecom-admin-orders-layout";
export const ORDERS_LAYOUT_ATTRIBUTE = "data-orders-layout";

export const ORDERS_LAYOUTS = ["tabla", "tabel"] as const;
export type OrdersLayout = (typeof ORDERS_LAYOUTS)[number];

export const parseOrdersLayout = (value: unknown): OrdersLayout | null =>
  value === "tabla" || value === "tabel" ? value : null;

/** Alegerea efectivă pe pagina curentă: atributul de pe <html>, altfel tabla. */
export function currentOrdersLayout(doc: Document = document): OrdersLayout {
  return doc.documentElement.getAttribute(ORDERS_LAYOUT_ATTRIBUTE) === "tabel" ? "tabel" : "tabla";
}

/** Aplică și ține minte alegerea; fără stocare, rămâne valabilă până la următoarea încărcare. */
export function chooseOrdersLayout(layout: OrdersLayout, doc: Document = document): void {
  if (layout === "tabel") doc.documentElement.setAttribute(ORDERS_LAYOUT_ATTRIBUTE, "tabel");
  else doc.documentElement.removeAttribute(ORDERS_LAYOUT_ATTRIBUTE);
  try {
    window.localStorage.setItem(ORDERS_LAYOUT_STORAGE_KEY, layout);
  } catch {
    // mod privat sau stocare blocată
  }
}
