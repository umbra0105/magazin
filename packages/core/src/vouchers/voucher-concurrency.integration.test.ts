import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { inTx } from "../db-tx";
import {
  cancelVoucher,
  expireDueVouchers,
  issueVoucher,
  redeemVoucher,
  releaseVoucherHold,
  restoreToVoucher,
  verifyVoucherBalances,
} from "./voucher-ledger";

/**
 * Concurența registrului de vouchere pe Postgres REAL, cu date COMISE și conexiuni separate (CLAUDE.md: concurența intră din
 * punctul care introduce rezervarea). Fiecare scenariu se repetă în mai multe runde. Voucherele create se șterg la sfârșit (cu
 * ele, registrul lor).
 */
const db = getDb();
const created: string[] = [];
const ROUNDS = 12;
const DAY = 86_400_000;

afterAll(async () => {
  await db.voucher.deleteMany({ where: { id: { in: created } } });
  await db.$disconnect();
});

const make = async (value = 20_000, expiresAt = new Date(Date.now() + 30 * DAY)) => {
  const made = await inTx(db, (tx) =>
    issueVoucher(tx, { valueMinor: value, expiresAt, prefix: "", now: new Date() }),
  );
  created.push(made.voucherId);
  return made.voucherId;
};

const outcome = async (work: Promise<unknown>): Promise<string> => {
  try {
    await work;
    return "ok";
  } catch (error) {
    return (error as { code?: string }).code ?? (error as Error).message;
  }
};

const redeem = (voucherId: string, orderId: string, amountMinor: number) =>
  inTx(db, (tx) => redeemVoucher(tx, { voucherId, orderId, amountMinor, now: new Date() }));

const balance = async (id: string) =>
  (await db.voucher.findUniqueOrThrow({ where: { id } })).balanceMinor;

const consistent = async (ids: string[]) => {
  const wrong = (await verifyVoucherBalances(db)).filter((row) => ids.includes(row.voucherId));
  expect(wrong).toEqual([]);
};

const order = (round: number, name: string) => `o_conc_${Date.now()}_${round}_${name}`;

describe("cereri simultane pe același voucher", () => {
  it("sold pentru o singură comandă: una reușește, cealaltă primește «soldul s-a schimbat»", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const id = await make(20_000);
      const results = await Promise.all([
        outcome(redeem(id, order(round, "a"), 20_000)),
        outcome(redeem(id, order(round, "b"), 20_000)),
      ]);
      expect(results.sort()).toEqual(["VOUCHER_BALANCE_CHANGED", "ok"]);
      expect(await balance(id)).toBe(0);
      await consistent([id]);
    }
  });

  it("două sume parțiale care împreună depășesc soldul: soldul nu ajunge negativ", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const id = await make(20_000);
      const results = await Promise.all([
        outcome(redeem(id, order(round, "a"), 15_000)),
        outcome(redeem(id, order(round, "b"), 15_000)),
        outcome(redeem(id, order(round, "c"), 4_000)),
      ]);
      const left = await balance(id);
      expect(left).toBeGreaterThanOrEqual(0);
      const taken =
        (results[0] === "ok" ? 15_000 : 0) +
        (results[1] === "ok" ? 15_000 : 0) +
        (results[2] === "ok" ? 4_000 : 0);
      expect(left).toBe(20_000 - taken);
      expect(results.slice(0, 2).filter((r) => r === "ok")).toHaveLength(1);
      await consistent([id]);
    }
  });

  it("folosire simultană cu anularea din admin: niciodată folosit după anulare, soldul rămâne 0", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const id = await make(20_000);
      const [used, cancelled] = await Promise.all([
        outcome(redeem(id, order(round, "a"), 5_000)),
        outcome(
          inTx(db, (tx) =>
            cancelVoucher(tx, { voucherId: id, reason: "test", actorId: "u_a", now: new Date() }),
          ),
        ),
      ]);
      expect(cancelled).toBe("ok");
      expect(["ok", "VOUCHER_BALANCE_CHANGED"]).toContain(used);
      const rows = await db.voucherTransaction.findMany({
        where: { voucherId: id },
        orderBy: { seq: "asc" },
      });
      // după anulare nu mai urmează nimic
      expect(rows.at(-1)?.type).toBe("cancel");
      expect(await balance(id)).toBe(0);
      await consistent([id]);
    }
  });

  it("folosire simultană cu expirarea de către job", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      // expiră peste 40 de zile după ceasul real; jobul rulează «ca peste 60 de zile»
      const id = await make(20_000, new Date(Date.now() + 40 * DAY));
      const [used, job] = await Promise.all([
        outcome(redeem(id, order(round, "a"), 5_000)),
        outcome(expireDueVouchers(db, { now: new Date(Date.now() + 60 * DAY), ids: [id] })),
      ]);
      expect(job).toBe("ok");
      expect(["ok", "VOUCHER_BALANCE_CHANGED"]).toContain(used);
      const voucher = await db.voucher.findUniqueOrThrow({ where: { id } });
      expect([voucher.status, voucher.balanceMinor]).toEqual(["expired", 0]);
      await consistent([id]);
    }
  });

  it("două eliberări ale aceleiași rezervări: o singură restituire", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const id = await make(20_000);
      const orderId = order(round, "a");
      await redeem(id, orderId, 12_000);
      const release = () => inTx(db, (tx) => releaseVoucherHold(tx, { orderId, now: new Date() }));
      const results = await Promise.all([release(), release(), release()]);
      expect(results.sort((a, b) => a - b)).toEqual([0, 0, 12_000]);
      expect(await balance(id)).toBe(20_000);
      expect(await db.voucherTransaction.count({ where: { voucherId: id, type: "release" } })).toBe(
        1,
      );
      await consistent([id]);
    }
  });

  it("două restituiri simultane ale aceleiași surse: o singură restituire pe sold", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const id = await make(20_000);
      const orderId = order(round, "a");
      await redeem(id, orderId, 12_000);
      const restore = () =>
        inTx(db, (tx) =>
          restoreToVoucher(tx, {
            orderId,
            amountMinor: 12_000,
            sourceKey: `full:${orderId}`,
            now: new Date(),
          }),
        );
      const results = await Promise.all([outcome(restore()), outcome(restore())]);
      expect(results).toEqual(["ok", "ok"]);
      expect(await balance(id)).toBe(20_000);
      expect(await db.voucherTransaction.count({ where: { voucherId: id, type: "refund" } })).toBe(
        1,
      );
      await consistent([id]);
    }
  });

  it("două rulări ale jobului de expirare: o singură expirare", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const id = await make(20_000, new Date(Date.now() + 40 * DAY));
      const job = () => expireDueVouchers(db, { now: new Date(Date.now() + 60 * DAY), ids: [id] });
      const results = await Promise.all([job(), job()]);
      expect(results.map((r) => r.vouchers).sort()).toEqual([0, 1]);
      expect(await db.voucherTransaction.count({ where: { voucherId: id, type: "expire" } })).toBe(
        1,
      );
      await consistent([id]);
    }
  });
});
