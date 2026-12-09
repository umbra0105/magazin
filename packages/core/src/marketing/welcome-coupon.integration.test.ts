import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { MARKETING_CONSENT_TEXT } from "@ecom/shared/marketing-constants";
import { MemoryCounterStore } from "../auth/counter-store";
import { setMarketingConsent } from "../account/profile";
import { ruleOf } from "../discounts/discount-mapping";
import { validateDiscount } from "../discounts/discount-rules";
import { createCustomer } from "../test-utils/review-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { newsletterSettingsFrom, type NewsletterSettings } from "./newsletter-settings";
import { NewsletterService } from "./newsletter-service";
import { issueConfirmToken, issueNewsletterUnsubscribeToken } from "./newsletter-tokens";
import { issueWelcomeCoupon } from "./welcome-coupon";

/**
 * Cuponul de bun venit (Faza 17c): UN SINGUR cupon pe abonat, creat la PRIMA confirmare, unic, o singură folosire, doar prima
 * comandă, cu termen; codul nu apare în outbox, în audit sau în răspunsuri; emailul pleacă prin coadă.
 */
const db = getDb();
const APP_KEY = Buffer.alloc(32, 5).toString("base64");
const NOW = new Date(Date.now());
const WELCOME = "marketing.newsletter_welcome";

afterAll(async () => {
  await db.$disconnect();
});

const settingsWith = (over: Partial<NewsletterSettings> = {}): NewsletterSettings => ({
  ...newsletterSettingsFrom(new Map(), true),
  ...over,
});

function setup(tx: TestTx, over: Partial<NewsletterSettings> = {}) {
  const clock = { at: NOW };
  const settings = settingsWith(over);
  const service = new NewsletterService({
    db: tx,
    counter: new MemoryCounterStore(() => clock.at.getTime()),
    appKey: APP_KEY,
    now: () => clock.at,
    readSettings: async () => settings,
    pad: async () => undefined,
  });
  return { clock, settings, service };
}

async function pending(tx: TestTx, tag = "bv") {
  return tx.newsletterSubscriber.create({
    data: {
      email: `${tag}-${Math.random().toString(36).slice(2, 10)}@exemplu.test`,
      status: "pending",
      source: "footer",
      consentText: MARKETING_CONSENT_TEXT,
      consentAt: NOW,
    },
  });
}

const confirmLink = (row: { id: string; consentAt: Date }) =>
  issueConfirmToken(
    APP_KEY,
    { subscriberId: row.id, consentAt: row.consentAt },
    new Date(NOW.getTime() + 86_400_000),
  );

const welcomeRows = (tx: TestTx, subscriberId: string) =>
  tx.newsletterWelcomeCoupon.findMany({ where: { subscriberId } });

