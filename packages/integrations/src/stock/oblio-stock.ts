import { IntegrationError } from "@ecom/shared";
import type { OblioClient } from "../invoicing/oblio-client";
import { isRecord } from "../invoicing/http";

/**
 * Citirea stocului din Oblio: tot nomenclatorul de produse, paginat, DOAR cu GET. Totul sau nimic: orice pagină eșuată, răspuns
 * neînțeles sau listă care nu se termină aruncă, ca să nu se aplice niciodată o citire incompletă. Parametrul `management` NU se
 * folosește (după documentație, cu el produsele vin fără `stock`): gestiunile se filtrează de apelant.
 */
export interface OblioStockEntry {
  workStation: string;
  management: string;
  /** Cum vine de la Oblio, ca text: conversia o face planificatorul, fără `float`. */
  quantity: string;
}

export interface OblioProduct {
  /** Codul produsului (se potrivește cu SKU-ul); gol dacă nu are. */
  code: string;
  unit: string;
  /** `null` = produsul nu are informații de stoc (serviciu sau neținut în gestiune). NU înseamnă zero. */
  stock: OblioStockEntry[] | null;
}

export const OBLIO_PAGE_SIZE = 250;
/** 50.000 de produse: mai mult înseamnă că ceva nu e în regulă cu paginarea. */
const MAX_PAGES = 200;

const bad = (message: string): never => {
  throw new IntegrationError("INVOICE_BAD_RESPONSE", message);
};

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

function entryOf(raw: unknown): OblioStockEntry {
  if (!isRecord(raw)) return bad("Oblio a întors un stoc neînțeles");
  const quantity = raw["quantity"];
  const asText =
    typeof quantity === "string"
      ? quantity.trim()
      : typeof quantity === "number" && Number.isFinite(quantity)
        ? String(quantity)
        : "";
  if (asText === "") return bad("Oblio a întors un stoc fără cantitate");
  return {
    workStation: text(raw["workStation"]),
    management: text(raw["management"]),
    quantity: asText,
  };
}

function productOf(raw: unknown): OblioProduct {
  if (!isRecord(raw)) return bad("Oblio a întors un produs neînțeles");
  const stock = raw["stock"];
  if (stock !== undefined && stock !== null && !Array.isArray(stock)) {
    return bad("Oblio a întors un stoc neînțeles");
  }
  return {
    code: text(raw["code"]),
    unit: text(raw["measuringUnit"]),
    stock: Array.isArray(stock) ? stock.map(entryOf) : null,
  };
}

export async function readOblioProducts(
  client: OblioClient,
  cif: string,
  options: { maxPages?: number } = {},
): Promise<OblioProduct[]> {
  const out: OblioProduct[] = [];
  const maxPages = options.maxPages ?? MAX_PAGES;
  let previous = "";
  for (let page = 0; ; page += 1) {
    if (page >= maxPages) return bad("Lista de produse din Oblio nu se termină: citire oprită");
    const data = await client.request({
      method: "GET",
      path: "/nomenclature/products",
      bucket: "other",
      query: { cif, includeUnsalable: "1", offset: String(page * OBLIO_PAGE_SIZE) },
    });
    if (!Array.isArray(data)) return bad("Oblio nu a întors lista de produse");
    const products = data.map(productOf);
    const signature = JSON.stringify(products);
    if (products.length > 0 && signature === previous) {
      return bad("Oblio a repetat aceeași pagină de produse: citire oprită");
    }
    previous = signature;
    out.push(...products);
    if (products.length < OBLIO_PAGE_SIZE) break;
  }
  if (out.length === 0) return bad("Oblio nu a întors niciun produs");
  return out;
}
