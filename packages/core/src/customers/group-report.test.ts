import { describe, expect, it, vi } from "vitest";
import type { PermissionSubject } from "../rbac/can";
import type { PermissionKey } from "../rbac/catalog";
import { salesByGroup } from "./group-report";

/**
 * «Vânzări per grup» (Faza 20b): sumele în bani cer `reports.financial`, verificat în serviciu. Fără el, serviciul nu le calculează,
 * nu le trimite și nu lasă nici ordinea rândurilor să le trădeze. Baza e falsă și întoarce mereu sume, ca să se vadă ce scoate
 * serviciul; cifrele reale sunt în `group-report.integration.test.ts`.
 */
const RANGE = { from: new Date(0), to: new Date(1) };
const MONEY_KEYS = ["totalMinor", "advantageMinor"];

const subject = (permissions: PermissionKey[]): PermissionSubject => ({
  userId: "u_test",
  email: "test@exemplu.test",
  roles: ["test"],
  permissions: new Set(["admin.access", ...permissions]),
});

function fakeDb() {
  const groupBy = vi.fn().mockResolvedValue([
    // puține comenzi, sume mari
    {
      customerGroupId: "g_mare",
      _count: { _all: 1 },
      _sum: { totalMinor: 90_000, groupAdvantageMinor: 500 },
    },
    // multe comenzi, sume mici
    {
      customerGroupId: "g_mic",
      _count: { _all: 7 },
      _sum: { totalMinor: 7_000, groupAdvantageMinor: 100 },
    },
  ]);
  const findMany = vi.fn().mockResolvedValue([
    { id: "g_mare", name: "Mare" },
    { id: "g_mic", name: "Mic" },
  ]);
  const db = { order: { groupBy }, customerGroup: { findMany } };
  return { db: db as unknown as Parameters<typeof salesByGroup>[0], groupBy };
}

const keysOf = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (value === null || typeof value !== "object" || value instanceof Date) return [];
  return Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)]);
};

describe("salesByGroup: sumele cer reports.financial", () => {
  it("fără el, rezultatul nu are nicio cheie cu bani, nici în rânduri, nici în totaluri", async () => {
    const report = await salesByGroup(fakeDb().db, subject(["reports.read"]), RANGE);
    expect(keysOf(report).filter((key) => /minor/i.test(key))).toEqual([]);
    expect(report.financial).toBe(false);
    expect(report.rows.map((row) => [row.groupName, row.orders])).toEqual([
      ["Mic", 7],
      ["Mare", 1],
    ]);
    expect(report.totals).toEqual({ orders: 8 });
  });

  it("fără el, sumele nici nu se cer bazei de date", async () => {
    const { db, groupBy } = fakeDb();
    await salesByGroup(db, subject(["reports.read"]), RANGE);
    expect(groupBy.mock.calls[0]?.[0]).not.toHaveProperty("_sum");
  });

  it("cu el, sumele vin întregi și rândurile sunt ordonate după valoare", async () => {
    const report = await salesByGroup(
      fakeDb().db,
      subject(["reports.read", "reports.financial"]),
      RANGE,
    );
    expect(report.financial).toBe(true);
    expect(report.rows.map((row) => row.groupName)).toEqual(["Mare", "Mic"]);
    for (const row of report.rows)
      expect(Object.keys(row)).toEqual(expect.arrayContaining(MONEY_KEYS));
    expect(report.totals).toEqual({ orders: 8, totalMinor: 97_000, advantageMinor: 600 });
  });

  it("reports.financial fără reports.read e refuzat, fără nicio citire", async () => {
    const { db, groupBy } = fakeDb();
    await expect(salesByGroup(db, subject(["reports.financial"]), RANGE)).rejects.toMatchObject({
      code: "AUTH_FORBIDDEN",
    });
    expect(groupBy).not.toHaveBeenCalled();
  });
});
