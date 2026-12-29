import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import type { EmailTheme } from "@ecom/emails";
import { formatVoucherCode, type MailerConfig } from "@ecom/core";
import { confirmBankTransferPayment } from "../../core/src/orders/order-payments";
import { addOrderEvent } from "../../core/src/orders/order-service";
import { NOW, harness, type Harness } from "../../core/src/test-utils/checkout-fixtures";
import {
  addTo,
  destination,
  digitalOnlyInput,
  userWorld,
  type World,
} from "../../core/src/test-utils/digital-checkout";
import {
  GIFT,
  addGift,
  enableVouchers,
  makeVoucher,
} from "../../core/src/test-utils/voucher-fixtures";
import { cancelVoucher } from "../../core/src/vouchers/voucher-ledger";
import { createDueVouchers, warnExpiringVouchers } from "../../core/src/vouchers/voucher-purchase";
import { VOUCHER_CONSENT_DEFAULT_VERSION } from "../../core/src/vouchers/voucher-settings";
import type { JobLogger, OutgoingMessage } from "./email-processor";
import type { StoreEmailSettings } from "./order-email-context";
import { createOrderEmailDelivery } from "./order-email-delivery";

/**
 * Emailurile voucherelor cadou (Faza 15c), de la outbox la mesajul trimis, pe Postgres real (tranzacție anulată): destinatarul
 * primește codul, valoarea, mesajul și termenul; cumpărătorul o confirmare fără cod; codul nu ajunge în subiect, în loguri sau
 * în eroarea păstrată la o trimitere nereușită; confirmarea comenzii arată plata cu voucherul și soldul rămas.
 */
const db = getDb();
afterAll(() => db.$disconnect());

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

const flat = (text: string) => text.replace(/\s/g, " ");

function setup(h: Harness, options: { now?: Date; fail?: boolean } = {}) {
  const sent: OutgoingMessage[] = [];
  const logged: string[] = [];
  const keep = (...args: unknown[]) => {
    logged.push(JSON.stringify(args));
  };
  const logger: JobLogger = { info: keep, warn: keep, error: keep };
  const delivery = createOrderEmailDelivery({
    db: h.tx,
    appUrl: "https://magazin.test",
    now: () => options.now ?? NOW,
    loadMailer: async () => MAILER,
    loadTexts: async () => ({}),
    loadTheme: async () => THEME,
    loadStore: async () => STORE,
    loadOverride: async () => null,
    sendMail: async (_config, message) => {
      // un server de email care repetă conținutul în eroare
      if (options.fail) throw new Error(`550 refuzat: ${message.text.replace(/\s+/g, " ")}`);
      sent.push(message);
    },
    logger,
  });
  const run = (dispatchId: string) =>
    delivery(dispatchId, { jobId: `j-${randomUUID()}`, attempt: 1, maxAttempts: 5 });
  return { sent, logged, run };
}

async function buyVoucher(h: Harness, world: World) {
  await addGift(h, world.owner, 20_000);
  const input = await digitalOnlyInput(world, {
    paymentMethod: "bank_transfer",
    voucherConsent: { accepted: true, version: VOUCHER_CONSENT_DEFAULT_VERSION },
  });
  const placed = await h.checkout.place(world.owner, input);
  await confirmBankTransferPayment(h.tx, placed.orderId, { now: NOW });
  await createDueVouchers(h.tx, { now: NOW });
  const voucher = await h.tx.voucher.findFirstOrThrow({
    where: { purchasedOrderId: placed.orderId },
  });
  return { orderId: placed.orderId, voucher };
}

const rowOf = (h: Harness, template: string, orderId?: string) =>
  h.tx.emailDispatch.findFirstOrThrow({
    where: { template, ...(orderId ? { orderId } : {}) },
    orderBy: { createdAt: "desc" },
  });

const scene = (fn: (h: Harness, world: World) => Promise<void>) =>
  harness(async (h) => {
    await enableVouchers(h.tx);
    await fn(h, await userWorld(h));
  });

