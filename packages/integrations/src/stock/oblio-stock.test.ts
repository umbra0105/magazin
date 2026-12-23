import { beforeEach, describe, expect, it } from "vitest";
import { IntegrationError } from "@ecom/shared";
import { clearOblioTokens, OblioClient } from "../invoicing/oblio-client";
import { createMemoryOblioLimiter } from "../invoicing/oblio-limiter";
import { readOblioProducts } from "./oblio-stock";

/** Citirea nomenclatorului Oblio, pe răspunsuri INVENTATE după documentația publică. Niciun cont real. */
type Page = unknown[] | { status: number; body: unknown };

function client(pages: Page[]) {
  const urls: string[] = [];
  const methods: string[] = [];
  const fetch = async (url: string, init: RequestInit): Promise<Response> => {
    if (url.endsWith("/authorize/token")) {
      return new Response(JSON.stringify({ access_token: "jeton", expires_in: "3600" }));
    }
    urls.push(url);
    methods.push(init.method ?? "GET");
    const page = pages[urls.length - 1] ?? [];
    if (Array.isArray(page)) {
      return new Response(JSON.stringify({ status: 200, statusMessage: "Success", data: page }));
    }
    return new Response(JSON.stringify(page.body), { status: page.status });
  };
  return {
    urls,
    methods,
    client: new OblioClient({
      account: { email: "cont@exemplu.invalid", apiKey: "cheie-falsa" },
      limiter: createMemoryOblioLimiter(),
      fetch,
    }),
  };
}

const item = (i: number) => ({
  code: `SKU-${i}`,
  name: `Produs ${i}`,
  measuringUnit: "buc",
  productType: "Marfa",
  stock: [{ workStation: "Sediu", management: "Magazin", quantity: i }],
});
const full = Array.from({ length: 250 }, (_, i) => item(i));

const failure = async (run: Promise<unknown>): Promise<IntegrationError> => {
  try {
    await run;
  } catch (error) {
    if (error instanceof IntegrationError) return error;
    throw error;
  }
  throw new Error("trebuia să eșueze");
};

beforeEach(() => clearOblioTokens());

describe("citirea produselor din Oblio", () => {
  it("parcurge paginile de 250 până la una incompletă, cu produsele nevandabile și FĂRĂ filtru de gestiune", async () => {
    const f = client([full, [item(250), item(251)]]);
    const products = await readOblioProducts(f.client, "RO1");
    expect(products).toHaveLength(252);
    const params = f.urls.map((url) => new URL(url).searchParams);
    expect(params.map((p) => p.get("offset"))).toEqual(["0", "250"]);
    for (const p of params) {
      expect(p.get("includeUnsalable")).toBe("1");
      expect(p.has("management")).toBe(false);
    }
    expect(f.methods.every((m) => m === "GET")).toBe(true);
  });

  it("păstrează codul, unitatea și stocurile ca text; un serviciu fără «stock» rămâne fără", async () => {
    const f = client([
      [
        { code: " A ", measuringUnit: "mp", stock: [{ management: "M", quantity: "6.0900" }] },
        { code: "", name: "fără cod", productType: "Serviciu" },
      ],
    ]);
    expect(await readOblioProducts(f.client, "RO1")).toEqual([
      { code: "A", unit: "mp", stock: [{ workStation: "", management: "M", quantity: "6.0900" }] },
      { code: "", unit: "", stock: null },
    ]);
  });

  it.each([
    ["o pagină eșuată", [full, { status: 500, body: "eroare" }]],
    ["limita de apeluri", [full, { status: 429, body: { status: 429 } }]],
    ["un element care nu e produs", [["text"]]],
    ["un stoc care nu e listă", [[{ code: "A", stock: "3" }]]],
    ["o intrare de stoc fără cantitate", [[{ code: "A", stock: [{ management: "M" }] }]]],
    ["aceeași pagină de două ori (offset ignorat)", [full, full]],
    ["un răspuns fără niciun produs", [[]]],
  ] as Array<[string, Page[]]>)("%s: nu întoarce nimic, aruncă", async (_name, pages) => {
    await failure(readOblioProducts(client(pages).client, "RO1"));
  });

  it("un nomenclator fără sfârșit se oprește cu eroare, nu cu o listă trunchiată", async () => {
    const pages = Array.from({ length: 4 }, (_, page) =>
      full.map((p) => ({ ...p, code: `${page}-${p.code}` })),
    );
    await failure(readOblioProducts(client(pages).client, "RO1", { maxPages: 3 }));
  });
});