describe("cuponul de bun venit la confirmare", () => {
  it("la prima confirmare: un cupon cu regulile din setări și un email în coadă, fără cod în outbox", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service } = setup(tx, {
        welcomePercentBps: 1_500,
        welcomeValidityDays: 20,
        welcomeMinSubtotalMinor: 30_000,
      });
      const row = await pending(tx);
      expect(await service.confirmSubscription(confirmLink(row))).toMatchObject({
        outcome: "confirmed",
        firstConfirmation: true,
      });
      const links = await welcomeRows(tx, row.id);
      expect(links).toHaveLength(1);
      const discount = await tx.discount.findUniqueOrThrow({
        where: { id: links[0]!.discountId },
      });
      expect(discount).toMatchObject({
        type: "percent",
        percentBps: 1_500,
        minSubtotalMinor: 30_000,
        usageLimit: 1,
        usageLimitPerCustomer: 1,
        firstOrderOnly: true,
        notForDiscountedGroups: true,
        isActive: true,
      });
      expect(discount.endsAt?.getTime()).toBe(NOW.getTime() + 20 * 86_400_000);
      const mails = await tx.emailDispatch.findMany({ where: { template: WELCOME } });
      const mine = mails.filter((mail) => mail.recipient === row.email);
      expect(mine).toHaveLength(1);
      // în outbox stă doar identificatorul abonatului: codul se citește din baza de date în momentul trimiterii
      expect(JSON.stringify(mine[0]?.data)).toBe(JSON.stringify({ subscriberId: row.id }));
      expect(JSON.stringify(mine[0])).not.toContain(discount.code);
    });
  });

  it("cuponul e «unic, o singură folosire, doar prima comandă»: regulile îl refuză după prima folosire, pentru un client cu comenzi vechi, după termen și pentru grupuri cu preț special", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service } = setup(tx);
      const row = await pending(tx);
      await service.confirmSubscription(confirmLink(row));
      const link = (await welcomeRows(tx, row.id))[0]!;
      const rule = ruleOf(await tx.discount.findUniqueOrThrow({ where: { id: link.discountId } }));
      const ctx = {
        now: NOW,
        customerGroupId: null,
        pricingType: "none" as const,
        outcome: null,
        activeUsages: 0,
        customerUsages: 0,
        hasPriorOrder: false,
        hasPhysicalLines: true,
      };
      expect(validateDiscount(rule, ctx)).toEqual({ ok: true });
      expect(validateDiscount(rule, { ...ctx, activeUsages: 1 })).toMatchObject({ ok: false });
      expect(validateDiscount(rule, { ...ctx, hasPriorOrder: true })).toEqual({
        ok: false,
        reason: "first_order_only",
      });
      expect(validateDiscount(rule, { ...ctx, pricingType: "discount" })).toEqual({
        ok: false,
        reason: "group_not_allowed",
      });
      const after = new Date(NOW.getTime() + 31 * 86_400_000);
      expect(validateDiscount(rule, { ...ctx, now: after })).toMatchObject({ ok: false });
    });
  });

  it("idempotent: a doua apăsare, reabonarea și reconfirmarea NU creează al doilea cupon și nici al doilea email", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, clock } = setup(tx);
      const row = await pending(tx);
      const token = confirmLink(row);
      await service.confirmSubscription(token);
      await service.confirmSubscription(token);
      await service.unsubscribe(issueNewsletterUnsubscribeToken(APP_KEY, row.id));
      clock.at = new Date(NOW.getTime() + 3_600_000);
      await service.subscribe({ email: row.email, source: "footer" }, { ip: null });
      const again = await tx.newsletterSubscriber.findUniqueOrThrow({ where: { id: row.id } });
      expect(again.status).toBe("pending");
      expect(await service.confirmSubscription(confirmLink(again))).toMatchObject({
        outcome: "confirmed",
        firstConfirmation: false,
      });
      expect(await welcomeRows(tx, row.id)).toHaveLength(1);
      expect(
        await tx.emailDispatch.count({ where: { template: WELCOME, recipient: row.email } }),
      ).toBe(1);
    });
  });

  it("oprit din setări: nu se creează cupon și nu pleacă email; abonatul tot devine confirmat", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service } = setup(tx, { welcomeEnabled: false });
      const row = await pending(tx);
      expect(await service.confirmSubscription(confirmLink(row))).toMatchObject({
        outcome: "confirmed",
      });
      expect(await welcomeRows(tx, row.id)).toHaveLength(0);
      expect(
        await tx.emailDispatch.count({ where: { template: WELCOME, recipient: row.email } }),
      ).toBe(0);
    });
  });

  it("abonat în așteptare sau dezabonat nu primește cupon (issueWelcomeCoupon e apelat doar la confirmare)", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service } = setup(tx);
      const row = await pending(tx);
      expect(await service.confirmSubscription("jeton-invalid")).toEqual({ outcome: "invalid" });
      expect(await welcomeRows(tx, row.id)).toHaveLength(0);
      await service.unsubscribe(issueNewsletterUnsubscribeToken(APP_KEY, row.id));
      expect(await service.confirmSubscription(confirmLink(row))).toEqual({ outcome: "invalid" });
      expect(await welcomeRows(tx, row.id)).toHaveLength(0);
    });
  });

  it("nu scrie nimic în jurnalul de audit (nici codul, nici emailul)", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service } = setup(tx);
      const row = await pending(tx);
      const before = await tx.auditLog.count();
      await service.confirmSubscription(confirmLink(row));
      expect(await tx.auditLog.count()).toBe(before);
    });
  });
});

describe("cuponul de bun venit pe calea contului", () => {
  it("client cu email verificat care bifează: cupon o singură dată, chiar dacă debifează și bifează din nou", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const customer = await createCustomer(tx);
      await tx.setting.upsert({
        where: { key: "newsletter.welcomeEnabled" },
        create: { key: "newsletter.welcomeEnabled", group: "newsletter", value: true },
        update: { value: true },
      });
      await tx.featureFlag.upsert({
        where: { key: "newsletter" },
        create: { key: "newsletter", enabled: true },
        update: { enabled: true },
      });
      await setMarketingConsent(tx, customer.id, true, NOW);
      await setMarketingConsent(tx, customer.id, false, new Date(NOW.getTime() + 1_000));
      await setMarketingConsent(tx, customer.id, true, new Date(NOW.getTime() + 2_000));
      const subscriber = await tx.newsletterSubscriber.findUniqueOrThrow({
        where: { userId: customer.id },
      });
      expect(await welcomeRows(tx, subscriber.id)).toHaveLength(1);
      expect(
        await tx.emailDispatch.count({ where: { template: WELCOME, recipient: customer.email } }),
      ).toBe(1);
    });
  });

  it("cu flag-ul newsletter oprit, bifa din cont nu dă cupon", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const customer = await createCustomer(tx);
      await tx.featureFlag.deleteMany({ where: { key: "newsletter" } });
      await setMarketingConsent(tx, customer.id, true, NOW);
      const subscriber = await tx.newsletterSubscriber.findUniqueOrThrow({
        where: { userId: customer.id },
      });
      expect(await welcomeRows(tx, subscriber.id)).toHaveLength(0);
    });
  });
});

describe("issueWelcomeCoupon direct", () => {
  it("al doilea apel pentru același abonat nu face nimic", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const row = await pending(tx);
      const settings = settingsWith();
      expect(await issueWelcomeCoupon(tx, row, settings, NOW)).toEqual({ issued: true });
      expect(await issueWelcomeCoupon(tx, row, settings, NOW)).toEqual({ issued: false });
      expect(await welcomeRows(tx, row.id)).toHaveLength(1);
    });
  });

  it("cu setarea oprită sau flag-ul oprit nu emite", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const row = await pending(tx);
      expect(
        await issueWelcomeCoupon(tx, row, settingsWith({ welcomeEnabled: false }), NOW),
      ).toEqual({ issued: false });
      expect(await issueWelcomeCoupon(tx, row, settingsWith({ featureOn: false }), NOW)).toEqual({
        issued: false,
      });
      expect(await welcomeRows(tx, row.id)).toHaveLength(0);
    });
  });
});
