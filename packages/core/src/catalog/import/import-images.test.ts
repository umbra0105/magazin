import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { IMPORT_FIELDS, suggestMapping, type ImportFieldKey } from "./import-fields";
import type { ParsedTable } from "./import-file";
import { collectImageLinks, type ImageImportContext } from "./import-images";
import {
  buildBrandIndex,
  buildCategoryIndex,
  planImport,
  type ExistingVariant,
  type ImportSnapshot,
} from "./import-plan";
import { emptyExistingSale } from "./import-sale";
import { instructionRows, templateRows } from "./import-template";

/**
 * Cele trei coloane de poze din importul obișnuit: aceleași reguli ca la WooCommerce (domeniile permise, doar https),
 * fără cereri în rețea la verificare; un link respins nu oprește rândul, doar se raportează.
 */

const HOST = "cdn.exemplu.ro";
const hash = (url: string) => createHash("sha256").update(url).digest("hex");
const link = (name: string) => `https://${HOST}/poze/${name}.jpg`;

const table = (rows: string[][]): ParsedTable => ({
  format: "csv",
  delimiter: ";",
  delimiterSource: "detected",
  encoding: "utf-8",
  headers: ["SKU", "Titlu", "Preț", "Poza principală (link)", "Poza 2 (link)", "Poza 3 (link)"],
  rows: rows.map(([sku = "", title = "", ...links]) => [sku, title, "100", ...links]),
  rowNumbers: rows.map((_, i) => i + 2),
  warnings: [],
});
const columns: ImportFieldKey[] = ["sku", "title", "price", "imageMain", "image2", "image3"];

const existing = (sku: string): ExistingVariant => ({
  sku,
  variantId: `v-${sku}`,
  productId: `p-${sku}`,
  ean: null,
  price: 10_000,
  salePrice: null,
  warrantyMonths: null,
  weightGrams: null,
  lengthMm: null,
  widthMm: null,
  heightMm: null,
  sale: emptyExistingSale([`v-${sku}`]),
  product: {
    title: `Produs ${sku}`,
    slug: `produs-${sku.toLowerCase()}`,
    subtitle: null,
    description: null,
    status: "draft",
    deleted: false,
    brandId: null,
    shippingClass: "standard",
    categoryIds: [],
  },
});

const snapshot = (variants: ExistingVariant[] = []): ImportSnapshot => ({
  variantsBySku: new Map(variants.map((v) => [v.sku.toLowerCase(), v])),
  slugOwners: new Map(),
  categoryIndex: buildCategoryIndex([]),
  brandIndex: buildBrandIndex([]),
  units: [],
});

const context = (over: Partial<ImageImportContext> = {}): ImageImportContext => ({
  policy: {
    allowedHosts: [HOST],
    maxUrlLength: 2000,
    maxImagesPerProduct: 20,
    maxImagesPerImport: 2000,
  },
  mediaBySourceHash: new Map(),
  productMedia: new Map(),
  ...over,
});

const plan = (
  rows: string[][],
  images: ImageImportContext | undefined = context(),
  variants: ExistingVariant[] = [],
) => planImport(table(rows), { columns }, snapshot(variants), images);

const messages = (p: ReturnType<typeof planImport>, i = 0) =>
  (p.rows[i]?.messages ?? []).map((m) => m.text);

