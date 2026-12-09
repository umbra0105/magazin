import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { MARKETING_CONSENT_TEXT } from "@ecom/shared/marketing-constants";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { newsletterSettingsFrom } from "./newsletter-settings";
import { prepareNewsletterConfirmEmail, prepareNewsletterWelcomeEmail } from "./newsletter-prepare";
import { verifyConfirmToken, verifyNewsletterUnsubscribeToken } from "./newsletter-tokens";
import { issueWelcomeCoupon } from "./welcome-coupon";

/**
 * Datele emailurilor newsletterului se citesc în momentul TRIMITERII și se reverifică totul (Faza 17c): funcția, starea abonatului,
 * destinatarul, cuponul. Un email care nu mai are rost se omite. Jetoanele se emit aici și nu se păstrează nicăieri.
 */
const db = getDb();
const APP_KEY = Buffer.alloc(32, 3).toString("base64");
const APP_URL = "https://magazin.exemplu/";
const NOW = new Date(Date.now());

afterAll(async () => {
  await db.$disconnect();
});

const flag = async (tx: TestTx, enabled: boolean) => {
  await tx.featureFlag.upsert({
    where: { key: "newsletter" },
    create: { key: "newsletter", enabled },
    update: { enabled },
  });
};

async function subscriber(tx: TestTx, over: Record<string, unknown> = {}) {
  return tx.newsletterSubscriber.create({
    data: {
      email: `prep-${Math.random().toString(36).slice(2, 10)}@exemplu.test`,
      status: "pending",
      source: "footer",
      consentText: MARKETING_CONSENT_TEXT,
      consentAt: NOW,
      ...over,
    },
  });
}

const confirmedSubscriber = (tx: TestTx) =>
  subscriber(tx, { status: "confirmed", confirmedAt: NOW });

const input = (row: { id: string; email: string }, over: Record<string, unknown> = {}) => ({
  subscriberId: row.id,
  recipient: row.email,
  appKey: APP_KEY,
  appUrl: APP_URL,
  now: NOW,
  ...over,
});

describe("prepareNewsletterConfirmEmail", () => {
  it("abonat în așteptare, funcție pornită: gata, cu un link semnat care expiră după zilele din setare", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await flag(tx, true);
      await tx.setting.upsert({
        where: { key: "newsletter.confirmationDays" },
        create: { key: "newsletter.confirmationDays", group: "newsletter", value: 5 },
        update: { value: 5 },
      });
      const row = await subscriber(tx);
      const prepared = await prepareNewsletterConfirmEmail(tx, input(row));
      expect(prepared.kind).toBe("ready");
      if (prepared.kind !== "ready") return;
      expect(prepared.to).toBe(row.email);
      expect(prepared.vars.zile).toBe("5");
      expect(prepared.vars.link.startsWith("https://magazin.exemplu/confirmare-newsletter/")).toBe(
        true,
      );
      const token = prepared.vars.link.split("/").pop();
      expect(verifyConfirmToken(APP_KEY, token, NOW)).toMatchObject({
        ok: true,
        subscriberId: row.id,
      });
      const later = new Date(NOW.getTime() + 6 * 86_400_000);
      expect(verifyConfirmToken(APP_KEY, token, later)).toEqual({ ok: false, reason: "expired" });
      // emailul de confirmare nu are antete de dezabonare (nu e mesaj de marketing)
      expect("headers" in prepared).toBe(false);
    });
  });

  it.each([
    ["flag oprit", "flagoff"],
    ["abonat dispărut", "missing"],
    ["deja confirmat", "confirmed"],
    ["dezabonat", "unsubscribed"],
    ["destinatar schimbat", "recipient"],
  ])("%s: se omite", async (_name, scenario) => {
    await inRolledBackTransaction(db, async (tx) => {
      await flag(tx, scenario !== "flagoff");
      const row =
        scenario === "confirmed"
          ? await confirmedSubscriber(tx)
          : scenario === "unsubscribed"
            ? await subscriber(tx, { status: "unsubscribed", unsubscribedAt: NOW })
            : await subscriber(tx);
      const args =
        scenario === "missing"
          ? input({ id: "nu-exista", email: row.email })
          : scenario === "recipient"
            ? input(row, { recipient: "altcineva@exemplu.test" })
            : input(row);
      expect((await prepareNewsletterConfirmEmail(tx, args)).kind).toBe("skip");
    });
  });
});

describe("prepareNewsletterWelcomeEmail", () => {
  async function withCoupon(tx: TestTx) {
    const row = await confirmedSubscriber(tx);
    await issueWelcomeCoupon(tx, row, newsletterSettingsFrom(new Map(), true), NOW);
    const link = await tx.newsletterWelcomeCoupon.findUniqueOrThrow({
      where: { subscriberId: row.id },
      include: { discount: true },
    });
    return { row, discount: link.discount };
  }

  it("abonat confirmat cu cupon valabil: gata, cu codul din baza de date, reducerea, termenul și linkurile de dezabonare", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await flag(tx, true);
      const { row, discount } = await withCoupon(tx);
      const prepared = await prepareNewsletterWelcomeEmail(tx, input(row));
      expect(prepared.kind).toBe("ready");
      if (prepared.kind !== "ready") return;
      expect(prepared.to).toBe(row.email);
      expect(prepared.code).toBe(discount.code);
      expect(prepared.percentBps).toBe(1_000);
      expect(prepared.minSubtotalMinor).toBeNull();
      expect(prepared.endsAt.getTime()).toBe(discount.endsAt!.getTime());
      const token = prepared.unsubscribeLink.split("/").pop();
      expect(
        prepared.unsubscribeLink.startsWith("https://magazin.exemplu/dezabonare-newsletter/"),
      ).toBe(true);
      expect(verifyNewsletterUnsubscribeToken(APP_KEY, token)).toEqual({
        ok: true,
        subscriberId: row.id,
      });
      expect(prepared.headers["List-Unsubscribe"]).toBe(
        `<https://magazin.exemplu/api/dezabonare-newsletter/${token}>`,
      );
      expect(prepared.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    });
  });

  it.each([
    ["flag oprit", "flagoff"],
    ["abonat în așteptare", "pending"],
    ["abonat dezabonat", "unsubscribed"],
    ["fără cupon", "nocoupon"],
    ["cupon oprit", "inactive"],
    ["cupon expirat", "expired"],
    ["destinatar schimbat", "recipient"],
  ])("%s: se omite", async (_name, scenario) => {
    await inRolledBackTransaction(db, async (tx) => {
      await flag(tx, scenario !== "flagoff");
      const { row, discount } = await withCoupon(tx);
      let args = input(row);
      if (scenario === "pending") {
        await tx.newsletterSubscriber.update({
          where: { id: row.id },
          data: { status: "pending" },
        });
      } else if (scenario === "unsubscribed") {
        await tx.newsletterSubscriber.update({
          where: { id: row.id },
          data: { status: "unsubscribed", unsubscribedAt: NOW },
        });
      } else if (scenario === "nocoupon") {
        await tx.newsletterWelcomeCoupon.deleteMany({ where: { subscriberId: row.id } });
      } else if (scenario === "inactive") {
        await tx.discount.update({ where: { id: discount.id }, data: { isActive: false } });
      } else if (scenario === "expired") {
        args = input(row, { now: new Date(NOW.getTime() + 40 * 86_400_000) });
      } else if (scenario === "recipient") {
        args = input(row, { recipient: "altcineva@exemplu.test" });
      }
      expect((await prepareNewsletterWelcomeEmail(tx, args)).kind).toBe("skip");
    });
  });
});
