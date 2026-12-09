import { describe, expect, it } from "vitest";
import { issueUnsubscribeToken, verifyUnsubscribeToken } from "./review-unsubscribe";

/** Jetonul de dezabonare e semnat, expiră, nu poate fi falsificat și nu conține emailul (Faza 17b). Ceas injectat. */
/** APP_KEY de test: 32 de octeți codați base64, ca în aplicație. */
const KEY = Buffer.alloc(32, 1).toString("base64");
const OTHER_KEY = Buffer.alloc(32, 2).toString("base64");
const NOW = new Date("2030-06-15T12:00:00.000Z");
const inDays = (days: number) => new Date(NOW.getTime() + days * 86_400_000);
const REQUEST = "cmreqabcdef0123456789xyz";

describe("jetonul de dezabonare", () => {
  const token = issueUnsubscribeToken(KEY, REQUEST, inDays(180));

  it("un jeton valid se verifică și dă identificatorul cererii", () => {
    expect(verifyUnsubscribeToken(KEY, token, NOW)).toEqual({ ok: true, requestId: REQUEST });
  });

  it("nu conține emailul, numele sau altceva decât identificatorul cererii, expirarea și semnătura", () => {
    expect(token.split(".")).toHaveLength(3);
    expect(token.startsWith(`${REQUEST}.`)).toBe(true);
    expect(token).not.toMatch(/@/);
  });

  it("expirat: refuzat, cu motivul «expirat»", () => {
    expect(verifyUnsubscribeToken(KEY, token, inDays(181))).toEqual({
      ok: false,
      reason: "expired",
    });
    expect(verifyUnsubscribeToken(KEY, token, inDays(179))).toMatchObject({ ok: true });
  });

  it("alterat în orice parte: refuzat", () => {
    const [id, exp, sig] = token.split(".") as [string, string, string];
    const longer = (Number.parseInt(exp, 36) + 1).toString(36);
    for (const forged of [
      `${id}x.${exp}.${sig}`, // alt id, aceeași semnătură
      `${id}.${longer}.${sig}`, // expirare prelungită
      `${id}.${exp}.${sig.slice(0, -1)}${sig.endsWith("A") ? "B" : "A"}`, // semnătură schimbată
      `${id}.${exp}.`,
      `${id}.${exp}`,
      `.${exp}.${sig}`,
      `${token}.extra`,
    ]) {
      expect(verifyUnsubscribeToken(KEY, forged, NOW), forged).toEqual({
        ok: false,
        reason: "invalid",
      });
    }
  });

  it("cu altă cheie a aplicației: refuzat (nu se poate forma fără cheie)", () => {
    expect(verifyUnsubscribeToken(OTHER_KEY, token, NOW)).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("lipsă, gol sau prea lung: refuzat", () => {
    for (const bad of [undefined, "", "a".repeat(500), "a.b", "...", "../../x.1.y"]) {
      expect(verifyUnsubscribeToken(KEY, bad, NOW), String(bad)).toEqual({
        ok: false,
        reason: "invalid",
      });
    }
  });

  it("două cereri diferite dau jetoane diferite, iar fiecare e legat de cererea lui", () => {
    const other = issueUnsubscribeToken(KEY, "cmother0123456789abcdefg", inDays(180));
    expect(other).not.toBe(token);
    expect(verifyUnsubscribeToken(KEY, other, NOW)).toMatchObject({
      requestId: "cmother0123456789abcdefg",
    });
  });
});
