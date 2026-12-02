import { randomUUID } from "node:crypto";
import { getDb } from "@ecom/db";
import { DomainError } from "@ecom/shared";
import { afterAll, describe, expect, it } from "vitest";
import { AuditService } from "../audit/audit-service";
import { MemoryAudit } from "../test-utils/memory-audit";
import { roleSubject } from "../test-utils/cms-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { CATALOG_TAG } from "./catalog-support";
import { COLLECTION_MAX_PRODUCTS, CollectionService } from "./collection-service";

/**
 * Colecțiile în admin (Faza 16c), pe Postgres real, în tranzacție anulată: doar colecții manuale se creează, adresa e unică,
 * produsele se atașează în ordinea dată, ștergerea nu atinge produsele, drepturile se verifică în serviciu, iar jurnalul
 * primește doar identificatori și numere.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const uid = (): string => randomUUID().replaceAll("-", "").slice(0, 10);

function world(tx: TestTx) {
  const audit = new MemoryAudit();
  const invalidated: string[][] = [];
  return {
    tx,
    audit,
    invalidated,
    manager: roleSubject("manager"),
    /** Editorul de conținut: vede produsele, nu le modifică. */
    editor: roleSubject("editor"),
    support: roleSubject("support"),
    collections: new CollectionService({
      db: tx,
      audit: new AuditService(audit),
      invalidate: (tags) => {
        invalidated.push([...tags]);
      },
    }),
  };
}

const run = <T>(fn: (context: ReturnType<typeof world>) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => fn(world(tx)));

async function product(tx: TestTx, title: string, over: { deletedAt?: Date } = {}) {
  const row = await tx.product.create({
    data: {
      slug: `p-${uid()}`,
      title,
      status: "active",
      manageStock: false,
      ...over,
      variants: { create: { sku: `SKU-${uid()}`, price: 10000, isDefault: true } },
    },
  });
  return row.id;
}

const codeOf = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
    return "ok";
  } catch (error) {
    if (error instanceof DomainError) return error.code;
    throw error;
  }
};

const attached = (tx: TestTx, collectionId: string) =>
  tx.collectionProduct.findMany({
    where: { collectionId },
    orderBy: { position: "asc" },
    select: { productId: true, position: true },
  });

describe("crearea unei colecții", () => {
  it("creează o colecție manuală, cu adresa propusă din nume, și invalidează catalogul", async () => {
    await run(async (c) => {
      const suffix = uid();
      const { id } = await c.collections.create(c.manager, { name: `  Vară ${suffix}  ` });
      expect(await c.tx.collection.findUniqueOrThrow({ where: { id } })).toMatchObject({
        name: `Vară ${suffix}`,
        slug: `vara-${suffix}`,
        type: "manual",
        description: null,
        seoTitle: null,
        seoDescription: null,
      });
      expect(c.invalidated).toEqual([[CATALOG_TAG, `collection:${id}`]]);
    });
  });

  it("tipul nu se poate alege: o colecție automată nu se creează din admin", async () => {
    await run(async (c) => {
      expect(await codeOf(c.collections.create(c.manager, { name: "X", type: "automated" }))).toBe(
        "VALIDATION_ERROR",
      );
    });
  });

  it("adresa e unică fără diferență de majuscule, iar forma ei e verificată", async () => {
    await run(async (c) => {
      const slug = `oferte-${uid()}`;
      await c.tx.collection.create({ data: { slug: slug.toUpperCase(), name: "Veche" } });
      expect(await codeOf(c.collections.create(c.manager, { name: "Nouă", slug }))).toBe(
        "COLLECTION_SLUG_CONFLICT",
      );
      for (const bad of ["Cu Spații", "ă", "a--b", "-a"]) {
        expect(
          await codeOf(c.collections.create(c.manager, { name: "Nouă", slug: bad })),
          bad,
        ).toBe("VALIDATION_ERROR");
      }
      expect(await codeOf(c.collections.create(c.manager, { name: "   " }))).toBe(
        "VALIDATION_ERROR",
      );
    });
  });
});

