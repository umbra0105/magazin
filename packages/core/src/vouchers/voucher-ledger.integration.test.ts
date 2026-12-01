import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { runBaseSeed } from "../seed/base-seed";
import { codeOf } from "../test-utils/checkout-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import {
  adjustVoucherDown,
  cancelVoucher,
  expireDueVouchers,
  heldForOrder,
  issueVoucher,
  redeemVoucher,
  releaseVoucherHold,
  restoreToVoucher,
  verifyVoucherBalances,
} from "./voucher-ledger";

/**
 * Registrul de vouchere prin serviciu (Faza 15c), pe Postgres real (tranzacție anulată). Ceasul e injectat; datele pleacă din
 * `NOW`, un moment din viitorul bazei (verificarea de expirare ia cel mai târziu dintre ceasul bazei și cel injectat).
 */
const db = getDb();
afterAll(() => db.$disconnect());

const DAY = 86_400_000;
const NOW = new Date("2030-06-15T12:00:00.000Z");
const at = (days: number): Date => new Date(NOW.getTime() + days * DAY);

const run = <T>(fn: (tx: TestTx) => Promise<T>): Promise<T> =>
  inRolledBackTransaction(db, fn) as Promise<T>;

const issue = (tx: TestTx, value = 20_000, over: Record<string, unknown> = {}) =>
  issueVoucher(tx, {
    valueMinor: value,
    expiresAt: at(365),
    prefix: "",
    now: NOW,
    ...over,
  });

const state = async (tx: TestTx, id: string) => {
  const row = await tx.voucher.findUniqueOrThrow({ where: { id } });
  return [row.status, row.balanceMinor] as const;
};

const ledger = async (tx: TestTx, id: string) =>
  (await tx.voucherTransaction.findMany({ where: { voucherId: id }, orderBy: { seq: "asc" } })).map(
    (row) => `${row.type}:${row.amountMinor}:${row.balanceAfterMinor}`,
  );

describe("emiterea", () => {
  it("un voucher cu cod unic, activ, cu soldul egal cu valoarea și rândul de emitere", async () => {
    await run(async (tx) => {
      const made = await issue(tx, 20_000, { email: "d@exemplu.test", message: "La mulți ani" });
      expect(made.code).toMatch(/^[A-HJ-NP-Z2-9]{16}$/);
      expect(made.created).toBe(true);
      expect(await state(tx, made.voucherId)).toEqual(["active", 20_000]);
      expect(await ledger(tx, made.voucherId)).toEqual(["issue:20000:20000"]);
    });
  });

  it("la coliziune de cod se încearcă altul", async () => {
    await run(async (tx) => {
      const first = await issue(tx, 100, { generate: () => "A".repeat(16) });
      const codes = ["A".repeat(16), "A".repeat(16), "B".repeat(16)];
      const second = await issue(tx, 100, { generate: () => codes.shift() as string });
      expect([first.code, second.code]).toEqual(["A".repeat(16), "B".repeat(16)]);
    });
    await run(async (tx) => {
      await issue(tx, 100, { generate: () => "C".repeat(16) });
      expect(await codeOf(issue(tx, 100, { generate: () => "C".repeat(16) }))).toBe(
        "VOUCHER_CODE_COLLISION",
      );
    });
  });

  it("o linie de comandă cumpărată aduce un singur voucher (reluarea îl întoarce pe același)", async () => {
    await run(async (tx) => {
      const purchase = { purchasedOrderId: "o_1", purchasedOrderLineId: `l_${randomUUID()}` };
      const first = await issue(tx, 20_000, purchase);
      const again = await issue(tx, 20_000, purchase);
      expect(again).toMatchObject({ voucherId: first.voucherId, created: false });
      expect(await tx.voucher.count({ where: purchase })).toBe(1);
      expect(await ledger(tx, first.voucherId)).toHaveLength(1);
    });
  });
});

