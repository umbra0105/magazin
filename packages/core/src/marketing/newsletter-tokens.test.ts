import { describe, expect, it } from "vitest";
import {
  issueConfirmToken,
  issueNewsletterUnsubscribeToken,
  verifyConfirmToken,
  verifyNewsletterUnsubscribeToken,
} from "./newsletter-tokens";

/**
 * Jetoanele newsletterului (Faza 17c): de confirmare (semnat, cu expirare, legat de decizia de consimțământ) și de dezabonare
 * (semnat, FĂRĂ expirare, funcționează oricând). Au scopuri distincte: unul nu se acceptă în locul celuilalt. Ceas injectat.
 */
const KEY = Buffer.alloc(32, 1).toString("base64");
const OTHER_KEY = Buffer.alloc(32, 2).toString("base64");
const NOW = new Date("2030-06-15T12:00:00.000Z");
const inDays = (days: number) => new Date(NOW.getTime() + days * 86_400_000);
const ID = "cmsubscriber0123456789xyz";
const CONSENT_AT = new Date("2030-06-14T09:30:00.000Z");

describe("jetonul de confirmare", () => {
  const token = issueConfirmToken(KEY, { subscriberId: ID, consentAt: CONSENT_AT }, inDays(7));

  it("un jeton valid se verifică și dă abonatul și momentul acordului", () => {
    expect(verifyConfirmToken(KEY, token, NOW)).toEqual({
      ok: true,
      subscriberId: ID,
      consentAt: CONSENT_AT,
    });
  });

  it("nu conține emailul; are patru părți: abonat, acord, expirare, semnătură", () => {
    expect(token.split(".")).toHaveLength(4);
    expect(token.startsWith(`${ID}.`)).toBe(true);
    expect(token).not.toMatch(/@/);
  });

  it("expirat: refuzat, cu motivul «expirat» (are termen)", () => {
    expect(verifyConfirmToken(KEY, token, inDays(8))).toEqual({ ok: false, reason: "expired" });
    expect(verifyConfirmToken(KEY, token, inDays(6))).toMatchObject({ ok: true });
  });

  it("alterat în orice parte: refuzat", () => {
    const [id, consent, exp, sig] = token.split(".") as [string, string, string, string];
    const longer = (Number.parseInt(exp, 36) + 1).toString(36);
    const otherConsent = (Number.parseInt(consent, 36) + 1).toString(36);
    for (const forged of [
      `${id}x.${consent}.${exp}.${sig}`,
      `${id}.${otherConsent}.${exp}.${sig}`,
      `${id}.${consent}.${longer}.${sig}`,
      `${id}.${consent}.${exp}.${sig.slice(0, -1)}${sig.endsWith("A") ? "B" : "A"}`,
      `${id}.${consent}.${exp}.`,
      `${id}.${consent}.${exp}`,
      `.${consent}.${exp}.${sig}`,
      `${token}.extra`,
    ]) {
      expect(verifyConfirmToken(KEY, forged, NOW), forged).toEqual({
        ok: false,
        reason: "invalid",
      });
    }
  });

  it("cu altă cheie a aplicației: refuzat", () => {
    expect(verifyConfirmToken(OTHER_KEY, token, NOW)).toEqual({ ok: false, reason: "invalid" });
  });

  it("lipsă, gol sau prea lung: refuzat", () => {
    for (const bad of [undefined, "", "a".repeat(500), "a.b.c", "....", "../../x.1.2.y"]) {
      expect(verifyConfirmToken(KEY, bad, NOW), String(bad)).toEqual({
        ok: false,
        reason: "invalid",
      });
    }
  });

  it("un jeton de dezabonare NU e acceptat ca jeton de confirmare (scopuri distincte)", () => {
    const unsubscribe = issueNewsletterUnsubscribeToken(KEY, ID);
    expect(verifyConfirmToken(KEY, unsubscribe, NOW)).toEqual({ ok: false, reason: "invalid" });
    // nici un jeton de confirmare recompus cu semnătura celui de dezabonare
    const [, , , confirmSignature] = token.split(".");
    const [, unsubscribeSignature] = unsubscribe.split(".");
    expect(confirmSignature).not.toBe(unsubscribeSignature);
    const [, consent, exp] = token.split(".") as [string, string, string];
    expect(verifyConfirmToken(KEY, `${ID}.${consent}.${exp}.${unsubscribeSignature}`, NOW)).toEqual(
      { ok: false, reason: "invalid" },
    );
  });
});

describe("jetonul de dezabonare", () => {
  const token = issueNewsletterUnsubscribeToken(KEY, ID);

  it("un jeton valid se verifică și dă abonatul", () => {
    expect(verifyNewsletterUnsubscribeToken(KEY, token)).toEqual({ ok: true, subscriberId: ID });
  });

  it("nu conține emailul și nu are expirare: două părți, abonat și semnătură", () => {
    expect(token.split(".")).toHaveLength(2);
    expect(token).not.toMatch(/@/);
  });

  it("e determinist (același abonat, același link) și diferă de la un abonat la altul", () => {
    expect(issueNewsletterUnsubscribeToken(KEY, ID)).toBe(token);
    expect(issueNewsletterUnsubscribeToken(KEY, `${ID}2`)).not.toBe(token);
  });

  it("alterat în orice parte: refuzat", () => {
    const [id, sig] = token.split(".") as [string, string];
    for (const forged of [
      `${id}x.${sig}`,
      `${id}.${sig.slice(0, -1)}${sig.endsWith("A") ? "B" : "A"}`,
      `${id}.`,
      `.${sig}`,
      `${token}.extra`,
    ]) {
      expect(verifyNewsletterUnsubscribeToken(KEY, forged), forged).toEqual({
        ok: false,
        reason: "invalid",
      });
    }
  });

  it("cu altă cheie a aplicației: refuzat", () => {
    expect(verifyNewsletterUnsubscribeToken(OTHER_KEY, token)).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("lipsă, gol sau prea lung: refuzat", () => {
    for (const bad of [undefined, "", "a".repeat(500), "a", "..", "../../x.y"]) {
      expect(verifyNewsletterUnsubscribeToken(KEY, bad), String(bad)).toEqual({
        ok: false,
        reason: "invalid",
      });
    }
  });

  it("un jeton de confirmare NU e acceptat ca jeton de dezabonare (scopuri distincte)", () => {
    const confirm = issueConfirmToken(KEY, { subscriberId: ID, consentAt: CONSENT_AT }, inDays(7));
    expect(verifyNewsletterUnsubscribeToken(KEY, confirm)).toEqual({
      ok: false,
      reason: "invalid",
    });
    const [, , , confirmSignature] = confirm.split(".");
    expect(verifyNewsletterUnsubscribeToken(KEY, `${ID}.${confirmSignature}`)).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("jetonul de dezabonare al newsletterului nu se potrivește cu cel al cererilor de recenzie", async () => {
    const { verifyUnsubscribeToken } = await import("../reviews/review-unsubscribe");
    expect(verifyUnsubscribeToken(KEY, token, NOW)).toEqual({ ok: false, reason: "invalid" });
  });
});
