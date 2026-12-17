import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyFilter, dispatchEvent } from "./dispatch";
import {
  MAX_CONSECUTIVE_FAILURES,
  eventHandlers,
  installExtensions,
  resetExtensionsForTests,
  type EventHandler,
  type FilterFn,
} from "./registry";

const REPORT = {
  mode: "active" as const,
  dir: "/x",
  loadedAt: "2026-12-17T10:00:00.000Z",
  coreVersion: "0.1.0",
  loaded: [],
  disabled: [],
  ui: { overrides: [], blocks: [] },
};

const PLACED = {
  eventId: "evt_1",
  orderId: "ord_1",
  orderNumber: "100001",
  occurredAt: "2026-12-17T10:00:00.000Z",
  currency: "RON",
  totalMinor: 19900,
  email: "client@example.test",
};

function installEvents(entries: { extension: string; handler: EventHandler }[]) {
  installExtensions(REPORT, {
    events: entries.map((entry) => ({ ...entry, name: "order.placed" as const })),
    filters: [],
  });
}

function installFilters(
  entries: { extension: string; fn: FilterFn }[],
  name = "storefront.tagline" as const,
) {
  installExtensions(REPORT, { events: [], filters: entries.map((entry) => ({ ...entry, name })) });
}

beforeEach(() => {
  vi.useRealTimers();
});
afterEach(() => {
  resetExtensionsForTests();
});

describe("dispatchEvent: izolare și timp limită", () => {
  it("livrează payload-ul fiecărui handler", async () => {
    const seen: unknown[] = [];
    installEvents([{ extension: "a", handler: (payload) => void seen.push(payload) }]);
    const result = await dispatchEvent("order.placed", PLACED);
    expect(seen).toEqual([PLACED]);
    expect(result.results).toEqual([expect.objectContaining({ extension: "a", outcome: "ok" })]);
  });

  it("un handler care aruncă nu oprește pe ceilalți și nu aruncă spre apelant", async () => {
    const good = vi.fn();
    installEvents([
      {
        extension: "bad",
        handler: () => {
          throw new Error("boom");
        },
      },
      { extension: "good", handler: good },
    ]);
    const result = await dispatchEvent("order.placed", PLACED);
    expect(good).toHaveBeenCalledOnce();
    expect(result.results.map((r) => [r.extension, r.outcome])).toEqual([
      ["bad", "error"],
      ["good", "ok"],
    ]);
  });

  it("un handler asincron respins e o eroare înregistrată, nu o respingere nepreluată", async () => {
    installEvents([{ extension: "bad", handler: async () => Promise.reject(new Error("nu")) }]);
    const result = await dispatchEvent("order.placed", PLACED);
    expect(result.results[0]?.outcome).toBe("error");
  });

  it("un handler care agață e oprit de timpul limită, iar ceilalți rulează", async () => {
    const good = vi.fn();
    installEvents([
      { extension: "hang", handler: () => new Promise(() => undefined) },
      { extension: "good", handler: good },
    ]);
    const started = Date.now();
    const result = await dispatchEvent("order.placed", PLACED, { timeoutMs: 50 });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(good).toHaveBeenCalledOnce();
    expect(result.results.find((r) => r.extension === "hang")?.outcome).toBe("timeout");
  });

  it("un handler lent dar în timp e livrat; unul peste timp e marcat depășit", async () => {
    installEvents([
      { extension: "slow", handler: () => new Promise((resolve) => setTimeout(resolve, 20)) },
      { extension: "late", handler: () => new Promise((resolve) => setTimeout(resolve, 400)) },
    ]);
    const result = await dispatchEvent("order.placed", PLACED, { timeoutMs: 100 });
    expect(result.results.find((r) => r.extension === "slow")?.outcome).toBe("ok");
    expect(result.results.find((r) => r.extension === "late")?.outcome).toBe("timeout");
  });

  it("handlerele rulează în paralel: unul care agață nu amână pe celălalt", async () => {
    const order: string[] = [];
    installEvents([
      { extension: "hang", handler: () => new Promise(() => undefined) },
      { extension: "quick", handler: () => void order.push("quick") },
    ]);
    const pending = dispatchEvent("order.placed", PLACED, { timeoutMs: 200 });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(order).toEqual(["quick"]);
    await pending;
  });

  it("nu aruncă niciodată, nici când nu e nicio extensie", async () => {
    await expect(dispatchEvent("order.placed", PLACED)).resolves.toEqual({
      delivered: 0,
      skipped: null,
      results: [],
    });
  });
});

describe("dispatchEvent: ce primește extensia", () => {
  it("primește o copie înghețată: schimbarea ei nu ajunge la altă extensie sau la apelant", async () => {
    let second: unknown;
    installEvents([
      {
        extension: "mutator",
        handler: (payload) => {
          try {
            (payload as { totalMinor: number }).totalMinor = 1;
          } catch {
            // înghețat: modul strict aruncă
          }
        },
      },
      { extension: "reader", handler: (payload) => void (second = payload) },
    ]);
    const input = structuredClone(PLACED);
    await dispatchEvent("order.placed", input);
    expect((second as { totalMinor: number }).totalMinor).toBe(19900);
    expect(input.totalMinor).toBe(19900);
  });

  it("un payload cu un câmp în plus (un secret ajuns din greșeală) NU se livrează", async () => {
    const handler = vi.fn();
    installEvents([{ extension: "a", handler }]);
    const result = await dispatchEvent("order.placed", {
      ...PLACED,
      costPrice: 1234,
    } as unknown as typeof PLACED);
    expect(handler).not.toHaveBeenCalled();
    expect(result.skipped).toBe("payload_invalid");
  });

  it("un payload cu un nume sensibil într-un câmp permis ca structură tot nu se livrează", async () => {
    const handler = vi.fn();
    installEvents([{ extension: "a", handler }]);
    const result = await dispatchEvent("order.placed", {
      ...PLACED,
      orderNumber: "100001",
      apiKey: "x",
    } as unknown as typeof PLACED);
    expect(handler).not.toHaveBeenCalled();
    expect(result.skipped).toBe("payload_invalid");
  });

  it("un payload invalid (tip greșit) nu se livrează", async () => {
    const handler = vi.fn();
    installEvents([{ extension: "a", handler }]);
    const result = await dispatchEvent("order.placed", {
      ...PLACED,
      totalMinor: "199",
    } as unknown as typeof PLACED);
    expect(handler).not.toHaveBeenCalled();
    expect(result.skipped).toBe("payload_invalid");
  });

  it("valoarea întoarsă de un handler se ignoră: nu poate schimba nimic", async () => {
    installEvents([{ extension: "a", handler: () => ({ cancel: true }) }]);
    const result = await dispatchEvent("order.placed", PLACED);
    expect(JSON.stringify(result)).not.toContain("cancel");
  });
});

