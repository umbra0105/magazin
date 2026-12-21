import { describe, expect, it } from "vitest";
import {
  MAX_REPORT_DAYS,
  addCalendarDays,
  averageOrderMinor,
  formatVariationTenths,
  previousPeriod,
  resolveReportPeriod,
  variationTenths,
} from "./period";

/**
 * Perioadele rapoartelor (Faza 20a): ziua e ziua LOCALĂ a magazinului, intervalul e [de la, până la) în UTC, perioada anterioară
 * are aceeași durată imediat înainte, variația e în zecimi de procent (întreg), iar valoarea medie se rotunjește la ban cu o
 * împărțire întreagă. Ceasul e injectat; datele sunt intrări explicite ale unor funcții pure.
 */
const TZ = "Europe/Bucharest";
// miercuri 2030-06-19, 15:30 la București (UTC+3)
const NOW = new Date("2030-06-19T12:30:00.000Z");

describe("presetările", () => {
  it("azi: de la miezul nopții locale până la miezul nopții următoare", () => {
    const p = resolveReportPeriod({ preset: "today" }, TZ, NOW);
    expect(p.firstDay).toBe("2030-06-19");
    expect(p.lastDay).toBe("2030-06-19");
    expect(p.days).toBe(1);
    expect(p.from).toEqual(new Date("2030-06-18T21:00:00.000Z"));
    expect(p.to).toEqual(new Date("2030-06-19T21:00:00.000Z"));
  });

  it("ieri", () => {
    const p = resolveReportPeriod({ preset: "yesterday" }, TZ, NOW);
    expect([p.firstDay, p.lastDay, p.days]).toEqual(["2030-06-18", "2030-06-18", 1]);
  });

  it("ultimele 7 și 30 de zile: includ ziua de azi", () => {
    const week = resolveReportPeriod({ preset: "last7" }, TZ, NOW);
    expect([week.firstDay, week.lastDay, week.days]).toEqual(["2030-06-13", "2030-06-19", 7]);
    const month = resolveReportPeriod({ preset: "last30" }, TZ, NOW);
    expect([month.firstDay, month.lastDay, month.days]).toEqual(["2030-05-21", "2030-06-19", 30]);
  });

  it("luna aceasta (până azi) și luna trecută (întreagă)", () => {
    const thisMonth = resolveReportPeriod({ preset: "thisMonth" }, TZ, NOW);
    expect([thisMonth.firstDay, thisMonth.lastDay, thisMonth.days]).toEqual([
      "2030-06-01",
      "2030-06-19",
      19,
    ]);
    const lastMonth = resolveReportPeriod({ preset: "lastMonth" }, TZ, NOW);
    expect([lastMonth.firstDay, lastMonth.lastDay, lastMonth.days]).toEqual([
      "2030-05-01",
      "2030-05-31",
      31,
    ]);
  });

  it("luna trecută din ianuarie e decembrie anul trecut; februarie are 28 sau 29 de zile", () => {
    const jan = resolveReportPeriod({ preset: "lastMonth" }, TZ, new Date("2030-01-10T10:00:00Z"));
    expect([jan.firstDay, jan.lastDay, jan.days]).toEqual(["2029-12-01", "2029-12-31", 31]);
    const mar = resolveReportPeriod({ preset: "lastMonth" }, TZ, new Date("2030-03-10T10:00:00Z"));
    expect(mar.days).toBe(28);
    const leap = resolveReportPeriod({ preset: "lastMonth" }, TZ, new Date("2032-03-10T10:00:00Z"));
    expect(leap.days).toBe(29);
  });

  it("fusul magazinului: la 00:30 ora locală e deja «azi», chiar dacă în UTC e încă ziua precedentă", () => {
    const justAfterMidnightLocal = new Date("2030-06-18T21:30:00.000Z"); // 19 iunie, 00:30 la București
    expect(resolveReportPeriod({ preset: "today" }, TZ, justAfterMidnightLocal).firstDay).toBe(
      "2030-06-19",
    );
    expect(resolveReportPeriod({ preset: "today" }, "UTC", justAfterMidnightLocal).firstDay).toBe(
      "2030-06-18",
    );
  });
});

describe("intervalul liber", () => {
  it("zile calendaristice incluse la ambele capete", () => {
    const p = resolveReportPeriod({ from: "2030-06-01", to: "2030-06-10" }, TZ, NOW);
    expect([p.firstDay, p.lastDay, p.days]).toEqual(["2030-06-01", "2030-06-10", 10]);
    expect(p.from).toEqual(new Date("2030-05-31T21:00:00.000Z"));
    expect(p.to).toEqual(new Date("2030-06-10T21:00:00.000Z"));
  });

  it("o singură zi", () => {
    expect(resolveReportPeriod({ from: "2030-06-01", to: "2030-06-01" }, TZ, NOW).days).toBe(1);
  });

  it("schimbarea orei: ziua de 31 martie are 23 de ore, ziua de 27 octombrie are 25", () => {
    const march = resolveReportPeriod({ from: "2030-03-31", to: "2030-03-31" }, TZ, NOW);
    expect(march.to.getTime() - march.from.getTime()).toBe(23 * 3_600_000);
    const october = resolveReportPeriod({ from: "2030-10-27", to: "2030-10-27" }, TZ, NOW);
    expect(october.to.getTime() - october.from.getTime()).toBe(25 * 3_600_000);
  });

  it("cel mult 400 de zile: 400 trece, 401 are mesaj clar", () => {
    expect(MAX_REPORT_DAYS).toBe(400);
    const ok = resolveReportPeriod({ from: "2029-05-17", to: "2030-06-20" }, TZ, NOW);
    expect(ok.days).toBe(400);
    expect(() => resolveReportPeriod({ from: "2029-05-16", to: "2030-06-20" }, TZ, NOW)).toThrow(
      /400/,
    );
    try {
      resolveReportPeriod({ from: "2020-01-01", to: "2030-01-01" }, TZ, NOW);
      expect.unreachable();
    } catch (error) {
      expect((error as { code?: string }).code).toBe("REPORT_PERIOD_TOO_LONG");
    }
  });

  it("date invalide, inexistente sau în ordine inversă", () => {
    for (const bad of [
      { from: "2030-02-30", to: "2030-03-01" },
      { from: "nu-e-data", to: "2030-03-01" },
      { from: "2030-03-02", to: "2030-03-01" },
      { from: "", to: "" },
    ]) {
      expect(() => resolveReportPeriod(bad, TZ, NOW)).toThrow();
      try {
        resolveReportPeriod(bad, TZ, NOW);
      } catch (error) {
        expect((error as { code?: string }).code).toBe("REPORT_PERIOD_INVALID");
      }
    }
  });
});