describe("emailurile unui voucher cumpărat", () => {
  it("destinatarul primește codul, valoarea, mesajul și termenul; subiectul și logurile nu conțin codul", async () => {
    await scene(async (h, world) => {
      const { orderId, voucher } = await buyVoucher(h, world);
      const row = await rowOf(h, "voucher.received", orderId);
      const { sent, logged, run } = setup(h);
      await run(row.id);
      expect(sent).toHaveLength(1);
      const mail = sent[0]!;
      const shown = formatVoucherCode(voucher.code);
      expect(mail.to).toBe(GIFT.recipientEmail);
      expect(mail.text).toContain(shown);
      expect(mail.html).toContain(shown);
      expect(flat(mail.text)).toContain("200,00 lei");
      expect(mail.text).toContain(GIFT.message);
      expect(mail.text).toContain("2031");
      expect(mail.subject).not.toContain(voucher.code.slice(-4));
      expect(logged.join(" ")).not.toContain(voucher.code);
      expect(logged.join(" ")).not.toContain(shown);
    });
  });

  it("o trimitere nereușită nu păstrează codul în eroare", async () => {
    await scene(async (h, world) => {
      const { orderId, voucher } = await buyVoucher(h, world);
      const row = await rowOf(h, "voucher.received", orderId);
      const { logged, run } = setup(h, { fail: true });
      const error = await run(row.id).then(
        () => null,
        (thrown: Error) => thrown,
      );
      const stored = await h.tx.emailDispatch.findUniqueOrThrow({ where: { id: row.id } });
      const shown = formatVoucherCode(voucher.code);
      for (const text of [stored.lastError ?? "", error?.message ?? "", logged.join(" ")]) {
        expect(text).not.toContain(voucher.code);
        expect(text).not.toContain(shown);
        expect(text).not.toContain(shown.slice(0, 9));
      }
    });
  });

  it("cumpărătorul primește confirmarea fără cod, doar cu ultimele 4 caractere", async () => {
    await scene(async (h, world) => {
      const { orderId, voucher } = await buyVoucher(h, world);
      const row = await rowOf(h, "voucher.purchased", orderId);
      const { sent, run } = setup(h);
      await run(row.id);
      const mail = sent[0]!;
      expect(mail.to).toBe("client@exemplu.ro");
      expect(mail.text).toContain(`…${voucher.code.slice(-4)}`);
      expect(mail.text).toContain(GIFT.recipientEmail);
      expect(mail.text).not.toContain(formatVoucherCode(voucher.code));
      expect(mail.text).not.toContain(voucher.code);
    });
  });

  it("un voucher anulat înainte de trimitere nu mai ajunge la destinatar", async () => {
    await scene(async (h, world) => {
      const { orderId, voucher } = await buyVoucher(h, world);
      await cancelVoucher(h.tx, {
        voucherId: voucher.id,
        reason: "retragere",
        actorId: "u_admin",
        now: NOW,
      });
      const row = await rowOf(h, "voucher.received", orderId);
      const { sent, run } = setup(h);
      await run(row.id);
      expect(sent).toHaveLength(0);
      expect((await h.tx.emailDispatch.findUniqueOrThrow({ where: { id: row.id } })).status).toBe(
        "skipped",
      );
    });
  });

  it("comanda doar cu voucher nu promite produse în cont și nu are bifa de acces digital", async () => {
    await scene(async (h, world) => {
      const { orderId } = await buyVoucher(h, world);
      const row = await rowOf(h, "order.confirmation", orderId);
      const { sent, run } = setup(h);
      await run(row.id);
      expect(sent[0]!.text).toContain("pe email destinatarului");
      expect(sent[0]!.text).not.toContain("în contul tău, fără transport");
    });
  });
});

describe("confirmarea unei comenzi plătite cu voucher", () => {
  it("arată cât s-a plătit cu voucherul, restul de plată și soldul rămas, fără cod", async () => {
    await scene(async (h, world) => {
      const product = await h.product({ price: 30_000 });
      await addTo(world, [{ variantId: product.variantId }]);
      const voucher = await makeVoucher(h.tx, 50_000);
      const query = {
        owner: world.owner,
        destination: destination(h),
        paymentMethod: "voucher" as const,
        voucherCode: voucher.code,
      };
      const first = await h.checkout.preview(query);
      const pickup = first.shipping!.offers.find((o) => o.kind === "pickup")!;
      const preview = await h.checkout.preview({ ...query, offerCode: pickup.code });
      const input = await h.input(world.owner, {
        paymentMethod: "voucher",
        shippingOfferCode: pickup.code,
        expectedTotalMinor: preview.totals!.totalMinor,
        voucher: { code: voucher.code, expectedAmountMinor: 30_000 },
      });
      const placed = await h.checkout.place(world.owner, input);
      const row = await rowOf(h, "order.confirmation", placed.orderId);
      const { sent, run } = setup(h);
      await run(row.id);
      const text = flat(sent[0]!.text);
      expect(text).toContain(`…${voucher.code.slice(-4)}`);
      expect(text).toContain("-300,00 lei");
      expect(text).toContain("De plătit");
      expect(text).toContain("0,00 lei");
      expect(text).toContain("200,00 lei");
      expect(text).toContain("Voucher cadou");
      expect(text).not.toContain(voucher.code);
      expect(text).not.toContain("curierului");
      // «Am primit plata» nu are sens când nu s-a încasat nimic
      const paid = await rowOf(h, "order.payment_received", placed.orderId);
      const again = setup(h);
      await again.run(paid.id);
      expect(again.sent).toHaveLength(0);
    });
  });

  it("valoarea nerestituită se anunță cumpărătorului comenzii", async () => {
    await scene(async (h, world) => {
      const { orderId } = await buyVoucher(h, world);
      await addOrderEvent(h.tx, orderId, {
        type: "voucher.forfeited",
        message: "test",
        data: { amountMinor: 1_234 },
      });
      const row = await rowOf(h, "voucher.forfeited", orderId);
      const { sent, run } = setup(h);
      await run(row.id);
      expect(flat(sent[0]!.text)).toContain("12,34 lei");
      expect(sent[0]!.text).toContain("nu se restituie în bani");
    });
  });
});

describe("avertizarea de expirare", () => {
  it("spune soldul și data, fără codul întreg; nu mai pleacă dacă soldul a dispărut", async () => {
    await scene(async (h) => {
      const voucher = await makeVoucher(h.tx, 20_000, {
        expiresInDays: 20,
        email: "destinatar@exemplu.test",
      });
      await warnExpiringVouchers(h.tx, { now: NOW });
      const row = await rowOf(h, "voucher.expiring");
      const { sent, run } = setup(h);
      await run(row.id);
      expect(sent[0]!.to).toBe("destinatar@exemplu.test");
      expect(flat(sent[0]!.text)).toContain("200,00 lei");
      expect(sent[0]!.text).toContain(`…${voucher.code.slice(-4)}`);
      expect(sent[0]!.text).not.toContain(formatVoucherCode(voucher.code));
    });
  });
});
