import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { runBaseSeed } from "../seed/base-seed";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { seedStoreVouchers } from "./store-vouchers";
import { readVoucherSettings } from "./voucher-settings";

/**
 * Seed-ul magazinului (Faza 15c, §4): `db:seed:store` pornește doar funcția `vouchers`, o singură dată; tratamentul TVA nu îl
 * scrie niciun seed, deci voucherele rămân oprite până îl setează utilizatorul din admin. `db:seed` singur nu pornește nimic.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const clean = <T>(fn: (tx: TestTx) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => {
    await tx.setting.deleteMany({ where: { group: "vouchers" } });
    await tx.featureFlag.deleteMany({ where: { key: "vouchers" } });
    return fn(tx);
  });

const flagOn = async (tx: TestTx) =>
  (await tx.featureFlag.findUnique({ where: { key: "vouchers" } }))?.enabled ?? false;

const taxRows = (tx: TestTx) => tx.setting.count({ where: { key: "vouchers.taxMode" } });

describe("seed-ul voucherelor", () => {
  it("db:seed singur: funcția oprită și niciun rând pentru tratamentul TVA", async () => {
    await clean(async (tx) => {
      await runBaseSeed(tx);
      expect(await flagOn(tx)).toBe(false);
      expect(await taxRows(tx)).toBe(0);
    });
  });

  it("db:seed, apoi db:seed:store: funcția pornită, vouchere tot oprite fiindcă tratamentul TVA lipsește", async () => {
    await clean(async (tx) => {
      await runBaseSeed(tx);
      expect(await seedStoreVouchers(tx)).toBe(true);
      expect(await flagOn(tx)).toBe(true);
      expect(await taxRows(tx)).toBe(0);
      expect(await readVoucherSettings(tx)).toMatchObject({
        taxMode: null,
        sellable: false,
        redeemable: false,
      });
    });
  });

  it("rulările următoare nu repornesc ce a oprit adminul și nu ating tratamentul pus de el", async () => {
    await clean(async (tx) => {
      await runBaseSeed(tx);
      await seedStoreVouchers(tx);
      await tx.featureFlag.update({ where: { key: "vouchers" }, data: { enabled: false } });
      await tx.setting.create({
        data: { key: "vouchers.taxMode", group: "vouchers", value: "single_purpose" },
      });
      await runBaseSeed(tx);
      expect(await seedStoreVouchers(tx)).toBe(false);
      expect(await flagOn(tx)).toBe(false);
      expect((await readVoucherSettings(tx)).taxMode).toBe("single_purpose");
    });
  });
});