describe("folosirea și eliberarea", () => {
  it("scade suma cerută, cu sold rămas pe același cod; a doua oară pe aceeași comandă nu mai scade", async () => {
    await run(async (tx) => {
      const { voucherId } = await issue(tx, 50_000);
      await redeemVoucher(tx, { voucherId, orderId: "o_1", amountMinor: 30_000, now: NOW });
      await redeemVoucher(tx, { voucherId, orderId: "o_1", amountMinor: 30_000, now: NOW });
      expect(await state(tx, voucherId)).toEqual(["active", 20_000]);
      expect(await heldForOrder(tx, "o_1")).toBe(30_000);
      await redeemVoucher(tx, { voucherId, orderId: "o_2", amountMinor: 20_000, now: NOW });
      expect(await state(tx, voucherId)).toEqual(["used", 0]);
    });
  });

  it.each([
    ["peste sold", {}, 20_001],
    ["după expirare (ceasul injectat trece de dată)", { now: at(366) }, 100],
    ["exact la momentul expirării", { now: at(365) }, 100],
  ] as const)("refuză, fără să scadă «cât mai poate»: %s", async (_name, over, amount) => {
    await run(async (tx) => {
      const { voucherId } = await issue(tx);
      const result = await codeOf(
        redeemVoucher(tx, {
          voucherId,
          orderId: "o_1",
          amountMinor: amount,
          now: NOW,
          ...over,
        }),
      );
      expect(result).toBe("VOUCHER_BALANCE_CHANGED");
      expect(await state(tx, voucherId)).toEqual(["active", 20_000]);
      expect(await ledger(tx, voucherId)).toHaveLength(1);
    });
  });

  it("refuză un voucher expirat după ceasul BAZEI, chiar dacă ceasul aplicației e în urmă", async () => {
    await run(async (tx) => {
      // expirat acum o zi față de ceasul real; aplicația crede că e cu un an în urmă
      const { voucherId } = await issue(tx, 20_000, {
        expiresAt: new Date(Date.now() - DAY),
      });
      expect(
        await codeOf(
          redeemVoucher(tx, {
            voucherId,
            orderId: "o_1",
            amountMinor: 100,
            now: new Date(Date.now() - 365 * DAY),
          }),
        ),
      ).toBe("VOUCHER_BALANCE_CHANGED");
    });
  });

  it("refuză un voucher anulat", async () => {
    await run(async (tx) => {
      const { voucherId } = await issue(tx);
      await cancelVoucher(tx, { voucherId, reason: "fraudă", actorId: "u_a", now: NOW });
      expect(
        await codeOf(redeemVoucher(tx, { voucherId, orderId: "o_1", amountMinor: 1, now: NOW })),
      ).toBe("VOUCHER_BALANCE_CHANGED");
    });
  });

  it("eliberarea întoarce exact ce e reținut, o singură dată; o nouă folosire e posibilă", async () => {
    await run(async (tx) => {
      const { voucherId } = await issue(tx, 50_000);
      await redeemVoucher(tx, { voucherId, orderId: "o_1", amountMinor: 30_000, now: NOW });
      expect(await releaseVoucherHold(tx, { orderId: "o_1", now: NOW })).toBe(30_000);
      expect(await releaseVoucherHold(tx, { orderId: "o_1", now: NOW })).toBe(0);
      expect(await state(tx, voucherId)).toEqual(["active", 50_000]);
      await redeemVoucher(tx, { voucherId, orderId: "o_1", amountMinor: 30_000, now: NOW });
      expect(await releaseVoucherHold(tx, { orderId: "o_1", now: NOW })).toBe(30_000);
      expect(await ledger(tx, voucherId)).toEqual([
        "issue:50000:50000",
        "redeem:-30000:20000",
        "release:30000:50000",
        "redeem:-30000:20000",
        "release:30000:50000",
      ]);
      expect(await releaseVoucherHold(tx, { orderId: "o_fără", now: NOW })).toBe(0);
    });
  });

  it("eliberarea pe un voucher expirat între timp: valoarea se pierde și rămâne în registru", async () => {
    await run(async (tx) => {
      const { voucherId } = await issue(tx, 50_000);
      await redeemVoucher(tx, { voucherId, orderId: "o_1", amountMinor: 30_000, now: NOW });
      await releaseVoucherHold(tx, { orderId: "o_1", now: at(400) });
      expect(await state(tx, voucherId)).toEqual(["expired", 0]);
      expect(await ledger(tx, voucherId)).toEqual([
        "issue:50000:50000",
        "redeem:-30000:20000",
        "release:30000:50000",
        "expire:-50000:0",
      ]);
      expect(await heldForOrder(tx, "o_1")).toBe(0);
    });
  });

  it("eliberarea pe un voucher anulat nu readuce nimic", async () => {
    await run(async (tx) => {
      const { voucherId } = await issue(tx, 50_000);
      await redeemVoucher(tx, { voucherId, orderId: "o_1", amountMinor: 30_000, now: NOW });
      await cancelVoucher(tx, { voucherId, reason: "fraudă", actorId: "u_a", now: NOW });
      expect(await releaseVoucherHold(tx, { orderId: "o_1", now: NOW })).toBe(0);
      expect(await state(tx, voucherId)).toEqual(["cancelled", 0]);
    });
  });
});

