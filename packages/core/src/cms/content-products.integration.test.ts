import { getDb } from "@ecom/db";
import { ForbiddenError } from "@ecom/shared";
import { afterAll, describe, expect, it } from "vitest";
import { DEFAULT_ROLES } from "../rbac/catalog";
import { cmsWorld, roleSubject, uid, type CmsWorld } from "../test-utils/cms-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";

/**
 * Alegerea produselor din editorul de conținut (Faza 16b): căutare după nume (fără diacritice) sau SKU și citirea celor
 * alese. Ies DOAR identificatorul, titlul și SKU-ul: niciun preț și niciun cost.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const run = <T>(fn: (world: CmsWorld) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => fn(await cmsWorld(tx)));

async function product(
  tx: TestTx,
  title: string,
  over: { sku?: string; status?: string; deletedAt?: Date } = {},
) {
  return tx.product.create({
    data: {
      slug: `cp-${uid()}`,
      title,
      status: over.status ?? "active",
      deletedAt: over.deletedAt ?? null,
      manageStock: false,
      stockStatus: "instock",
      variants: {
        create: { sku: over.sku ?? `CP-${uid()}`, price: 10000, costPrice: 4321, isDefault: true },
      },
    },
  });
}

describe("căutarea produselor pentru un bloc", () => {
  it("găsește după nume, fără diacritice și fără diferență de majuscule, în ordinea numelor", async () => {
    await run(async (c) => {
      const tag = uid();
      const b = await product(c.tx, `Pompă ${tag} B`);
      const a = await product(c.tx, `Pompă ${tag} A`);
      await product(c.tx, `Filtru ${tag}`);
      const found = await c.pages.searchProducts(c.editor, `  pompa ${tag.toUpperCase()} `);
      expect(found.map((p) => p.id)).toEqual([a.id, b.id]);
    });
  });

  it("găsește după SKU; caracterele speciale sunt text, nu tipar", async () => {
    await run(async (c) => {
      const tag = uid();
      const one = await product(c.tx, `Unu ${tag}`, { sku: `AB_${tag}` });
      await product(c.tx, `Doi ${tag}`, { sku: `ABX${tag}` });
      expect((await c.pages.searchProducts(c.editor, `ab_${tag}`)).map((p) => p.id)).toEqual([
        one.id,
      ]);
      expect(await c.pages.searchProducts(c.editor, `%${tag}%`)).toEqual([]);
    });
  });

  it("include ciornele (se pot alege dinainte), nu și produsele șterse; sub două caractere nu caută", async () => {
    await run(async (c) => {
      const tag = uid();
      const draft = await product(c.tx, `Ciornă ${tag}`, { status: "draft" });
      await product(c.tx, `Șters ${tag}`, { deletedAt: new Date(Date.now() - 1000) });
      expect((await c.pages.searchProducts(c.editor, tag)).map((p) => p.id)).toEqual([draft.id]);
      expect(await c.pages.searchProducts(c.editor, "a")).toEqual([]);
      expect(await c.pages.searchProducts(c.editor, "   ")).toEqual([]);
    });
  });

  it("întoarce cel mult 12 rezultate, fiecare doar cu id, titlu și SKU", async () => {
    await run(async (c) => {
      const tag = uid();
      for (let i = 0; i < 14; i += 1) await product(c.tx, `Serie ${tag} ${i}`);
      const found = await c.pages.searchProducts(c.editor, tag);
      expect(found).toHaveLength(12);
      expect(Object.keys(found[0]!).sort()).toEqual(["id", "sku", "title"]);
      expect(JSON.stringify(found)).not.toContain("4321");
    });
  });

  it("produsele alese se citesc în ordinea aleasă, și cele șterse (ca să poată fi scoase); un id dispărut lipsește", async () => {
    await run(async (c) => {
      const kept = await product(c.tx, "Rămas", { sku: `R-${uid()}` });
      const gone = await product(c.tx, "Șters", { deletedAt: new Date(Date.now() - 1000) });
      const read = await c.pages.chosenProducts(c.editor, [gone.id, "nu-exista", kept.id]);
      expect(read.map((p) => [p.id, p.title])).toEqual([
        [gone.id, "Șters"],
        [kept.id, "Rămas"],
      ]);
      expect(Object.keys(read[0]!).sort()).toEqual(["id", "sku", "title"]);
    });
  });

  it("căutarea cere content.write, citirea content.read", async () => {
    await run(async (c) => {
      const reader = roleSubject("editor", ["admin.access", "content.read"]);
      const outsider = DEFAULT_ROLES.map((r) => roleSubject(r.key)).filter(
        (s) => !s.permissions.has("content.read") && !s.roles.includes("owner"),
      );
      expect(outsider.length).toBeGreaterThan(0);
      await expect(c.pages.searchProducts(reader, "pompa")).rejects.toBeInstanceOf(ForbiddenError);
      await expect(c.pages.chosenProducts(reader, [])).resolves.toEqual([]);
      for (const subject of outsider) {
        await expect(c.pages.searchProducts(subject, "pompa")).rejects.toBeInstanceOf(
          ForbiddenError,
        );
        await expect(c.pages.chosenProducts(subject, [])).rejects.toBeInstanceOf(ForbiddenError);
      }
    });
  });
});