describe("editarea și ștergerea", () => {
  it("schimbă doar ce e trimis; câmpurile goale devin lipsă; fără schimbare nu scrie nimic", async () => {
    await run(async (c) => {
      const { id } = await c.collections.create(c.manager, { name: "Iarnă", description: "Text" });
      c.audit.rows.length = 0;
      c.invalidated.length = 0;
      await c.collections.update(c.manager, id, { name: "Iarnă", description: "Text" });
      expect(c.audit.rows).toHaveLength(0);
      expect(c.invalidated).toHaveLength(0);
      await c.collections.update(c.manager, id, { description: "  ", seoTitle: "Titlu SEO" });
      expect(await c.tx.collection.findUniqueOrThrow({ where: { id } })).toMatchObject({
        name: "Iarnă",
        description: null,
        seoTitle: "Titlu SEO",
      });
      expect(c.invalidated).toEqual([[CATALOG_TAG, `collection:${id}`]]);
    });
  });

  it("o colecție automată existentă se poate edita, dar tipul și regulile rămân", async () => {
    await run(async (c) => {
      const row = await c.tx.collection.create({
        data: { slug: `auto-${uid()}`, name: "Auto", type: "automated", rules: { x: 1 } },
      });
      await c.collections.update(c.manager, row.id, { name: "Auto redenumită" });
      expect(await c.tx.collection.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({
        name: "Auto redenumită",
        type: "automated",
        rules: { x: 1 },
      });
    });
  });

  it("ștergerea scoate colecția și legăturile, nu produsele", async () => {
    await run(async (c) => {
      const kept = await product(c.tx, "Rămâne");
      const { id } = await c.collections.create(c.manager, { name: "De șters" });
      await c.collections.setProducts(c.manager, id, { productIds: [kept] });
      c.invalidated.length = 0;
      await c.collections.delete(c.manager, id);
      expect(await c.tx.collection.findUnique({ where: { id } })).toBeNull();
      expect(await attached(c.tx, id)).toEqual([]);
      expect(await c.tx.product.findUnique({ where: { id: kept } })).not.toBeNull();
      expect(c.invalidated).toEqual([[CATALOG_TAG, `collection:${id}`]]);
      expect(await codeOf(c.collections.delete(c.manager, id))).toBe("COLLECTION_NOT_FOUND");
    });
  });
});

describe("produsele atașate", () => {
  it("se salvează în ordinea dată, cu pozițiile 0, 1, 2; scoaterea și reordonarea înlocuiesc lista", async () => {
    await run(async (c) => {
      const [a, b, d] = [
        await product(c.tx, "A"),
        await product(c.tx, "B"),
        await product(c.tx, "D"),
      ];
      const { id } = await c.collections.create(c.manager, { name: "Ordine" });
      await c.collections.setProducts(c.manager, id, { productIds: [d, a, b] });
      expect(await attached(c.tx, id)).toEqual([
        { productId: d, position: 0 },
        { productId: a, position: 1 },
        { productId: b, position: 2 },
      ]);
      expect((await c.collections.get(c.manager, id)).products.map((p) => p.id)).toEqual([d, a, b]);
      await c.collections.setProducts(c.manager, id, { productIds: [b, d] });
      expect(await attached(c.tx, id)).toEqual([
        { productId: b, position: 0 },
        { productId: d, position: 1 },
      ]);
    });
  });

  it("aceeași listă nu scrie nimic; produsul din coșul de gunoi atașat rămâne în listă", async () => {
    await run(async (c) => {
      const live = await product(c.tx, "Viu");
      const gone = await product(c.tx, "Șters", { deletedAt: new Date() });
      const { id } = await c.collections.create(c.manager, { name: "Cu șters" });
      await c.collections.setProducts(c.manager, id, { productIds: [gone, live] });
      c.audit.rows.length = 0;
      c.invalidated.length = 0;
      await c.collections.setProducts(c.manager, id, { productIds: [gone, live] });
      expect(c.audit.rows).toHaveLength(0);
      expect(c.invalidated).toHaveLength(0);
      expect((await c.collections.get(c.manager, id)).products.map((p) => p.id)).toEqual([
        gone,
        live,
      ]);
    });
  });

  it("refuză dublurile, produsele inexistente și listele peste limită, fără să schimbe ceva", async () => {
    await run(async (c) => {
      const a = await product(c.tx, "A");
      const { id } = await c.collections.create(c.manager, { name: "Limite" });
      await c.collections.setProducts(c.manager, id, { productIds: [a] });
      const tooMany = Array.from({ length: COLLECTION_MAX_PRODUCTS + 1 }, (_, i) => `id${i}`);
      for (const productIds of [[a, a], [a, "nu-exista"], tooMany]) {
        expect(await codeOf(c.collections.setProducts(c.manager, id, { productIds }))).toBe(
          "VALIDATION_ERROR",
        );
      }
      expect(await attached(c.tx, id)).toEqual([{ productId: a, position: 0 }]);
    });
  });

  it("o colecție cu toate pozițiile 0 apare în admin în ordinea din magazin", async () => {
    await run(async (c) => {
      const first = await product(c.tx, "Al doilea creat");
      const second = await product(c.tx, "Primul în magazin");
      await c.tx.product.update({ where: { id: first }, data: { sortOrder: 5 } });
      const row = await c.tx.collection.create({ data: { slug: `veche-${uid()}`, name: "Veche" } });
      for (const productId of [first, second]) {
        await c.tx.collectionProduct.create({ data: { collectionId: row.id, productId } });
      }
      expect((await c.collections.get(c.manager, row.id)).products.map((p) => p.id)).toEqual([
        second,
        first,
      ]);
    });
  });
});

describe("drepturile se verifică în serviciu", () => {
  it("Editorul de conținut vede colecțiile, dar nu scrie nimic; Suportul nu le vede", async () => {
    await run(async (c) => {
      const { id } = await c.collections.create(c.manager, { name: "Doar citire" });
      expect(await c.collections.list(c.editor)).toEqual(
        expect.arrayContaining([expect.objectContaining({ id })]),
      );
      await c.collections.get(c.editor, id);
      c.audit.rows.length = 0;
      for (const write of [
        () => c.collections.create(c.editor, { name: "Nu" }),
        () => c.collections.update(c.editor, id, { name: "Nu" }),
        () => c.collections.setProducts(c.editor, id, { productIds: [] }),
        () => c.collections.searchProducts(c.editor, "pompa"),
        () => c.collections.delete(c.editor, id),
      ]) {
        expect(await codeOf(write())).toBe("AUTH_FORBIDDEN");
      }
      expect(c.audit.rows).toHaveLength(0);
      for (const read of [
        () => c.collections.list(c.support),
        () => c.collections.get(c.support, id),
        () => c.collections.describeProducts(c.support, []),
      ]) {
        expect(await codeOf(read())).toBe("AUTH_FORBIDDEN");
      }
      expect(await codeOf(c.collections.list(null))).toBe("AUTH_UNAUTHENTICATED");
    });
  });
});

describe("jurnalul de audit", () => {
  it("fiecare scriere intră în jurnal doar cu identificatori și numere", async () => {
    await run(async (c) => {
      const a = await product(c.tx, "Produs-santinelă");
      const b = await product(c.tx, "Al doilea");
      const { id } = await c.collections.create(c.manager, {
        name: "Nume-santinelă",
        description: "Descriere-santinelă",
      });
      await c.collections.update(c.manager, id, { name: "Alt-nume-santinelă" });
      await c.collections.setProducts(c.manager, id, { productIds: [a, b] });
      await c.collections.setProducts(c.manager, id, { productIds: [b] });
      await c.collections.delete(c.manager, id);
      expect(
        c.audit.rows.map((row) => [row.action, row.entity, row.entityId, row.before, row.after]),
      ).toEqual([
        ["collection.create", "collection", id, null, { productCount: 0 }],
        ["collection.update", "collection", id, null, { changedCount: 1 }],
        ["collection.products.update", "collection", id, { productCount: 0 }, expect.anything()],
        ["collection.products.update", "collection", id, { productCount: 2 }, expect.anything()],
        ["collection.delete", "collection", id, { productCount: 1 }, null],
      ]);
      expect(c.audit.rows[2]?.after).toEqual({ productCount: 2, added: 2, removed: 0 });
      expect(c.audit.rows[3]?.after).toEqual({ productCount: 1, added: 0, removed: 1 });
      expect(JSON.stringify(c.audit.rows)).not.toContain("santinelă");
    });
  });
});
