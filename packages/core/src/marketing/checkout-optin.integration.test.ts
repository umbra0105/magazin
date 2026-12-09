import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { MARKETING_CONSENT_TEXT } from "@ecom/shared/marketing-constants";
import { MemoryCounterStore } from "../auth/counter-store";
import { createCustomer } from "../test-utils/review-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { applyCheckoutOptIn } from "./checkout-optin";
import { newsletterSettingsFrom, type NewsletterSettings } from "./newsletter-settings";
import { NewsletterService } from "./newsletter-service";

/**
 * Bifa «oferte și noutăți» de la comandă (Faza 17c), aplicată DUPĂ plasarea comenzii, în afara tranzacției ei: un client cu cont
 * (verificat) devine confirmat direct, cu sursa «checkout»; un oaspete trece prin dublu opt-in. Nu atinge comanda; o eroare aici
 * nu poate strica o comandă plasată. Cu flag-ul oprit nu face nimic.
 */
const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

const NOW = new Date(Date.now());
const settingsOf = (over: Partial<NewsletterSettings> = {}): NewsletterSettings => ({
  ...newsletterSettingsFrom(new Map(), true),
  ...over,
});

function setup(tx: TestTx, settings = settingsOf()) {
  const service = new NewsletterService({
    db: tx,
    counter: new MemoryCounterStore(),
    appKey: Buffer.alloc(32, 8).toString("base64"),
    now: () => NOW,
    readSettings: async () => settings,
    pad: async () => undefined,
  });
  return { service, settings };
}

describe("applyCheckoutOptIn", () => {
  it("client cu cont verificat: confirmat direct, sursa «checkout», decizia din cont salvată, fără email de confirmare", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, settings } = setup(tx);
      const customer = await createCustomer(tx);
      await applyCheckoutOptIn(tx, service, {
        customerId: customer.id,
        email: customer.email,
        ip: null,
        now: NOW,
        settings,
      });
      expect(
        await tx.newsletterSubscriber.findUnique({ where: { userId: customer.id } }),
      ).toMatchObject({
        status: "confirmed",
        source: "checkout",
        consentText: MARKETING_CONSENT_TEXT,
      });
      expect(
        await tx.customerPreference.findUnique({ where: { userId: customer.id } }),
      ).toMatchObject({ marketingOptIn: true, marketingDecisionText: MARKETING_CONSENT_TEXT });
      expect(
        await tx.emailDispatch.count({
          where: { template: "marketing.newsletter_confirm", recipient: customer.email },
        }),
      ).toBe(0);
    });
  });

  it("oaspete: abonat în așteptare, sursa «checkout», cu email de confirmare (dublu opt-in)", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, settings } = setup(tx);
      const email = `oaspete-${Math.random().toString(36).slice(2, 10)}@exemplu.test`;
      await applyCheckoutOptIn(tx, service, {
        customerId: null,
        email,
        ip: "203.0.113.5",
        now: NOW,
        settings,
      });
      expect(await tx.newsletterSubscriber.findUnique({ where: { email } })).toMatchObject({
        status: "pending",
        source: "checkout",
        userId: null,
      });
      expect(
        await tx.emailDispatch.count({
          where: { template: "marketing.newsletter_confirm", recipient: email },
        }),
      ).toBe(1);
    });
  });

  it("flag oprit: nu face nimic (nici pentru cont, nici pentru oaspete)", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const off = settingsOf({ featureOn: false });
      const { service } = setup(tx, off);
      const customer = await createCustomer(tx);
      await applyCheckoutOptIn(tx, service, {
        customerId: customer.id,
        email: customer.email,
        ip: null,
        now: NOW,
        settings: off,
      });
      const email = `oaspete-${Math.random().toString(36).slice(2, 10)}@exemplu.test`;
      await applyCheckoutOptIn(tx, service, {
        customerId: null,
        email,
        ip: null,
        now: NOW,
        settings: off,
      });
      expect(await tx.newsletterSubscriber.count({ where: { userId: customer.id } })).toBe(0);
      expect(await tx.customerPreference.findUnique({ where: { userId: customer.id } })).toBeNull();
      expect(await tx.newsletterSubscriber.count({ where: { email } })).toBe(0);
    });
  });

  it("nu aruncă niciodată: o adresă greșită sau o eroare a serviciului nu poate strica o comandă plasată", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, settings } = setup(tx);
      await expect(
        applyCheckoutOptIn(tx, service, {
          customerId: null,
          email: "nu-e-email",
          ip: null,
          now: NOW,
          settings,
        }),
      ).resolves.toBeUndefined();
      await expect(
        applyCheckoutOptIn(tx, service, {
          customerId: "cont-inexistent",
          email: "x@exemplu.test",
          ip: null,
          now: NOW,
          settings,
        }),
      ).resolves.toBeUndefined();
    });
  });

  it("clientul care era deja abonat rămâne abonat (nu se creează un al doilea rând)", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, settings } = setup(tx);
      const customer = await createCustomer(tx);
      const input = {
        customerId: customer.id,
        email: customer.email,
        ip: null,
        now: NOW,
        settings,
      };
      await applyCheckoutOptIn(tx, service, input);
      await applyCheckoutOptIn(tx, service, input);
      expect(await tx.newsletterSubscriber.count({ where: { email: customer.email } })).toBe(1);
    });
  });
});
