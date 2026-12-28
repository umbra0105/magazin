import { describe, expect, it } from "vitest";
import { formatShortWhen } from "./format-date";

const TZ = "Europe/Bucharest";
// ceas injectat: toate datele pleacă din el
const NOW = new Date("2026-06-15T09:00:00Z");
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);
const when = (date: Date) =>
  formatShortWhen(date, NOW, { locale: "ro-RO", timeZone: TZ, today: "azi", yesterday: "ieri" });

describe("data scurtă din rândurile de telefon", () => {
  it("azi și ieri se spun pe nume, după fusul magazinului", () => {
    expect(when(ago(1))).toBe("azi 11:00");
    expect(when(ago(24))).toBe("ieri 12:00");
    // 21:30 UTC din ajun = 00:30 local, deja ziua de azi
    expect(when(new Date("2026-06-14T21:30:00Z"))).toBe("azi 00:30");
  });

  it("mai vechi: ziua și luna; din alt an, și anul", () => {
    expect(when(ago(72))).toMatch(/^12 iun\.? 12:00$/);
    expect(when(ago(24 * 400))).toMatch(/2025/);
  });
});
