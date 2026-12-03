import { describe, expect, it } from "vitest";
import { formatStoreDateTime, parseStoreDateTime } from "./store-datetime";

/**
 * Datele bannerelor și ale articolelor programate se scriu în ora magazinului și se păstrează în UTC. Datele de aici sunt
 * intrări explicite ale unor funcții pure (fusuri orare și ora de vară), nu se compară cu ceasul real.
 */
const BUCHAREST = "Europe/Bucharest";
const iso = (text: string, zone = BUCHAREST) => parseStoreDateTime(text, zone)?.toISOString();

describe("ora magazinului → UTC", () => {
  it("iarna Bucureștiul e cu două ore înaintea UTC, vara cu trei", () => {
    expect(iso("05.12.2026 08:30")).toBe("2026-12-05T06:30:00.000Z");
    expect(iso("05.07.2026 08:30")).toBe("2026-07-05T05:30:00.000Z");
    expect(iso("  5.7.2026   8:05 ")).toBe("2026-07-05T05:05:00.000Z");
    expect(iso("05.07.2026 08:30", "UTC")).toBe("2026-07-05T08:30:00.000Z");
  });

  it("la trecerea la ora de vară, ora care nu există se mută înainte, iar vecinele rămân exacte", () => {
    expect(iso("29.03.2026 02:59")).toBe("2026-03-29T00:59:00.000Z");
    expect(iso("29.03.2026 04:00")).toBe("2026-03-29T01:00:00.000Z");
    expect(iso("29.03.2026 03:30")).toBe("2026-03-29T01:30:00.000Z");
  });

  it("la trecerea la ora de iarnă, ora repetată e prima apariție", () => {
    expect(iso("25.10.2026 03:30")).toBe("2026-10-25T00:30:00.000Z");
    expect(iso("25.10.2026 04:00")).toBe("2026-10-25T02:00:00.000Z");
  });

  it.each([
    "",
    "   ",
    "05.12.2026",
    "2026-12-05 08:00",
    "31.02.2026 10:00",
    "29.02.2027 10:00",
    "05.13.2026 10:00",
    "05.12.2026 24:00",
    "05.12.2026 10:60",
    "05.12.26 10:00",
    "05.12.2026 10:00 x",
  ])("refuză «%s»", (text) => {
    expect(parseStoreDateTime(text, BUCHAREST)).toBeNull();
  });

  it("afișarea e inversul citirii", () => {
    for (const text of ["05.12.2026 08:30", "05.07.2026 00:00", "31.12.2026 23:59"]) {
      expect(formatStoreDateTime(parseStoreDateTime(text, BUCHAREST) as Date, BUCHAREST)).toBe(
        text,
      );
    }
  });
});
