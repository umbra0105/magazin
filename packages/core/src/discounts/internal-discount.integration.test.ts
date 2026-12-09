import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { inRolledBackTransaction } from "../test-utils/rollback";
import { normalizeDiscountCode } from "./discount-codes";
import { createInternalPercentCoupon } from "./internal-discount";

/**
 * Cupon creat din cod intern (Faza 17c), fără subiect de admin: folosit de cuponul de bun venit. Nu schimbă comportamentul
 * ecranelor de administrare; nu scrie în audit; nu întoarce codul (îl citește doar cine trimite emailul, din baza de date).
 */
const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

const NOW = new Date(Date.now());
const ENDS = new Date(NOW.getTime() + 30 * 86_400_000);
const base = {
  name: "Bun venit (probă)",
  codePrefix: "BV",
  percentBps: 1_000,
  minSubtotalMinor: null,
  endsAt: ENDS,
  firstOrderOnly: true,
  usageLimit: 1,
  usageLimitPerCustomer: 1,
  notForDiscountedGroups: true,
} as const;

describe("createInternalPercentCoupon", () => {
  it("creează un cupon procentual cu regulile cerute și întoarce doar id-ul", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const result = await createInternalPercentCoupon(tx, base);
      expect(Object.keys(result)).toEqual(["id"]);
      const row = await tx.discount.findUniqueOrThrow({ where: { id: result.id } });
      expect(row).toMatchObject({
        type: "percent",
        percentBps: 1_000,
        amountMinor: null,
        maxDiscountMinor: null,
        minSubtotalMinor: null,
        usageLimit: 1,
        usageLimitPerCustomer: 1,
        firstOrderOnly: true,
        notForDiscountedGroups: true,
        isActive: true,
        startsAt: null,
        batchId: null,
        createdById: null,
        excludedProductIds: [],
        excludedCategoryIds: [],
        customerGroupIds: [],
      });
      expect(row.endsAt?.getTime()).toBe(ENDS.getTime());
      // codul e în forma normalizată din bază și are prefixul cerut
      expect(row.code.startsWith("BV-")).toBe(true);
      expect(normalizeDiscountCode(row.code)).toBe(row.code);
    });
  });

  it("valoarea minimă, când e dată, se salvează", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { id } = await createInternalPercentCoupon(tx, { ...base, minSubtotalMinor: 25_000 });
      expect((await tx.discount.findUniqueOrThrow({ where: { id } })).minSubtotalMinor).toBe(
        25_000,
      );
    });
  });

  it("două cupoane au coduri diferite", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const codes = new Set<string>();
      for (let i = 0; i < 20; i += 1) {
        const { id } = await createInternalPercentCoupon(tx, base);
        codes.add((await tx.discount.findUniqueOrThrow({ where: { id } })).code);
      }
      expect(codes.size).toBe(20);
    });
  });

  it("nu scrie nimic în jurnalul de audit", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const before = await tx.auditLog.count();
      await createInternalPercentCoupon(tx, base);
      expect(await tx.auditLog.count()).toBe(before);
    });
  });

  it.each([
    ["procent 0", { percentBps: 0 }],
    ["procent peste 100%", { percentBps: 10_001 }],
    ["procent fracționar", { percentBps: 10.5 }],
    ["limită de folosiri 0", { usageLimit: 0 }],
    ["valoare minimă negativă", { minSubtotalMinor: -1 }],
    ["prefix cu caractere interzise", { codePrefix: "B V!" }],
    ["nume gol", { name: "  " }],
  ])("intrare greșită (%s) e refuzată", async (_name, over) => {
    await inRolledBackTransaction(db, async (tx) => {
      await expect(createInternalPercentCoupon(tx, { ...base, ...over })).rejects.toThrow();
    });
  });
});