describe("perioada anterioară", () => {
  it("aceeași durată, imediat înainte", () => {
    const p = resolveReportPeriod({ from: "2030-06-10", to: "2030-06-19" }, TZ, NOW);
    const prev = previousPeriod(p, TZ);
    expect([prev.firstDay, prev.lastDay, prev.days]).toEqual(["2030-05-31", "2030-06-09", 10]);
    expect(prev.to).toEqual(p.from);
  });

  it("luna aceasta față de zilele dinaintea ei, nu față de luna întreagă trecută", () => {
    const p = resolveReportPeriod({ preset: "thisMonth" }, TZ, NOW);
    const prev = previousPeriod(p, TZ);
    expect([prev.firstDay, prev.lastDay, prev.days]).toEqual(["2030-05-13", "2030-05-31", 19]);
  });

  it("o singură zi → ziua dinainte", () => {
    const prev = previousPeriod(resolveReportPeriod({ preset: "today" }, TZ, NOW), TZ);
    expect(prev.firstDay).toBe("2030-06-18");
  });
});

describe("calendar", () => {
  it("adaugă zile calendaristice peste luni, ani și 29 februarie", () => {
    expect(addCalendarDays("2030-06-30", 1)).toBe("2030-07-01");
    expect(addCalendarDays("2030-01-01", -1)).toBe("2029-12-31");
    expect(addCalendarDays("2032-02-28", 1)).toBe("2032-02-29");
    expect(addCalendarDays("2030-02-28", 1)).toBe("2030-03-01");
    expect(addCalendarDays("2030-06-19", 0)).toBe("2030-06-19");
  });
});

describe("variația față de perioada anterioară", () => {
  it("în zecimi de procent, cu rotunjire la zecime", () => {
    expect(variationTenths(1125, 1000)).toBe(125); // +12,5%
    expect(variationTenths(900, 1000)).toBe(-100); // −10,0%
    expect(variationTenths(1000, 1000)).toBe(0);
    expect(variationTenths(1001, 3)).toBe(332_667);
  });

  it("jumătățile se rotunjesc în sus (în valoare absolută)", () => {
    // 1/8 = 12,5% exact; 1/16 = 6,25% → 6,3% (jumătate în sus), −1/16 → −6,3%
    expect(variationTenths(17, 16)).toBe(63);
    expect(variationTenths(15, 16)).toBe(-63);
  });

  it("perioada anterioară 0: nu există variație (nu ∞ și nu 0%)", () => {
    expect(variationTenths(500, 0)).toBeNull();
    expect(variationTenths(0, 0)).toBeNull();
    expect(formatVariationTenths(null)).toBe("—");
  });

  it("de la o valoare la 0 e −100,0%", () => {
    expect(variationTenths(0, 500)).toBe(-1000);
  });

  it("textul: semn explicit, o zecimală, virgulă; zero fără semn", () => {
    expect(formatVariationTenths(125)).toBe("+12,5%");
    expect(formatVariationTenths(-100)).toBe("−10,0%");
    expect(formatVariationTenths(0)).toBe("0,0%");
    expect(formatVariationTenths(5)).toBe("+0,5%");
    expect(formatVariationTenths(-5)).toBe("−0,5%");
  });
});

describe("valoarea medie a comenzii", () => {
  it("împărțire întreagă cu rotunjire la cel mai apropiat ban, jumătățile în sus", () => {
    expect(averageOrderMinor(10_000, 4)).toBe(2500);
    expect(averageOrderMinor(10_001, 4)).toBe(2500); // 2500,25 → 2500
    expect(averageOrderMinor(10_002, 4)).toBe(2501); // 2500,5 → 2501 (în sus)
    expect(averageOrderMinor(10_003, 4)).toBe(2501); // 2500,75 → 2501
    expect(averageOrderMinor(1, 2)).toBe(1); // 0,5 → 1
    expect(averageOrderMinor(1, 3)).toBe(0); // 0,33 → 0
  });

  it("fără comenzi: nu există medie", () => {
    expect(averageOrderMinor(0, 0)).toBeNull();
    expect(averageOrderMinor(500, 0)).toBeNull();
  });

  it("sume mari nu pierd precizia", () => {
    expect(averageOrderMinor(9_007_199_254_740_990, 3)).toBe(3_002_399_751_580_330);
  });
});
