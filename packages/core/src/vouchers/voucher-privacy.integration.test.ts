import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { anonymizeAccount } from "../account/account-delete";
import { buildAccountExport } from "../account/account-export";
import { confirmBankTransferPayment } from "../orders/order-payments";
import { addOrderEvent, transitionOrder } from "../orders/order-service";
import { NOW, harness, type Harness } from "../test-utils/checkout-fixtures";
import { digitalOnlyInput, userWorld, type World } from "../test-utils/digital-checkout";
import { GIFT, addGift, enableVouchers, makeVoucher } from "../test-utils/voucher-fixtures";
import { verifyVoucherBalances } from "./voucher-ledger";
import { createDueVouchers } from "./voucher-purchase";
import { VOUCHER_CONSENT_DEFAULT_VERSION } from "./voucher-settings";

/**
 * Datele personale ale voucherelor (Faza 15c, D17), pe Postgres real (tranzacție anulată): exportul cuprinde voucherele
 * cumpărate și cele primite pe emailul verificat, niciodată cu codul întreg, iar mesajul doar la destinatar; ștergerea contului
 * anonimizează destinatarul și mesajul, cu soldurile și registrul neatinse.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const scene = (fn: (h: Harness, world: World) => Promise<void>) =>
  harness(async (h) => {
    await enableVouchers(h.tx);
    await fn(h, await userWorld(h));
  });

const accountOf = async (h: Harness, userId: string) => {
  const user = await h.tx.user.findUniqueOrThrow({ where: { id: userId } });
  return { id: user.id, email: user.email, emailVerified: user.emailVerified };
};

/** Cumpără și plătește un voucher pentru `GIFT.recipientEmail`; comanda aparține contului din `world`. */
async function buyVoucher(h: Harness, world: World) {
  const buyer = await accountOf(h, world.userId);
  await addGift(h, world.owner, 20_000);
  const input = await digitalOnlyInput(world, {
    paymentMethod: "bank_transfer",
    contact: { email: buyer.email, phone: "0722 123 456" },
    voucherConsent: { accepted: true, version: VOUCHER_CONSENT_DEFAULT_VERSION },
  });
  const placed = await h.checkout.place(world.owner, input);
  await confirmBankTransferPayment(h.tx, placed.orderId, { now: NOW });
  await createDueVouchers(h.tx, { now: NOW });
  const voucher = await h.tx.voucher.findFirstOrThrow({
    where: { purchasedOrderId: placed.orderId },
  });
  return { orderId: placed.orderId, voucher, buyer };
}

type Exported = {
  vouchers?: {
    purchased: Array<Record<string, unknown>>;
    received: Array<Record<string, unknown>>;
  };
  orders: Array<Record<string, unknown>>;
};

const exportOf = async (h: Harness, userId: string) =>
  (await buildAccountExport(h.tx, await accountOf(h, userId), NOW)) as unknown as Exported;

describe("exportul datelor", () => {
  it("cumpărătorul vede voucherul cumpărat și destinatarul, fără cod și fără mesaj", async () => {
    await scene(async (h, world) => {
      const { voucher } = await buyVoucher(h, world);
      const data = await exportOf(h, world.userId);
      expect(data.vouchers?.purchased).toMatchObject([
        {
          lastFour: voucher.code.slice(-4),
          valueMinor: 20_000,
          recipientEmail: GIFT.recipientEmail,
        },
      ]);
      expect(data.vouchers?.received).toEqual([]);
      const text = JSON.stringify(data);
      expect(text).not.toContain(voucher.code);
      expect(text).not.toContain(GIFT.message);
    });
  });

  it("destinatarul cu email verificat vede voucherul primit, cu mesajul și soldul, fără codul întreg", async () => {
    await scene(async (h) => {
      const holder = await userWorld(h);
      const { email } = await accountOf(h, holder.userId);
      const voucher = await makeVoucher(h.tx, 30_000, { email, message: "Numai pentru tine" });
      const data = await exportOf(h, holder.userId);
      expect(data.vouchers?.received).toMatchObject([
        { lastFour: voucher.code.slice(-4), balanceMinor: 30_000, message: "Numai pentru tine" },
      ]);
      expect(JSON.stringify(data)).not.toContain(voucher.code);
    });
  });

  it("un cont cu email neverificat nu vede voucherele trimise pe acea adresă", async () => {
    await scene(async (h) => {
      const intruder = await userWorld(h, false);
      const { email } = await accountOf(h, intruder.userId);
      await makeVoucher(h.tx, 30_000, { email, message: "secret" });
      const data = await exportOf(h, intruder.userId);
      expect(data.vouchers?.received ?? []).toEqual([]);
      expect(JSON.stringify(data)).not.toContain("secret");
    });
  });

  it("fără niciun voucher, exportul rămâne cum era", async () => {
    await scene(async (h, world) => {
      const data = await exportOf(h, world.userId);
      expect(data).not.toHaveProperty("vouchers");
    });
  });
});

