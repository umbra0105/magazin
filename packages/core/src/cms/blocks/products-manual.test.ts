import { describe, expect, it } from "vitest";
import { cmsIssuesOf } from "../errors";
import { createDefaultBlockData, normalizeBlocks, parseStoredBlocks } from "./content";
import { BLOCK_DEFINITIONS, PRODUCT_SOURCES } from "./definitions";

/** Blocul «Produse» cu sursa «alese manual» (Faza 16b). */

const products = (over: Record<string, unknown> = {}) => ({
  id: "produse001",
  type: "products",
  data: { ...(createDefaultBlockData("products") as object), ...over },
});

const ids = (n: number) => Array.from({ length: n }, (_, i) => `produs${i}`);

const issues = (block: unknown) => {
  try {
    normalizeBlocks([block]);
    return [];
  } catch (error) {
    return cmsIssuesOf(error).map((issue) => [issue.path, issue.message]);
  }
};

describe("sursa «alese manual»", () => {
  it("e una dintre sursele blocului", () => {
    expect(PRODUCT_SOURCES).toContain("manual");
  });

  it("păstrează produsele în ordinea aleasă, între 1 și 12", () => {
    const chosen = ["c3", "a1", "b2"];
    const [block] = normalizeBlocks([products({ source: "manual", productIds: chosen })]);
    expect(block?.data).toMatchObject({ source: "manual", productIds: chosen });
    expect(issues(products({ source: "manual", productIds: ids(12) }))).toEqual([]);
    expect(issues(products({ source: "manual", productIds: ids(13) }))).toEqual([
      ["blocks.0.data.productIds", "Cel mult 12."],
    ]);
  });

  it("fără niciun produs ales (listă goală sau lipsă) blocul se refuză", () => {
    for (const productIds of [[], undefined]) {
      expect(issues(products({ source: "manual", productIds }))).toEqual([
        ["blocks.0.data.productIds", "Alege cel puțin un produs."],
      ]);
    }
  });

  it("același produs ales de două ori se refuză", () => {
    expect(issues(products({ source: "manual", productIds: ["a1", "a1"] }))).toEqual([
      ["blocks.0.data.productIds", "Un produs e ales de două ori."],
    ]);
  });

  it("blocurile salvate înainte de această sursă rămân neatinse: nu li se adaugă niciun câmp", () => {
    const old = products();
    expect(Object.keys(old.data)).not.toContain("productIds");
    expect(parseStoredBlocks([old]).blocks[0]?.data).toStrictEqual(old.data);
    expect(normalizeBlocks([old])[0]?.data).toStrictEqual(old.data);
  });

  it("câmpul de alegere apare doar la sursa manuală, iar numărul de produse doar la celelalte", () => {
    const fields = Object.fromEntries(
      BLOCK_DEFINITIONS.products.fields.map((field) => [field.name, field]),
    );
    expect(fields["productIds"]).toMatchObject({
      kind: "products",
      max: 12,
      when: { field: "source", equals: "manual" },
    });
    expect(fields["count"]?.when).toEqual({ field: "source", not: "manual" });
  });
});
