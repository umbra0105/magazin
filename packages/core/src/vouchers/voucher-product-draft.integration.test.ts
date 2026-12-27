import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { createLogger } from "@ecom/shared";
import { AuditService } from "../audit/audit-service";
import { createPrismaAuditStore } from "../audit/prisma-store";
import { ProductService } from "../catalog/product-service";
import { createPrismaProductStore } from "../catalog/product-store";
import { confirmBankTransferPayment } from "../orders/order-payments";
import { PermissionService } from "../rbac/permission-service";
import { NOW, harness, orderOf, type Harness } from "../test-utils/checkout-fixtures";
import {
  addTo,
  destination,
  digitalOnlyInput,
  userWorld,
  type World,
} from "../test-utils/digital-checkout";
import {
  GIFT,
  addGift,
  enableVouchers,
  makeVoucher,
  voucherState,
} from "../test-utils/voucher-fixtures";
import { activateVoucherProduct, findVoucherProduct } from "./voucher-product";
import { createDueVouchers } from "./voucher-purchase";
import { VOUCHER_CONSENT_DEFAULT_VERSION, readVoucherSettings } from "./voucher-settings";

/**
 * Oprirea DOAR a vânzării de vouchere (mini-faza `functii-optionale`, cerința utilizatorului): cu produsul «Voucher cadou» pus
 * «Ciornă» din editorul de produs, voucherul nu mai poate fi cumpărat, iar voucherele deja emise sau deja plătite rămân ale
 * clienților. Ecranul «Funcții» și refuzul de oprire trimit la această cale, deci ea trebuie să rămână adevărată. Pe Postgres real,
 * în tranzacție anulată; produsul se schimbă prin același serviciu ca editorul.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const DEMO_CARD = { code: "demo", mode: "demo" } as const;
const TEXTS = {
  title: "Voucher cadou",
  optionName: "Valoare",
  valueLabel: (priceMinor: number) => `${priceMinor / 100} lei`,
};

const scene = (fn: (h: Harness, world: World) => Promise<void>) =>
  harness(
    async (h) => {
      await enableVouchers(h.tx);
      await fn(h, await userWorld(h));
    },
    { settings: { cardProvider: DEMO_CARD } },
  );

/** Un voucher cumpărat cu transfer bancar, încă neplătit. */
async function buyGift(h: Harness, world: World): Promise<string> {
  await addGift(h, world.owner, 20_000);
  const input = await digitalOnlyInput(world, {
    paymentMethod: "bank_transfer",
    voucherConsent: { accepted: true, version: VOUCHER_CONSENT_DEFAULT_VERSION },
  });
  return (await h.checkout.place(world.owner, input)).orderId;
}

/** Adăugarea în coș a unei valori de voucher, ca din pagina produsului (fără să activeze nimic). */
const addVariant = (h: Harness, world: World, variantId: string) =>
  h.cart.add(world.owner, { variantId, quantity: "minimum", gift: GIFT });

/** Pune produsul «Voucher cadou» în starea dată, ca un administrator din editorul de produs. */
async function setVoucherProductStatus(h: Harness, status: "draft" | "active") {
  const product = (await findVoucherProduct(h.tx))!;
  const user = await h.tx.user.create({
    data: {
      id: `vd_${randomUUID().slice(0, 12)}`,
      name: "Admin",
      email: `vd_${randomUUID().slice(0, 12)}@test.invalid`,
    },
  });
  const role = await h.tx.role.findUniqueOrThrow({ where: { key: "admin" } });
  await h.tx.userRole.create({ data: { userId: user.id, roleId: role.id } });
  const service = new ProductService({
    store: createPrismaProductStore(h.tx),
    audit: new AuditService(createPrismaAuditStore(h.tx)),
    defaultManageStock: async () => false,
    invalidate: () => undefined,
    logger: createLogger({ destination: { write() {} } }),
    now: () => NOW,
  });
  await service.update(await new PermissionService(h.tx).loadSubject(user.id), product.id, {
    status,
  });
  expect((await findVoucherProduct(h.tx))?.status).toBe(status);
}

describe("produsul «Voucher cadou» pus «Ciornă»", () => {
  it("nu mai poate fi cumpărat: nici adăugat în coș, nici plătit dintr-un coș de dinainte", async () => {
    await scene(async (h, world) => {
      const variantId = await addGift(h, world.owner, 20_000);
      const stale = await digitalOnlyInput(world, {
        paymentMethod: "bank_transfer",
        voucherConsent: { accepted: true, version: VOUCHER_CONSENT_DEFAULT_VERSION },
      });
      await setVoucherProductStatus(h, "draft");

      await expect(h.checkout.place(world.owner, stale)).rejects.toMatchObject({
        code: expect.stringMatching(/^ORDER_CART_/),
      });
      expect(await h.tx.order.count({ where: { customerId: world.userId } })).toBe(0);
      const other = await userWorld(h);
      await expect(addVariant(h, other, variantId)).rejects.toMatchObject({
        code: "CART_NOT_SELLABLE",
        details: { reason: "not_sellable" },
      });
      expect((await h.cart.view(other.owner)).lines).toEqual([]);
      // funcția rămâne pornită: doar vânzarea s-a oprit
      expect((await readVoucherSettings(h.tx)).redeemable).toBe(true);
    });
  });

  it("un voucher deja emis se folosește la comandă, iar unul deja cumpărat se emite după plată", async () => {
    await scene(async (h, world) => {
      const issued = await makeVoucher(h.tx, 10_000);
      const pending = await buyGift(h, await userWorld(h));
      await setVoucherProductStatus(h, "draft");

      const { variantId } = await h.product({ price: 30_000 });
      await addTo(world, [{ variantId }]);
      const base = {
        owner: world.owner,
        destination: destination(h),
        paymentMethod: "bank_transfer" as const,
        voucherCode: issued.code,
      };
      const first = await h.checkout.preview(base);
      const pickup = first.shipping!.offers.find((o) => o.kind === "pickup")!;
      const preview = await h.checkout.preview({ ...base, offerCode: pickup.code });
      const input = await h.input(world.owner, {
        paymentMethod: "bank_transfer",
        shippingOfferCode: pickup.code,
        expectedTotalMinor: preview.totals!.totalMinor,
        voucher: { code: issued.code, expectedAmountMinor: preview.voucher!.applied!.amountMinor },
      });
      const placed = await h.checkout.place(world.owner, input);
      expect((await orderOf(h.tx, placed.orderId)).voucherAmountMinor).toBe(10_000);
      expect(await voucherState(h.tx, issued.id)).toEqual(["used", 0]);

      await confirmBankTransferPayment(h.tx, pending, { now: NOW });
      await createDueVouchers(h.tx, { now: NOW });
      const bought = await h.tx.voucher.findFirstOrThrow({ where: { purchasedOrderId: pending } });
      expect([bought.status, bought.balanceMinor]).toEqual(["active", 20_000]);
    });
  });

  it("«Activează vânzarea de vouchere» din Setări îl repune în vânzare", async () => {
    await scene(async (h, world) => {
      const variantId = await addGift(h, world.owner, 20_000);
      await setVoucherProductStatus(h, "draft");
      await activateVoucherProduct(h.tx, TEXTS);
      expect((await findVoucherProduct(h.tx))?.status).toBe("active");
      const other = await userWorld(h);
      await addVariant(h, other, variantId);
      expect((await h.cart.view(other.owner)).lines).toHaveLength(1);
    });
  });
});
