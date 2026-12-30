import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import {
  REVIEW_REQUEST_TEMPLATE,
  applyUnsubscribe,
  isReviewRequestOptedOut,
  readReviewSettings,
  sendReviewRequests,
  verifyUnsubscribeToken,
  type MailerConfig,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import type { EmailTheme } from "@ecom/emails";
import {
  createCustomer,
  createOrder,
  createProduct,
  daysAgo,
} from "../../core/src/test-utils/review-fixtures";
import { inRolledBackTransaction, type TestTx } from "../../core/src/test-utils/rollback";
import type { JobLogger, OutgoingMessage } from "./email-processor";
import type { StoreEmailSettings } from "./order-email-context";
import { createOrderEmailDelivery } from "./order-email-delivery";

/**
 * Faza 17b, emailul cererii de recenzie, de la outbox la mesajul trimis, pe Postgres real (tranzacție anulată): un singur email,
 * către cine trebuie, cu linkul de dezabonare semnat; reverificat la trimitere; niciodată sincron cu punerea în coadă.
 */
const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

const APP_KEY = Buffer.alloc(32, 9).toString("base64");
const APP_URL = "https://magazin.test";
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
const logger: JobLogger = { info: () => {}, warn: () => {}, error: () => {} };
const NOW = new Date();

function mailbox(tx: TestTx, withKey = true) {
  const sent: OutgoingMessage[] = [];
  const deliver = createOrderEmailDelivery({
    db: tx,
    appUrl: APP_URL,
    ...(withKey && { appKey: APP_KEY }),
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
  const run = (dispatchId: string) =>
    deliver(dispatchId, { jobId: `j-${randomUUID()}`, attempt: 1, maxAttempts: 5 });
  return { sent, run };
}

async function world(tx: TestTx) {
  await tx.featureFlag.upsert({
    where: { key: "reviews" },
    create: { key: "reviews", enabled: true, description: "Recenzii" },
    update: { enabled: true },
  });
  await tx.setting.deleteMany({ where: { key: { startsWith: "reviews." } } });
  const customer = await createCustomer(tx);
  const products = [await createProduct(tx), await createProduct(tx)];
  const order = await createOrder(tx, {
    customerId: customer.id,
    email: customer.email,
    products: products.map((p) => ({ variantId: p.variantId })),
    deliveredAt: daysAgo(6, NOW.getTime()),
  });
  const settings = await readReviewSettings(tx);
  const run = await sendReviewRequests(tx, { now: NOW, settings, flagEnabled: settings.featureOn });
  const dispatch = await tx.emailDispatch.findFirstOrThrow({
    where: { template: REVIEW_REQUEST_TEMPLATE, eventKey: `review-request:${order.id}` },
  });
  return { customer, order, dispatch, run };
}

describe("cererea de recenzie, de la outbox la email", () => {
  it("un singur email, către clientul cu cont, cu produsele, linkul în cont și dezabonarea semnată", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, order, dispatch } = await world(tx);
      const { sent, run } = mailbox(tx);
      // punerea în coadă nu trimite nimic: doar livrarea o face
      expect(sent).toHaveLength(0);
      await run(dispatch.id);
      expect(sent).toHaveLength(1);
      const message = sent[0]!;
      expect(message.to).toBe(customer.email.toLowerCase());
      expect(message.subject).toContain("Cum a fost comanda");
      expect(message.text).toContain("Pompă de probă");
      expect(message.html).toContain(`${APP_URL}/cont/recenzii`);
      const match = /https:\/\/magazin\.test\/dezabonare-recenzii\/([A-Za-z0-9_.-]+)/.exec(
        message.html,
      );
      expect(match, "linkul de dezabonare lipsește").not.toBeNull();
      const checked = verifyUnsubscribeToken(APP_KEY, match![1], NOW);
      expect(checked.ok).toBe(true);
      expect(message.html + message.text).not.toContain(customer.email);
      // a doua livrare a aceluiași rând nu trimite nimic în plus
      await run(dispatch.id);
      expect(sent).toHaveLength(1);
      expect(
        (await tx.emailDispatch.findUniqueOrThrow({ where: { id: dispatch.id } })).status,
      ).toBe("sent");
      expect(order.id).toBeTruthy();
    });
  });

  it("linkul din email dezabonează clientul; apoi un email în coadă nu mai pleacă", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, dispatch } = await world(tx);
      const { sent, run } = mailbox(tx);
      const second = await (async () => {
        // o a doua comandă a aceluiași client, cu cererea ei în coadă
        const product = await createProduct(tx);
        const order = await createOrder(tx, {
          customerId: customer.id,
          email: customer.email,
          products: [{ variantId: product.variantId }],
          deliveredAt: daysAgo(7, NOW.getTime()),
        });
        const settings = await readReviewSettings(tx);
        await sendReviewRequests(tx, { now: NOW, settings, flagEnabled: true });
        return tx.emailDispatch.findFirstOrThrow({
          where: { eventKey: `review-request:${order.id}` },
        });
      })();
      await run(dispatch.id);
      const token = /dezabonare-recenzii\/([A-Za-z0-9_.-]+)/.exec(sent[0]!.html)![1];
      expect(await applyUnsubscribe(tx, APP_KEY, token, NOW)).toBe("done");
      expect(await isReviewRequestOptedOut(tx, customer.id)).toBe(true);
      await run(second.id);
      expect(sent).toHaveLength(1);
      expect((await tx.emailDispatch.findUniqueOrThrow({ where: { id: second.id } })).status).toBe(
        "skipped",
      );
    });
  });

  it.each([
    [
      "clientul s-a dezabonat după punerea în coadă",
      async (tx: TestTx, c: { id: string }) =>
        void (await tx.reviewRequestOptOut.create({ data: { customerId: c.id } })),
    ],
    [
      "contul a fost anonimizat",
      async (tx: TestTx, c: { id: string }) =>
        void (await tx.user.update({ where: { id: c.id }, data: { anonymizedAt: new Date() } })),
    ],
    [
      "funcția «reviews» a fost oprită",
      async (tx: TestTx) =>
        void (await tx.featureFlag.update({ where: { key: "reviews" }, data: { enabled: false } })),
    ],
    [
      "trimiterea cererilor a fost oprită din setări",
      async (tx: TestTx) =>
        void (await tx.setting.create({
          data: { key: "reviews.requestsEnabled", group: "reviews", value: false },
        })),
    ],
  ])("omis la trimitere: %s", async (_name, change) => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, dispatch } = await world(tx);
      await change(tx, customer);
      const { sent, run } = mailbox(tx);
      await run(dispatch.id);
      expect(sent).toHaveLength(0);
      expect(
        (await tx.emailDispatch.findUniqueOrThrow({ where: { id: dispatch.id } })).status,
      ).toBe("skipped");
    });
  });

  it("fără cheia aplicației nu se poate semna linkul: emailul se omite, nu pleacă fără dezabonare", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { dispatch } = await world(tx);
      const { sent, run } = mailbox(tx, false);
      await run(dispatch.id);
      expect(sent).toHaveLength(0);
      expect(
        (await tx.emailDispatch.findUniqueOrThrow({ where: { id: dispatch.id } })).status,
      ).toBe("skipped");
    });
  });
});