describe("restituirea după vânzare (retur, anulare, card rambursat integral)", () => {
  const sold = async (tx: TestTx) => {
    const { voucherId } = await issue(tx, 50_000);
    await redeemVoucher(tx, { voucherId, orderId: "o_1", amountMinor: 30_000, now: NOW });
    return voucherId;
  };
  const restore = (tx: TestTx, amountMinor: number, key: string, now = NOW) =>
    restoreToVoucher(tx, { orderId: "o_1", amountMinor, sourceKey: key, now });

  it("întoarce pe ACELAȘI voucher, cu aceeași cheie o singură dată, cel mult cât s-a folosit", async () => {
    await run(async (tx) => {
      const voucherId = await sold(tx);
      expect(await restore(tx, 10_000, "ret:1")).toEqual({
        restoredMinor: 10_000,
        forfeitedMinor: 0,
      });
      expect(await restore(tx, 10_000, "ret:1")).toEqual({
        restoredMinor: 10_000,
        forfeitedMinor: 0,
      });
      expect(await state(tx, voucherId)).toEqual(["active", 30_000]);
      // mai mult decât a rămas din cei 300,00 folosiți: se oprește la rest
      expect(await restore(tx, 99_999, "ret:2")).toEqual({
        restoredMinor: 20_000,
        forfeitedMinor: 0,
      });
      expect(await restore(tx, 1, "ret:3")).toEqual({ restoredMinor: 0, forfeitedMinor: 0 });
      expect(await state(tx, voucherId)).toEqual(["active", 50_000]);
      expect((await tx.voucher.findUniqueOrThrow({ where: { id: voucherId } })).expiresAt).toEqual(
        at(365),
      );
    });
  });

  it("voucher expirat: nimic nu se restituie; suma apare ca pierdută în registru, o singură dată", async () => {
    await run(async (tx) => {
      const voucherId = await sold(tx);
      expect(await restore(tx, 10_000, "ret:1", at(400))).toEqual({
        restoredMinor: 0,
        forfeitedMinor: 10_000,
      });
      expect(await restore(tx, 10_000, "ret:1", at(400))).toEqual({
        restoredMinor: 0,
        forfeitedMinor: 10_000,
      });
      expect(await state(tx, voucherId)).toEqual(["expired", 0]);
      // restul de 200,00 nefolosit se pierde odată cu expirarea
      expect(await ledger(tx, voucherId)).toEqual([
        "issue:50000:50000",
        "redeem:-30000:20000",
        "refund:10000:30000",
        "expire:-30000:0",
      ]);
    });
  });

  it("voucher anulat: nimic nu se restituie și nu se scrie nimic", async () => {
    await run(async (tx) => {
      const voucherId = await sold(tx);
      await cancelVoucher(tx, { voucherId, reason: "fraudă", actorId: "u_a", now: NOW });
      expect(await restore(tx, 10_000, "ret:1")).toEqual({
        restoredMinor: 0,
        forfeitedMinor: 10_000,
      });
      expect(await ledger(tx, voucherId)).toHaveLength(3);
    });
  });

  it("o comandă fără voucher: nimic", async () => {
    await run(async (tx) => {
      expect(await restore(tx, 100, "ret:1")).toEqual({ restoredMinor: 0, forfeitedMinor: 0 });
    });
  });
});

describe("administrarea", () => {
  it("ajustarea e doar în minus, cu motiv; creșterea e refuzată", async () => {
    await run(async (tx) => {
      const { voucherId } = await issue(tx);
      const adjust = (deltaMinor: number, reason = "eroare de emitere", key = randomUUID()) =>
        adjustVoucherDown(tx, { voucherId, deltaMinor, reason, actorId: "u_a", key, now: NOW });
      expect(await codeOf(adjust(1))).toBe("VOUCHER_INCREASE_REFUSED");
      await expect(adjust(500)).rejects.toThrow("Voucher gratuit: funcție amânată");
      expect(await codeOf(adjust(0))).toBe("VOUCHER_ADJUST_INVALID");
      expect(await codeOf(adjust(-20_001))).toBe("VOUCHER_ADJUST_INVALID");
      expect(await codeOf(adjust(-100, "  "))).toBe("VOUCHER_REASON_REQUIRED");
      const key = randomUUID();
      await adjust(-5_000, "eroare", key);
      await adjust(-5_000, "eroare", key);
      expect(await state(tx, voucherId)).toEqual(["active", 15_000]);
      await adjust(-15_000);
      expect(await state(tx, voucherId)).toEqual(["used", 0]);
    });
  });

  it("anularea aduce soldul la 0, e idempotentă și cere motiv", async () => {
    await run(async (tx) => {
      const { voucherId } = await issue(tx);
      const cancel = (reason = "cerere") =>
        cancelVoucher(tx, { voucherId, reason, actorId: "u_a", now: NOW });
      expect(await codeOf(cancel(" "))).toBe("VOUCHER_REASON_REQUIRED");
      expect(await cancel()).toEqual({ alreadyCancelled: false, removedMinor: 20_000 });
      expect(await cancel()).toEqual({ alreadyCancelled: true, removedMinor: 0 });
      expect(await state(tx, voucherId)).toEqual(["cancelled", 0]);
      expect(
        await codeOf(
          adjustVoucherDown(tx, {
            voucherId,
            deltaMinor: -1,
            reason: "x",
            actorId: "u_a",
            key: randomUUID(),
            now: NOW,
          }),
        ),
      ).toBe("VOUCHER_STATE_INVALID");
    });
  });

  it("un voucher necunoscut: eroare clară", async () => {
    await run(async (tx) => {
      expect(
        await codeOf(
          cancelVoucher(tx, { voucherId: "nu-exista", reason: "x", actorId: "a", now: NOW }),
        ),
      ).toBe("VOUCHER_NOT_FOUND");
    });
  });
});

