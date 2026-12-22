import { describe, expect, it } from "vitest";
import { matchTotpStep, totpCodeAt, totpStepAt, TOTP_PERIOD_SECONDS } from "./totp";

/** Vectorii din RFC 6238 (SHA-1), pe 6 cifre (ultimele 6 din cele 8 publicate). Momentele sunt intrări ale unei funcții pure. */
const SECRET = "12345678901234567890";
const VECTORS: ReadonlyArray<[seconds: number, code: string]> = [
  [59, "287082"],
  [1_111_111_109, "081804"],
  [1_111_111_111, "050471"],
  [1_234_567_890, "005924"],
  [2_000_000_000, "279037"],
];

describe("TOTP", () => {
  it("calculează codurile din RFC 6238, cu zerourile de la început", () => {
    for (const [seconds, code] of VECTORS) {
      expect(totpCodeAt(SECRET, totpStepAt(seconds * 1000))).toBe(code);
    }
  });

  it("găsește pasul unui cod în fereastra de ±1 și nu în afara ei", () => {
    const now = 1_111_111_111_000;
    const step = totpStepAt(now);
    for (const offset of [-1, 0, 1]) {
      expect(matchTotpStep(SECRET, totpCodeAt(SECRET, step + offset), now)).toBe(step + offset);
    }
    for (const offset of [-2, 2]) {
      expect(matchTotpStep(SECRET, totpCodeAt(SECRET, step + offset), now)).toBeNull();
    }
  });

  it("respinge un cod cu altă formă", () => {
    const now = 59_000;
    for (const code of ["", "28708", "2870821", "28708a", " 287082", "٢٨٧٠٨٢"]) {
      expect(matchTotpStep(SECRET, code, now)).toBeNull();
    }
  });

  it("pasul are 30 de secunde", () => {
    expect(TOTP_PERIOD_SECONDS).toBe(30);
    expect(totpStepAt(29_999)).toBe(0);
    expect(totpStepAt(30_000)).toBe(1);
  });
});
