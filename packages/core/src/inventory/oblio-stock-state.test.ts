import { describe, expect, it } from "vitest";
import { oblioCanDischarge, type OblioStockState } from "./oblio-stock-state";

const GEST = { workStation: "Sediu", management: "Magazin" };
const state = (over: Partial<NonNullable<OblioStockState["success"]>> = {}): OblioStockState => ({
  attemptAt: "2026-01-01T00:00:00.000Z",
  error: null,
  success: {
    takenAt: "2026-01-01T00:00:00.000Z",
    simulated: false,
    counters: {
      products: 1,
      matched: 1,
      changed: 0,
      unchanged: 1,
      missing: 0,
      unknown: 0,
      unmanaged: 0,
      warnings: 0,
    },
    missing: [],
    discharge: GEST,
    dischargeable: { a: "30000", b: "10000" },
    ...over,
  },
});
const needs = (entries: Array<[string, bigint]>) => new Map(entries);

describe("factura descarcă gestiunea doar când citirea a văzut destul stoc", () => {
  it("destul pentru toate liniile", () => {
    expect(
      oblioCanDischarge(
        state(),
        GEST,
        needs([
          ["a", 30_000n],
          ["b", 10_000n],
        ]),
      ),
    ).toBe(true);
  });

  it.each([
    ["o bucată în plus", state(), GEST, needs([["a", 30_001n]])],
    ["un produs fără stoc în gestiune", state(), GEST, needs([["c", 1n]])],
    ["nicio citire", null, GEST, needs([["a", 1n]])],
    ["stoc DEMO", state({ simulated: true }), GEST, needs([["a", 1n]])],
    ["altă gestiune acum", state(), { ...GEST, management: "Alta" }, needs([["a", 1n]])],
    ["fără gestiune de descărcare", state(), null, needs([["a", 1n]])],
    ["nimic de descărcat", state(), GEST, needs([])],
  ] as const)("nu: %s", (_name, current, discharge, wanted) => {
    expect(oblioCanDischarge(current, discharge, wanted)).toBe(false);
  });
});