describe("expirarea (jobul)", () => {
  it("expiră doar voucherele ajunse la termen și cu sold, o singură dată", async () => {
    await run(async (tx) => {
      const before = await tx.voucher.count({ where: { status: "expired" } });
      const due = await issue(tx, 20_000, { expiresAt: at(10) });
      const later = await issue(tx, 20_000, { expiresAt: at(40) });
      const used = await issue(tx, 20_000, { expiresAt: at(10) });
      await redeemVoucher(tx, {
        voucherId: used.voucherId,
        orderId: "o_u",
        amountMinor: 20_000,
        now: NOW,
      });
      const first = await expireDueVouchers(tx, { now: at(10) });
      expect(first.vouchers).toBeGreaterThanOrEqual(1);
      await expireDueVouchers(tx, { now: at(10) });
      expect(await state(tx, due.voucherId)).toEqual(["expired", 0]);
      expect(await state(tx, later.voucherId)).toEqual(["active", 20_000]);
      expect(await state(tx, used.voucherId)).toEqual(["used", 0]);
      expect(await ledger(tx, due.voucherId)).toEqual(["issue:20000:20000", "expire:-20000:0"]);
      expect(await tx.voucher.count({ where: { status: "expired" } })).toBe(
        before + first.vouchers,
      );
    });
  });
});

describe("soldul păstrat = soldul recalculat din registru", () => {
  it("după o serie de operații, verificarea nu găsește diferențe pe voucherele create aici", async () => {
    await run(async (tx) => {
      const ids: string[] = [];
      for (let i = 0; i < 5; i++) {
        const { voucherId } = await issue(tx, 10_000 + i);
        ids.push(voucherId);
        await redeemVoucher(tx, {
          voucherId,
          orderId: `o_v${i}`,
          amountMinor: 3_000 + i,
          now: NOW,
        });
        if (i % 2 === 0) await releaseVoucherHold(tx, { orderId: `o_v${i}`, now: NOW });
        else
          await restoreToVoucher(tx, {
            orderId: `o_v${i}`,
            amountMinor: 1_001,
            sourceKey: `s${i}`,
            now: NOW,
          });
      }
      const wrong = (await verifyVoucherBalances(tx)).filter((row) => ids.includes(row.voucherId));
      expect(wrong).toEqual([]);
      for (const id of ids) {
        const voucher = await tx.voucher.findUniqueOrThrow({ where: { id } });
        const sum = await tx.voucherTransaction.aggregate({
          where: { voucherId: id },
          _sum: { amountMinor: true },
        });
        expect(sum._sum.amountMinor).toBe(voucher.balanceMinor);
      }
    });
  });
});

describe("seed", () => {
  it("seed-ul de bază nu scrie niciun rând pentru poarta fiscală; flag-ul rămâne oprit", async () => {
    await run(async (tx) => {
      await tx.setting.deleteMany({ where: { key: { startsWith: "vouchers." } } });
      await tx.featureFlag.deleteMany({ where: { key: "vouchers" } });
      await runBaseSeed(tx);
      expect(await tx.setting.findUnique({ where: { key: "vouchers.taxMode" } })).toBeNull();
      expect(
        await tx.setting.findUnique({ where: { key: "vouchers.validityDays" } }),
      ).not.toBeNull();
      expect(await tx.featureFlag.findUnique({ where: { key: "vouchers" } })).toMatchObject({
        enabled: false,
      });
    });
  });
});