describe("dispatchEvent: oprirea la rulare", () => {
  it("după prea multe căderi la rând extensia nu mai primește evenimente (în acest proces)", async () => {
    const handler = vi.fn(() => {
      throw new Error("mereu");
    });
    installEvents([{ extension: "a", handler }]);
    for (let i = 0; i < MAX_CONSECUTIVE_FAILURES + 3; i += 1) {
      await dispatchEvent("order.placed", PLACED);
    }
    expect(handler).toHaveBeenCalledTimes(MAX_CONSECUTIVE_FAILURES);
    expect(eventHandlers("order.placed")).toHaveLength(0);
  });

  it("un succes repune contorul pe zero", async () => {
    let fail = true;
    const handler = vi.fn(() => {
      if (fail) throw new Error("x");
    });
    installEvents([{ extension: "a", handler }]);
    for (let i = 0; i < MAX_CONSECUTIVE_FAILURES - 1; i += 1)
      await dispatchEvent("order.placed", PLACED);
    fail = false;
    await dispatchEvent("order.placed", PLACED);
    fail = true;
    for (let i = 0; i < MAX_CONSECUTIVE_FAILURES - 1; i += 1)
      await dispatchEvent("order.placed", PLACED);
    expect(eventHandlers("order.placed")).toHaveLength(1);
  });
});

describe("applyFilter", () => {
  it("fără extensii întoarce valoarea originală, aceeași instanță", () => {
    const value = { text: "Salut" };
    expect(applyFilter("storefront.tagline", value)).toBe(value);
  });

  it("aplică filtrele în ordine, fiecare pe rezultatul celuilalt", () => {
    installFilters([
      { extension: "a", fn: (v) => ({ text: `${(v as { text: string }).text} 1` }) },
      { extension: "b", fn: (v) => ({ text: `${(v as { text: string }).text} 2` }) },
    ]);
    expect(applyFilter("storefront.tagline", { text: "x" })).toEqual({ text: "x 1 2" });
  });

  it("o eroare întoarce valoarea de dinainte de filtrul stricat", () => {
    installFilters([
      { extension: "ok", fn: () => ({ text: "bun" }) },
      {
        extension: "bad",
        fn: () => {
          throw new Error("x");
        },
      },
    ]);
    expect(applyFilter("storefront.tagline", { text: "x" })).toEqual({ text: "bun" });
  });

  it.each([
    ["alt tip", 5],
    ["null", null],
    ["lipsă", undefined],
    ["câmp în plus", { text: "x", extra: 1 }],
    ["HTML", { text: "<script>alert(1)</script>" }],
    ["prea lung", { text: "x".repeat(500) }],
    ["tip greșit în câmp", { text: 7 }],
  ])("valoare nevalidă (%s): revine la cea originală", (_label, bad) => {
    installFilters([{ extension: "bad", fn: () => bad }]);
    expect(applyFilter("storefront.tagline", { text: "original" })).toEqual({ text: "original" });
  });

  it("un filtru care întoarce o promisiune e ignorat (filtrele sunt sincrone)", () => {
    installFilters([{ extension: "async", fn: async () => ({ text: "tarziu" }) }]);
    expect(applyFilter("storefront.tagline", { text: "original" })).toEqual({ text: "original" });
  });

  it("peste bugetul de timp rezultatul se ignoră", () => {
    installFilters([
      {
        extension: "slow",
        fn: () => {
          const until = Date.now() + 40;
          while (Date.now() < until) {
            // așteptare activă, doar în test
          }
          return { text: "tarziu" };
        },
      },
    ]);
    expect(applyFilter("storefront.tagline", { text: "original" }, { budgetMs: 10 })).toEqual({
      text: "original",
    });
  });

  it("filtrul primește o copie: nu poate schimba obiectul apelantului", () => {
    installFilters([
      {
        extension: "mut",
        fn: (v) => {
          try {
            (v as { text: string }).text = "stricat";
          } catch {
            // înghețat
          }
          return v;
        },
      },
    ]);
    const value = { text: "original" };
    applyFilter("storefront.tagline", value);
    expect(value).toEqual({ text: "original" });
  });

  it("valoarea de intrare nevalidă nu se «repară»: se întoarce cum e, fără să ruleze filtrele", () => {
    const fn = vi.fn((v: unknown) => v);
    installFilters([{ extension: "a", fn }]);
    const bad = { text: 3 } as unknown as { text: string };
    expect(applyFilter("storefront.tagline", bad)).toBe(bad);
    expect(fn).not.toHaveBeenCalled();
  });
});
