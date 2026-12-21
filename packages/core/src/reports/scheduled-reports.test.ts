import { describe, expect, it } from "vitest";
import { lastCompletePeriod, lateEventKey, salesEventKey } from "./scheduled-reports";

/**
 * Perioadele rapoartelor programate (Faza 20a): ultima perioadă ÎNCHEIATĂ în ziua LOCALĂ a magazinului. Săptămâna e luni–duminică;
 * luna e luna calendaristică încheiată. Funcții pure, cu momentul dat explicit.
 */
const TZ = "Europe/Bucharest";

describe("ultima săptămână încheiată (luni–duminică)", () => {
  it("într-o zi de mijloc: săptămâna dinainte", () => {
    // miercuri 2030-06-19 → luni 10 – duminică 16 iunie
    const p = lastCompletePeriod("weekly", new Date("2030-06-19T09:00:00.000Z"), TZ);
    expect([p.firstDay, p.lastDay, p.days]).toEqual(["2030-06-10", "2030-06-16", 7]);
  });

  it("luni dimineața: săptămâna care tocmai s-a încheiat; duminică seara: încă cea dinainte", () => {
    const monday = lastCompletePeriod("weekly", new Date("2030-06-17T06:00:00.000Z"), TZ);
    expect(monday.firstDay).toBe("2030-06-10");
    const sunday = lastCompletePeriod("weekly", new Date("2030-06-16T20:00:00.000Z"), TZ);
    expect(sunday.firstDay).toBe("2030-06-03");
    expect(sunday.lastDay).toBe("2030-06-09");
  });

  it("peste schimbarea de an: luni 6 ianuarie 2031 → 30 decembrie 2030 – 5 ianuarie 2031", () => {
    const p = lastCompletePeriod("weekly", new Date("2031-01-06T08:00:00.000Z"), TZ);
    expect([p.firstDay, p.lastDay, p.days]).toEqual(["2030-12-30", "2031-01-05", 7]);
  });

  it("fusul magazinului: duminică 23:30 UTC e deja luni 02:30 la București", () => {
    const p = lastCompletePeriod("weekly", new Date("2030-06-16T23:30:00.000Z"), TZ);
    expect(p.firstDay).toBe("2030-06-10");
    expect(lastCompletePeriod("weekly", new Date("2030-06-16T23:30:00.000Z"), "UTC").firstDay).toBe(
      "2030-06-03",
    );
  });
});

describe("ultima lună încheiată", () => {
  it.each([
    ["2030-03-10T10:00:00Z", "2030-02-01", "2030-02-28", 28],
    ["2032-03-10T10:00:00Z", "2032-02-01", "2032-02-29", 29],
    ["2030-05-10T10:00:00Z", "2030-04-01", "2030-04-30", 30],
    ["2030-04-10T10:00:00Z", "2030-03-01", "2030-03-31", 31],
    ["2030-01-02T10:00:00Z", "2029-12-01", "2029-12-31", 31],
  ])("%s → %s … %s (%i zile)", (now, first, last, days) => {
    const p = lastCompletePeriod("monthly", new Date(now), TZ);
    expect([p.firstDay, p.lastDay, p.days]).toEqual([first, last, days]);
  });

  it("fusul: 30 iunie 21:30 UTC e deja 1 iulie la București, deci luna încheiată e iunie", () => {
    const now = new Date("2030-06-30T21:30:00.000Z");
    expect(lastCompletePeriod("monthly", now, TZ).firstDay).toBe("2030-06-01");
    expect(lastCompletePeriod("monthly", now, "UTC").firstDay).toBe("2030-05-01");
  });
});

describe("cheile de deduplicare: pe raport și perioadă", () => {
  it("aceeași perioadă → aceeași cheie, altă perioadă sau altă frecvență → alta", () => {
    const week = lastCompletePeriod("weekly", new Date("2030-06-19T09:00:00.000Z"), TZ);
    const sameWeek = lastCompletePeriod("weekly", new Date("2030-06-21T15:00:00.000Z"), TZ);
    const nextWeek = lastCompletePeriod("weekly", new Date("2030-06-26T09:00:00.000Z"), TZ);
    expect(salesEventKey("weekly", week)).toBe("report-sales:weekly:2030-06-10_2030-06-16");
    expect(salesEventKey("weekly", sameWeek)).toBe(salesEventKey("weekly", week));
    expect(salesEventKey("weekly", nextWeek)).not.toBe(salesEventKey("weekly", week));
    expect(salesEventKey("monthly", week)).not.toBe(salesEventKey("weekly", week));
  });

  it("colete întârziate: o cheie pe zi locală", () => {
    expect(lateEventKey(new Date("2030-06-19T09:00:00.000Z"), TZ)).toBe("report-late:2030-06-19");
    expect(lateEventKey(new Date("2030-06-18T21:30:00.000Z"), TZ)).toBe("report-late:2030-06-19");
    expect(lateEventKey(new Date("2030-06-18T21:30:00.000Z"), "UTC")).toBe(
      "report-late:2030-06-18",
    );
  });
});
