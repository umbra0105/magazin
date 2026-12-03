import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { checkContactToken, issueContactToken } from "./contact-token";

/** Jetonul de timp al formularului de contact (Faza 16c): semnat cu secretul aplicației, cu data emiterii. */
const KEY = randomBytes(32).toString("base64");
const ISSUED = new Date("2030-03-10T12:00:00.000Z");
const after = (ms: number) => new Date(ISSUED.getTime() + ms);
const LIMITS = { minSeconds: 3, maxAgeMinutes: 60 };
const check = (token: string | undefined, now: Date, key = KEY) =>
  checkContactToken(key, token, now, LIMITS);

describe("jetonul formularului de contact", () => {
  const token = issueContactToken(KEY, ISSUED);

  it("e bun între timpul minim și vârsta maximă, cu capetele incluse", () => {
    expect(check(token, after(3_000))).toBe("ok");
    expect(check(token, after(60 * 60_000))).toBe("ok");
  });

  it("prea repede sau prea vechi", () => {
    expect(check(token, after(0))).toBe("too_fast");
    expect(check(token, after(2_999))).toBe("too_fast");
    expect(check(token, after(60 * 60_000 + 1))).toBe("too_old");
  });

  it("lipsă", () => {
    expect(check(undefined, after(10_000))).toBe("missing");
    expect(check("", after(10_000))).toBe("missing");
  });

  it("nesemnat, alterat, semnat cu altă cheie sau din viitor: invalid", () => {
    const [issued, signature] = token.split(".") as [string, string];
    const older = (Number.parseInt(issued, 36) - 60_000).toString(36);
    for (const bad of [
      issued,
      `${issued}.`,
      `${older}.${signature}`,
      `${issued}.${signature.slice(1)}x`,
      `${token}.x`,
      "abc",
      "..",
    ]) {
      expect(check(bad, after(10_000)), bad).toBe("invalid");
    }
    expect(check(token, after(10_000), randomBytes(32).toString("base64"))).toBe("invalid");
    expect(check(token, after(-1))).toBe("invalid");
  });
});
