import { describe, expect, it } from "vitest";
import { one, parsePeriodParams, periodSearch } from "./report-params";

/**
 * Parametrii de perioadă din adresa unui raport: aceeași funcție ca la export. Ceasul e injectat; datele sunt intrări explicite.
 */
const TZ = "Europe/Bucharest";
const NOW = new Date("2030-06-19T12:30:00.000Z");

describe("perioada din adresă", () => {
  it("fără parametri: ultimele 30 de zile", () => {
    const parsed = parsePeriodParams({}, TZ, NOW);
    expect(parsed.preset).toBe("last30");
    expect(parsed.period?.days).toBe(30);
    expect(parsed.error).toBeNull();
  });

  it("o presetare cunoscută; una necunoscută cade pe implicit", () => {
    expect(parsePeriodParams({ perioada: "lastMonth" }, TZ, NOW).period?.firstDay).toBe(
      "2030-05-01",
    );
    expect(parsePeriodParams({ perioada: "oricare" }, TZ, NOW).preset).toBe("last30");
  });

  it("interval liber valid; valorile rămân în formular", () => {
    const parsed = parsePeriodParams({ de: "2030-06-01", pana: "2030-06-10" }, TZ, NOW);
    expect([parsed.period?.days, parsed.from, parsed.to, parsed.preset]).toEqual([
      10,
      "2030-06-01",
      "2030-06-10",
      null,
    ]);
  });

  it("interval greșit: eroare, fără perioadă, cu ce a tastat utilizatorul", () => {
    const invalid = parsePeriodParams({ de: "2030-02-30", pana: "2030-03-01" }, TZ, NOW);
    expect([invalid.period, invalid.error, invalid.from]).toEqual([null, "invalid", "2030-02-30"]);
    const reversed = parsePeriodParams({ de: "2030-03-02", pana: "2030-03-01" }, TZ, NOW);
    expect(reversed.error).toBe("invalid");
    const long = parsePeriodParams({ de: "2020-01-01", pana: "2030-01-01" }, TZ, NOW);
    expect(long.error).toBe("tooLong");
    expect(parsePeriodParams({ de: "2030-03-01" }, TZ, NOW).error).toBe("invalid");
  });

  it("parametrii repetați în adresă: se ia primul", () => {
    expect(one(["a", "b"])).toBe("a");
    expect(parsePeriodParams({ perioada: ["today", "last7"] }, TZ, NOW).preset).toBe("today");
  });

  it("legătura păstrează presetarea sau intervalul", () => {
    expect(periodSearch(parsePeriodParams({ perioada: "last7" }, TZ, NOW)).toString()).toBe(
      "perioada=last7",
    );
    expect(
      periodSearch(parsePeriodParams({ de: "2030-06-01", pana: "2030-06-10" }, TZ, NOW)).toString(),
    ).toBe("de=2030-06-01&pana=2030-06-10");
  });
});
