import { afterAll, describe, expect, it } from "vitest";
import {
  abandonedCartSettingsFrom,
  claimDispatch,
  enqueueDispatches,
  issueWelcomeCoupon,
  newsletterSettingsFrom,
  queueAbandonedCartReminders,
  setMarketingConsent,
  type Db,
  type MailerConfig,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import type { EmailTheme } from "@ecom/emails";
import { MARKETING_CONSENT_TEXT } from "@ecom/shared/marketing-constants";
import { inRolledBackTransaction, type TestTx } from "../../core/src/test-utils/rollback";
import type { JobLogger, OutgoingMessage } from "./email-processor";
import type { StoreEmailSettings } from "./order-email-context";
import { createOrderEmailDelivery } from "./order-email-delivery";

/**
 * Livrarea emailurilor newsletterului (Faza 17c), de la rândul `EmailDispatch` la mesajul trimis, pe Postgres real, în tranzacție
 * anulată: confirmarea (fără dezabonare), bun venit (cu cod, dezabonare și antetele `List-Unsubscribe`); omisiuni la reverificare;
 * codul nu apare în loguri, nici în rândul din outbox.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const APP_KEY = Buffer.alloc(32, 4).toString("base64");
const MAILER: MailerConfig = {
  host: "smtp.test",
  port: 587,
  secure: false,
  fromName: "Magazin Test",
  fromAddress: "noreply@magazin.test",
};
const THEME: EmailTheme = {
  storeName: "Magazin Test",
  logoUrl: null,
  colors: {
    bg: "#ffffff",
    fg: "#111111",
    muted: "#555555",
    border: "#dddddd",
    primary: "#0b5fff",
    primaryFg: "#ffffff",
  },
  fontFamily: "Arial, sans-serif",
  radiusPx: 6,
};
const STORE: StoreEmailSettings = {
  storeName: "Magazin Test",
  currency: "RON",
  locale: "ro-RO",
  timeZone: "Europe/Bucharest",
  company: {
    legalName: "Firma Test SRL",
    vatId: "RO12345678",
    tradeRegisterNo: "J01/001/2020",
    address: {
      street: "Strada Firmei 3",
      city: "Alba Iulia",
      county: "Alba",
      postalCode: "510000",
      country: "RO",
    },
    email: "contact@magazin.test",
    phone: "0700 111 222",
    iban: "RO49AAAA1B31007593840000",
    bankName: "Banca Test",
  },
  legal: { anpcUrl: "https://anpc.test", salUrl: "https://sal.test" },
};
const NOW = new Date(Date.now());

function setup(tx: TestTx) {
  const sent: OutgoingMessage[] = [];
  const logs: string[] = [];
  const logger: JobLogger = {
    info: (obj, msg) => logs.push(`${JSON.stringify(obj)} ${msg}`),
    warn: (obj, msg) => logs.push(`${JSON.stringify(obj)} ${msg}`),
    error: (obj, msg) => logs.push(`${JSON.stringify(obj)} ${msg}`),
  };
  const delivery = createOrderEmailDelivery({
    db: tx as Db,
    appUrl: "https://magazin.test/orice/cale",
    appKey: APP_KEY,
    now: () => NOW,
    loadMailer: async () => MAILER,
    loadTexts: async () => ({}),
    loadTheme: async () => THEME,
    loadStore: async () => STORE,
    loadOverride: async () => null,
    sendMail: async (_config, message) => {
      sent.push(message);
    },
    logger,
  });
  const run = (id: string) => delivery(id, { jobId: `j-${id}`, attempt: 1, maxAttempts: 5 });
  return { sent, logs, run };
}

const flag = (tx: TestTx, enabled: boolean) =>
  tx.featureFlag.upsert({
    where: { key: "newsletter" },
    create: { key: "newsletter", enabled },
    update: { enabled },
  });

async function subscriber(tx: TestTx, status: "pending" | "confirmed" | "unsubscribed") {
  return tx.newsletterSubscriber.create({
    data: {
      email: `liv-${Math.random().toString(36).slice(2, 10)}@exemplu.test`,
      status,
      source: "footer",
      consentText: MARKETING_CONSENT_TEXT,
      consentAt: NOW,
      ...(status === "confirmed" && { confirmedAt: NOW }),
      ...(status === "unsubscribed" && { unsubscribedAt: NOW }),
    },
  });
}

async function queue(tx: TestTx, template: string, row: { id: string; email: string }) {
  await enqueueDispatches(tx as Db, [
    {
      template,
      eventKey: `${template}:${row.id}`,
      recipient: row.email,
      audience: "customer",
      data: { subscriberId: row.id },
    },
  ]);
  return tx.emailDispatch.findFirstOrThrow({ where: { template, recipient: row.email } });
}

describe("emailul de confirmare a abonării", () => {
  it("se trimite abonatului în așteptare, cu butonul de confirmare, fără link de dezabonare și fără antete de dezabonare", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await flag(tx, true);
      const { sent, run } = setup(tx);
      const row = await subscriber(tx, "pending");
      const dispatch = await queue(tx, "marketing.newsletter_confirm", row);
      await run(dispatch.id);
      expect(sent).toHaveLength(1);
      const message = sent[0]!;
      expect(message.to).toBe(row.email);
      expect(message.text).toContain("https://magazin.test/confirmare-newsletter/");
      expect(message.html).not.toMatch(/href="[^"]*dezabonare/);
      expect(message.headers).toBeUndefined();
      expect(
        (await tx.emailDispatch.findUniqueOrThrow({ where: { id: dispatch.id } })).status,
      ).toBe("sent");
    });
  });

  it.each([
    ["flag oprit", async (tx: TestTx) => flag(tx, false), "pending"],
    ["abonat deja confirmat", async (tx: TestTx) => flag(tx, true), "confirmed"],
    ["abonat dezabonat", async (tx: TestTx) => flag(tx, true), "unsubscribed"],
  ] as const)("%s: emailul se omite, nu pleacă nimic", async (_name, prepare, status) => {
    await inRolledBackTransaction(db, async (tx) => {
      await prepare(tx);
      const { sent, run } = setup(tx);
      const row = await subscriber(tx, status);
      const dispatch = await queue(tx, "marketing.newsletter_confirm", row);
      await run(dispatch.id);
      expect(sent).toHaveLength(0);
      expect(
        (await tx.emailDispatch.findUniqueOrThrow({ where: { id: dispatch.id } })).status,
      ).toBe("skipped");
    });
  });
});

describe("emailul de bun venit cu cupon", () => {
  async function welcome(tx: TestTx) {
    await flag(tx, true);
    const row = await subscriber(tx, "confirmed");
    await issueWelcomeCoupon(tx as Db, row, newsletterSettingsFrom(new Map(), true), NOW);
    const link = await tx.newsletterWelcomeCoupon.findUniqueOrThrow({
      where: { subscriberId: row.id },
      include: { discount: true },
    });
    const dispatch = await tx.emailDispatch.findFirstOrThrow({
      where: { template: "marketing.newsletter_welcome", recipient: row.email },
    });
    return { row, code: link.discount.code, dispatch };
  }

  it("conține codul, reducerea, termenul și dezabonarea; are antetele de dezabonare cu un click; codul nu e în loguri sau outbox", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { sent, logs, run } = setup(tx);
      const { row, code, dispatch } = await welcome(tx);
      expect(JSON.stringify(dispatch)).not.toContain(code);
      await run(dispatch.id);
      expect(sent).toHaveLength(1);
      const message = sent[0]!;
      expect(message.to).toBe(row.email);
      expect(message.html).toContain(code);
      expect(message.text).toContain(code);
      expect(message.text).toContain("10%");
      expect(message.text).toMatch(
        /https:\/\/magazin\.test\/dezabonare-newsletter\/[\w-]+\.[\w-]+/,
      );
      expect(message.headers?.["List-Unsubscribe"]).toMatch(
        /^<https:\/\/magazin\.test\/api\/dezabonare-newsletter\/[\w-]+\.[\w-]+>$/,
      );
      expect(message.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
      expect(message.subject).not.toContain(code);
      expect(logs.join("\n")).not.toContain(code);
      expect(logs.join("\n")).not.toContain(row.email);
    });
  });

  it.each([
    ["dezabonat între timp", "unsubscribed"],
    ["cupon oprit", "inactive"],
    ["flag oprit", "flagoff"],
  ])("%s: emailul se omite la trimitere", async (_name, scenario) => {
    await inRolledBackTransaction(db, async (tx) => {
      const { sent, run } = setup(tx);
      const { row, dispatch } = await welcome(tx);
      if (scenario === "unsubscribed") {
        await tx.newsletterSubscriber.update({
          where: { id: row.id },
          data: { status: "unsubscribed", unsubscribedAt: NOW },
        });
      } else if (scenario === "inactive") {
        await tx.discount.updateMany({
          where: { newsletterWelcome: { subscriberId: row.id } },
          data: { isActive: false },
        });
      } else {
        await flag(tx, false);
      }
      await run(dispatch.id);
      expect(sent).toHaveLength(0);
      expect(
        (await tx.emailDispatch.findUniqueOrThrow({ where: { id: dispatch.id } })).status,
      ).toBe("skipped");
    });
  });

  it("a doua rulare pe același rând nu mai trimite nimic", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { sent, run } = setup(tx);
      const { dispatch } = await welcome(tx);
      await run(dispatch.id);
      await run(dispatch.id);
      expect(sent).toHaveLength(1);
      expect(await claimDispatch(tx as Db, dispatch.id, NOW)).toBeNull();
    });
  });
});

describe("mementoul de coș abandonat", () => {
  async function reminder(tx: TestTx) {
    const warehouse =
      (await tx.warehouse.findFirst({ where: { isDefault: true } })) ??
      (await tx.warehouse.create({
        data: {
          code: `w_${Math.random().toString(36).slice(2, 8)}`,
          name: "Depozit",
          isDefault: true,
        },
      }));
    void warehouse;
    await tx.featureFlag.upsert({
      where: { key: "abandonedCart" },
      create: { key: "abandonedCart", enabled: true },
      update: { enabled: true },
    });
    const user = await tx.user.create({
      data: {
        id: `u_${Math.random().toString(36).slice(2, 12)}`,
        name: "Ana Popescu",
        email: `cos-${Math.random().toString(36).slice(2, 10)}@exemplu.test`,
        emailVerified: true,
      },
    });
    await setMarketingConsent(tx as Db, user.id, true, new Date(NOW.getTime() - 10 * 86_400_000));
    const product = await tx.product.create({
      data: {
        slug: `p-${Math.random().toString(36).slice(2, 10)}`,
        title: "Pompă de căldură X",
        status: "active",
        type: "physical",
        manageStock: false,
        stockStatus: "instock",
      },
    });
    const variant = await tx.productVariant.create({
      data: {
        productId: product.id,
        sku: `S-${Math.random().toString(36).slice(2, 10)}`,
        price: 10_000,
        isDefault: true,
      },
    });
    const cart = await tx.cart.create({
      data: {
        userId: user.id,
        expiresAt: new Date(NOW.getTime() + 30 * 86_400_000),
        items: { create: [{ variantId: variant.id, quantity: 10_000n }] },
      },
    });
    await tx.$executeRaw`UPDATE cart SET "updatedAt" = ${new Date(NOW.getTime() - 120 * 60_000)} WHERE id = ${cart.id}`;
    await queueAbandonedCartReminders(tx as Db, {
      now: NOW,
      settings: abandonedCartSettingsFrom(new Map(), true),
    });
    const dispatch = await tx.emailDispatch.findFirstOrThrow({
      where: { template: "marketing.abandoned_cart_1", recipient: user.email },
    });
    return { user, cart, dispatch };
  }

  it("se trimite cu produsele, butonul spre coș și dezabonarea; fără prețuri și fără cupon; cu antetele de dezabonare", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { sent, logs, run } = setup(tx);
      const { user, dispatch } = await reminder(tx);
      await run(dispatch.id);
      expect(sent).toHaveLength(1);
      const message = sent[0]!;
      expect(message.to).toBe(user.email);
      expect(message.text).toContain("Pompă de căldură X");
      expect(message.html).toContain("https://magazin.test/cos");
      expect(message.text).toMatch(
        /https:\/\/magazin\.test\/dezabonare-newsletter\/[\w-]+\.[\w-]+/,
      );
      expect(message.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
      expect(message.text).not.toMatch(/\d[\d.]*,\d{2}\s*(RON|lei)/i);
      expect(message.text).not.toMatch(/cupon|reducere/i);
      expect(logs.join("\n")).not.toContain(user.email);
    });
  });

  it("clientul a plasat între timp o comandă: emailul se omite la trimitere", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { sent, run } = setup(tx);
      const { cart, dispatch } = await reminder(tx);
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await run(dispatch.id);
      expect(sent).toHaveLength(0);
      expect(
        (await tx.emailDispatch.findUniqueOrThrow({ where: { id: dispatch.id } })).status,
      ).toBe("skipped");
    });
  });

  it("șablonul altui pas decât al rândului nu trimite nimic", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { sent, run } = setup(tx);
      const { dispatch } = await reminder(tx);
      await tx.emailDispatch.update({
        where: { id: dispatch.id },
        data: { template: "marketing.abandoned_cart_3" },
      });
      await run(dispatch.id);
      expect(sent).toHaveLength(0);
    });
  });
});