describe("coloanele de poze: mapare, șablon și instrucțiuni", () => {
  it("cele trei antete se mapează singure; o coloană «Imagini» străină rămâne blocată", () => {
    const labels = ["imageMain", "image2", "image3"].map(
      (key) => IMPORT_FIELDS.find((f) => f.key === key)!.label,
    );
    expect(suggestMapping(labels).map((c) => [c.field, c.blocked])).toEqual([
      ["imageMain", null],
      ["image2", null],
      ["image3", null],
    ]);
    expect(suggestMapping(["Imagini"])[0]).toEqual({ field: null, blocked: "images" });
  });

  it("șablonul are cele trei coloane, cu exemplu de link https, iar instrucțiunile spun regulile", () => {
    const [header, first] = templateRows() as [string[], string[], string[]];
    const main = header.indexOf("Poza principală (link)");
    expect(main).toBeGreaterThan(-1);
    expect(first[main]).toMatch(/^https:\/\//);
    const notes = instructionRows().flat().join(" ");
    expect(notes).toContain("domeniile permise");
    expect(notes).not.toContain("Imaginile nu se importă din acest fișier");
  });
});

describe("planImport: poze din linkuri", () => {
  it("trei linkuri permise: trei sarcini în ordinea coloanelor, fără mesaje", () => {
    const p = plan([["N-1", "Nou", link("a"), link("b"), link("c")]]);
    expect(p.rows[0]?.outcome).toBe("new");
    expect(messages(p)).toEqual([]);
    expect(p.images?.tasks.map((t) => [t.row, t.sku, t.position, t.url])).toEqual([
      [2, "N-1", 0, link("a")],
      [2, "N-1", 1, link("b")],
      [2, "N-1", 2, link("c")],
    ]);
  });

  it("fără linkuri produsul se importă fără poze, fără avertismente", () => {
    const p = plan([["N-1", "Nou", "", "", ""]]);
    expect(p.rows[0]?.outcome).toBe("new");
    expect(p.fileWarnings).toEqual([]);
    expect(p.images?.stats.total).toBe(0);
    expect(p.images?.tasks).toEqual([]);
  });

  it("un link respins nu oprește rândul: avertisment cu numele coloanei, fără adresa completă", () => {
    const bad = "https://alt-domeniu.ro/secret/poza.jpg?cheie=abc";
    const p = plan([["N-1", "Nou", bad, `http://${HOST}/x.jpg`, link("c")]]);
    expect(p.rows[0]?.outcome).toBe("new");
    expect(messages(p)).toEqual([
      "Poza principală (link) (alt-domeniu.ro): domeniu nepermis",
      "Poza 2 (link): adresă respinsă (doar https)",
    ]);
    expect(p.images?.tasks.map((t) => t.url)).toEqual([link("c")]);
    expect(p.images?.stats).toMatchObject({ total: 3, accepted: 1, rejected: 2 });
    const shown = JSON.stringify([p.rows.map((r) => r.messages), p.images?.issues]);
    expect(shown).not.toContain("secret");
    expect(shown).not.toContain("cheie=abc");
  });

  it("IP, fragment sau utilizator în adresă: respinse ca la WooCommerce", () => {
    const p = plan([
      ["N-1", "Nou", "https://127.0.0.1/a.jpg", `https://u:p@${HOST}/a.jpg`, `${link("a")}#x`],
    ]);
    expect(p.images?.tasks).toEqual([]);
    expect(Object.keys(p.images!.stats.rejectedByReason).sort()).toEqual([
      "credentials",
      "fragment",
      "ip_literal",
    ]);
  });

  it("lista de domenii goală: nicio sarcină, o singură mențiune la nivel de fișier", () => {
    const policy = { ...context().policy!, allowedHosts: [] };
    const p = plan(
      [
        ["N-1", "Nou", link("a"), "", ""],
        ["N-2", "Nou 2", link("b"), "", ""],
      ],
      context({ policy }),
    );
    expect(p.images?.tasks).toEqual([]);
    expect(p.rows.map((r) => r.messages)).toEqual([[], []]);
    expect(p.fileWarnings.filter((w) => w.includes("domenii permise"))).toHaveLength(1);
  });

  it("fără drept de media: rândurile se importă, pozele nu, cu mențiune în fișier", () => {
    const p = plan([["N-1", "Nou", link("a"), "", ""]], context({ policy: null }));
    expect(p.rows[0]?.outcome).toBe("new");
    expect(p.images?.enabled).toBe(false);
    expect(p.images?.tasks).toEqual([]);
    expect(p.fileWarnings.join(" ")).toContain("bibliotecii media");
  });

  it("plafonul pe produs și pe import se aplică", () => {
    const perProduct = plan(
      [["N-1", "Nou", link("a"), link("b"), link("c")]],
      context({ policy: { ...context().policy!, maxImagesPerProduct: 2 } }),
    );
    expect(perProduct.images?.tasks).toHaveLength(2);
    expect(perProduct.images?.stats.rejectedByReason).toEqual({ too_many_for_product: 1 });
    const perImport = plan(
      [
        ["N-1", "Nou", link("a"), "", ""],
        ["N-2", "Nou", link("b"), "", ""],
      ],
      context({ policy: { ...context().policy!, maxImagesPerImport: 1 } }),
    );
    expect(perImport.images?.tasks).toHaveLength(1);
    expect(perImport.images?.stats.rejectedByReason).toEqual({ too_many_for_import: 1 });
  });

  it("rândurile cu eroare sau ignorate nu primesc poze", () => {
    const archived = existing("A-1");
    archived.product.status = "archived";
    const p = plan(
      [
        ["", "Fără SKU", link("a"), "", ""],
        ["A-1", "Arhivat", link("b"), "", ""],
        ["N-1", "", link("c"), "", ""],
      ],
      context(),
      [archived],
    );
    expect(p.rows.map((r) => r.outcome)).toEqual(["error", "skipped", "error"]);
    expect(p.images?.tasks).toEqual([]);
  });

  it("produs existent neschimbat: o poză nouă e de lucru, una deja atașată nu, una din bibliotecă se atașează", () => {
    const item = existing("E-1");
    const p = plan(
      [["E-1", "Produs E-1", link("deja"), link("in-biblioteca"), link("noua")]],
      context({
        mediaBySourceHash: new Map([
          [hash(link("deja")), "m-1"],
          [hash(link("in-biblioteca")), "m-2"],
        ]),
        productMedia: new Map([["p-E-1", new Set(["m-1"])]]),
      }),
      [item],
    );
    expect(p.rows[0]?.outcome).toBe("unchanged");
    expect(p.images?.stats).toMatchObject({
      total: 3,
      accepted: 3,
      alreadyAttached: 1,
      alreadyInLibrary: 1,
    });
    expect(p.images?.tasks.map((t) => t.url)).toEqual([link("in-biblioteca"), link("noua")]);
  });

  it("«-» nu șterge pozele și nu strică rândul", () => {
    const p = plan([["N-1", "Nou", "-", "", ""]]);
    expect(p.rows[0]?.outcome).toBe("new");
    expect(messages(p).join(" ")).toContain("nu șterge pozele");
    expect(p.images?.tasks).toEqual([]);
  });

  it("fără coloane de poze mapate nu apare nimic despre imagini, iar amprenta nu se schimbă", () => {
    const base = table([["N-1", "Nou", "", "", ""]]);
    const mapping = {
      columns: ["sku", "title", "price", null, null, null] as (ImportFieldKey | null)[],
    };
    const without = planImport(base, mapping, snapshot());
    const withContext = planImport(base, mapping, snapshot(), context());
    expect(withContext.images).toBeUndefined();
    expect(withContext.fingerprint).toBe(without.fingerprint);
  });

  it("linkurile din fișier se strâng pentru căutarea în bibliotecă", () => {
    const found = collectImageLinks(
      table([
        ["E-1", "x", link("a"), "http://nu.ro/b.jpg", ""],
        ["E-2", "x", "", "", ""],
      ]),
      { columns },
      2000,
    );
    expect(found.skus).toEqual(["E-1"]);
    expect(found.hashes).toEqual([hash(link("a"))]);
  });
});
