import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { MARKETING_CONSENT_TEXT } from "@ecom/shared/marketing-constants";
import { setMarketingConsent } from "../account/profile";
import { anonymizeAccount } from "../account/account-delete";
import { buildAccountExport } from "../account/account-export";
import { createCustomer } from "../test-utils/review-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { buildMarketingExport } from "./marketing-privacy";
import { newsletterSettingsFrom } from "./newsletter-settings";
import { issueWelcomeCoupon } from "./welcome-coupon";

/**
 * Faza 17c, datele personale: exportul contului include abonarea și mementourile; ștergerea contului șterge abonatul (și rândul
 * unui oaspete cu aceeași adresă) și mementourile, în aceeași tranzacție cu anonimizarea, fără să lase adresa de email într-un
 * rând rămas. Totul în tranzacție anulată; ceas injectat.
 */
const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});
const NOW = new Date(Date.now());
const account = (c: { id: string; email: string }) => ({
  id: c.id,
  email: c.email,
  emailVerified: true,
  anonymizedAt: null,
});

async function withMarketing(tx: TestTx) {
  const customer = await createCustomer(tx);
  await setMarketingConsent(tx, customer.id, true, new Date(NOW.getTime() - 5 * 86_400_000));
  await tx.abandonedCartReminder.create({
    data: {
      cartId: "cos-sters-sau-nu",
      userId: customer.id,
      step: 1,
      episodeAt: new Date(NOW.getTime() - 4 * 86_400_000),
      status: "sent",
      sentAt: new Date(NOW.getTime() - 4 * 86_400_000 + 3_600_000),
    },
  });
  await tx.abandonedCartReminder.create({
    data: {
      cartId: "cos-sters-sau-nu",
      userId: customer.id,
      step: 2,
      episodeAt: new Date(NOW.getTime() - 4 * 86_400_000),
      status: "skipped",
      skipReason: "order_placed",
    },
  });
  return customer;
}

describe("exportul datelor: abonarea și mementourile", () => {
  it("conține starea abonării, sursa, textul și momentele acordului și mementourile (pas, stare, momente), fără email, fără id-uri, fără coș", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const customer = await withMarketing(tx);
      const exported = await buildMarketingExport(tx, customer.id);
      expect(exported?.newsletter).toMatchObject({
        status: "confirmed",
        source: "account",
        consentText: MARKETING_CONSENT_TEXT,
      });
      expect(exported?.abandonedCartReminders.map((r) => [r.step, r.status])).toEqual([
        [1, "sent"],
        [2, "skipped"],
      ]);
      const json = JSON.stringify(exported);
      expect(json).not.toContain(customer.email);
      expect(json).not.toContain(customer.id);
      expect(json).not.toContain("cos-sters-sau-nu");
    });
  });

  it("fără abonare și fără mementouri: nimic de arătat", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const customer = await createCustomer(tx);
      expect(await buildMarketingExport(tx, customer.id)).toBeNull();
    });
  });

  it("exportul contului întreg le include", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const customer = await withMarketing(tx);
      const exported = await buildAccountExport(tx, account(customer), NOW);
      expect(exported).toHaveProperty("marketing.newsletter.status", "confirmed");
      expect(exported).toHaveProperty("marketing.abandonedCartReminders");
    });
  });
});

describe("ștergerea contului: abonarea și mementourile dispar în aceeași tranzacție", () => {
  it("șterge abonatul cu contul, legătura cuponului, mementourile și rândul unui oaspete cu aceeași adresă; nu rămâne adresa nicăieri", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const customer = await withMarketing(tx);
      const subscriber = await tx.newsletterSubscriber.findUniqueOrThrow({
        where: { userId: customer.id },
      });
      await issueWelcomeCoupon(tx, subscriber, newsletterSettingsFrom(new Map(), true), NOW);
      const link = await tx.newsletterWelcomeCoupon.findUniqueOrThrow({
        where: { subscriberId: subscriber.id },
      });
      const other = await createCustomer(tx);
      await setMarketingConsent(tx, other.id, true, NOW);
      await anonymizeAccount(tx, account(customer), NOW);
      expect(await tx.newsletterSubscriber.count({ where: { userId: customer.id } })).toBe(0);
      expect(await tx.newsletterSubscriber.count({ where: { email: customer.email } })).toBe(0);
      expect(
        await tx.newsletterWelcomeCoupon.count({ where: { subscriberId: subscriber.id } }),
      ).toBe(0);
      expect(await tx.abandonedCartReminder.count({ where: { userId: customer.id } })).toBe(0);
      // cuponul rămas fără stăpân se oprește (nu mai poate fi folosit de nimeni)
      expect(
        (await tx.discount.findUniqueOrThrow({ where: { id: link.discountId } })).isActive,
      ).toBe(false);
      // alt client neatins
      expect(await tx.newsletterSubscriber.count({ where: { userId: other.id } })).toBe(1);
    });
  });

  it("un oaspete abonat cu aceeași adresă e șters odată cu contul", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const customer = await createCustomer(tx);
      await tx.newsletterSubscriber.create({
        data: {
          email: customer.email,
          status: "confirmed",
          source: "footer",
          consentText: "t",
          consentAt: NOW,
          confirmedAt: NOW,
        },
      });
      await anonymizeAccount(tx, account(customer), NOW);
      expect(await tx.newsletterSubscriber.count({ where: { email: customer.email } })).toBe(0);
    });
  });

  it("ștergerea repetată rămâne idempotentă", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const customer = await withMarketing(tx);
      await anonymizeAccount(tx, account(customer), NOW);
      await expect(anonymizeAccount(tx, account(customer), NOW)).resolves.toBeDefined();
    });
  });
});