describe("ștergerea contului", () => {
  it("destinatarul: adresa și mesajul se anonimizează peste tot, soldul și registrul rămân", async () => {
    await scene(async (h, world) => {
      const { voucher, orderId } = await buyVoucher(h, world);
      const holder = await userWorld(h);
      await h.tx.user.update({
        where: { id: holder.userId },
        data: { email: GIFT.recipientEmail },
      });
      await anonymizeAccount(h.tx, await accountOf(h, holder.userId), NOW);
      const after = await h.tx.voucher.findUniqueOrThrow({ where: { id: voucher.id } });
      expect(after).toMatchObject({
        issuedToEmail: null,
        message: null,
        balanceMinor: 20_000,
        status: "active",
      });
      const line = await h.tx.orderLine.findFirstOrThrow({ where: { orderId } });
      expect([line.giftRecipientEmail, line.giftMessage]).toEqual([null, null]);
      expect(await verifyVoucherBalances(h.tx)).toEqual([]);
      expect(await h.tx.voucherTransaction.count({ where: { voucherId: voucher.id } })).toBe(1);
    });
  });

  it("cumpărătorul: mesajul scris de el se șterge, iar voucherul destinatarului rămâne al destinatarului", async () => {
    await scene(async (h, world) => {
      const { voucher, orderId, buyer } = await buyVoucher(h, world);
      // contul nu se poate șterge cât comanda e nefinalizată
      await transitionOrder(
        h.tx,
        orderId,
        { status: "processing" },
        { type: "order.processing", message: "test" },
        NOW,
      );
      await transitionOrder(
        h.tx,
        orderId,
        { status: "completed" },
        { type: "order.completed", message: "test" },
        NOW,
      );
      await addOrderEvent(h.tx, orderId, { type: "test.note", message: "gata" });
      // un voucher cadou rămas în coș: adresa destinatarului din coș dispare și ea
      await addGift(h, world.owner, 20_000);
      await anonymizeAccount(h.tx, buyer, NOW);
      const after = await h.tx.voucher.findUniqueOrThrow({ where: { id: voucher.id } });
      expect(after).toMatchObject({ issuedToEmail: GIFT.recipientEmail, message: null });
      const line = await h.tx.orderLine.findFirstOrThrow({ where: { orderId } });
      expect(line.giftMessage).toBeNull();
      expect(
        await h.tx.cartItem.count({
          where: { cart: { userId: world.userId }, giftRecipientEmail: { not: null } },
        }),
      ).toBe(0);
    });
  });

  it("un cont cu email neverificat nu poate anonimiza voucherele acelei adrese", async () => {
    await scene(async (h) => {
      const intruder = await userWorld(h, false);
      const { email } = await accountOf(h, intruder.userId);
      const voucher = await makeVoucher(h.tx, 30_000, { email, message: "rămâne" });
      await anonymizeAccount(h.tx, await accountOf(h, intruder.userId), NOW);
      expect(await h.tx.voucher.findUniqueOrThrow({ where: { id: voucher.id } })).toMatchObject({
        issuedToEmail: email,
        message: "rămâne",
      });
    });
  });
});
