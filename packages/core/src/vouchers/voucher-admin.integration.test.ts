import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { toCsv } from "../catalog/import/import-csv";
import { NOW, harness, type Harness } from "../test-utils/checkout-fixtures";
import { enableVouchers, makeVoucher } from "../test-utils/voucher-fixtures";
import { inTx } from "../db-tx";
import {
  getAdminVoucher,
  listAdminVouchers,
  revealVoucherCode,
  voucherDebtRows,
  voucherDebtReport,
} from "./voucher-admin";
import { formatVoucherCode } from "./voucher-codes";
import {
  adjustVoucherDown,
  cancelVoucher,
  expireDueVouchers,
  redeemVoucher,
} from "./voucher-ledger";

/**
 * Ecranele de administrare ale voucherelor (Faza 15c, D16 și D18), pe Postgres real (tranzacție anulată): lista și fișa nu
 * conțin codul întreg, căutarea nu primește coduri, iar raportul «datorie în vouchere» iese din registru și se potrivește cu
 * soldurile păstrate.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const DAY = 86_400_000;

const scene = (fn: (h: Harness) => Promise<void>) =>
  harness(async (h) => {
    await enableVouchers(h.tx);
    // lista și raportul numără tot: se pornește de la o bază fără vouchere (tranzacția se anulează)
    await h.tx.voucher.deleteMany({ where: { orders: { none: {} } } });
    await fn(h);
  });

const redeem = (h: Harness, voucherId: string, amountMinor: number, at = NOW) =>
  inTx(h.tx, (tx) =>
    redeemVoucher(tx, { voucherId, orderId: `o_${randomUUID()}`, amountMinor, now: at }),
  );

describe("lista și fișa voucherelor", () => {
  it("arată codul mascat, soldul, starea și destinatarul; filtrează după stare, email și ultimele 4 caractere", async () => {
    await scene(async (h) => {
      const a = await makeVoucher(h.tx, 20_000, { email: "ana@exemplu.test" });
      const b = await makeVoucher(h.tx, 50_000, { email: "bogdan@exemplu.test" });
      await redeem(h, b.id, 50_000);
      const all = await listAdminVouchers(h.tx, { page: 1, pageSize: 20 });
      expect(all.total).toBe(2);
      const first = all.rows.find((r) => r.id === a.id)!;
      expect(first).toMatchObject({
        maskedCode: `••••-••••-••••-${a.code.slice(-4)}`,
        status: "active",
        balanceMinor: 20_000,
        initialValueMinor: 20_000,
        recipientEmail: "ana@exemplu.test",
      });
      expect(JSON.stringify(all)).not.toContain(a.code);
      expect(JSON.stringify(all)).not.toContain(b.code);
      const ids = async (query: object) =>
        (await listAdminVouchers(h.tx, { page: 1, pageSize: 20, ...query })).rows.map((r) => r.id);
      expect(await ids({ status: "used" })).toEqual([b.id]);
      expect(await ids({ from: new Date(NOW.getTime() + 60_000) })).toEqual([]);
      expect(await ids({ to: new Date(NOW.getTime() - 60_000) })).toEqual([]);
      expect(await ids({ search: "ANA@" })).toEqual([a.id]);
      expect(await ids({ search: b.code.slice(-4).toLowerCase() })).toContain(b.id);
    });
  });

  it("căutarea nu găsește după codul întreg (el n-ar trebui să ajungă într-o adresă)", async () => {
    await scene(async (h) => {
      const a = await makeVoucher(h.tx, 20_000);
      for (const search of [a.code, formatVoucherCode(a.code), a.code.slice(0, 8)]) {
        expect((await listAdminVouchers(h.tx, { page: 1, pageSize: 20, search })).total).toBe(0);
      }
    });
  });

  it("fișa are registrul cu soldul după fiecare mișcare, fără codul întreg", async () => {
    await scene(async (h) => {
      const a = await makeVoucher(h.tx, 20_000, { email: "ana@exemplu.test", message: "Salut" });
      await redeem(h, a.id, 5_000);
      await inTx(h.tx, (tx) =>
        adjustVoucherDown(tx, {
          voucherId: a.id,
          deltaMinor: -1_000,
          reason: "corectură",
          actorId: "u_admin",
          key: randomUUID(),
          now: NOW,
        }),
      );
      const detail = (await getAdminVoucher(h.tx, a.id, NOW))!;
      expect(detail.movements.map((m) => [m.type, m.amountMinor, m.balanceAfterMinor])).toEqual([
        ["issue", 20_000, 20_000],
        ["redeem", -5_000, 15_000],
        ["adjust", -1_000, 14_000],
      ]);
      expect(detail).toMatchObject({
        balanceMinor: 14_000,
        message: "Salut",
        canAdjust: true,
        canCancel: true,
        canWithdraw: false,
      });
      expect(JSON.stringify(detail)).not.toContain(a.code);
      expect(await getAdminVoucher(h.tx, "nu-exista", NOW)).toBeNull();
    });
  });

  it("«Arată codul» îl dă formatat; un voucher inexistent e refuzat fără detalii", async () => {
    await scene(async (h) => {
      const a = await makeVoucher(h.tx, 20_000);
      expect(await revealVoucherCode(h.tx, a.id)).toBe(formatVoucherCode(a.code));
      await expect(revealVoucherCode(h.tx, "nu-exista")).rejects.toMatchObject({
        code: "VOUCHER_NOT_FOUND",
      });
    });
  });
});

describe("raportul «datorie în vouchere»", () => {
  it("soldurile active pe luna expirării, ce a expirat și ce s-a folosit în perioadă, potrivite cu soldurile păstrate", async () => {
    await scene(async (h) => {
      const june = await makeVoucher(h.tx, 20_000, { expiresInDays: 10 });
      const july = await makeVoucher(h.tx, 50_000, { expiresInDays: 40 });
      const gone = await makeVoucher(h.tx, 12_100, { expiresInDays: 5 });
      const dead = await makeVoucher(h.tx, 30_000, { expiresInDays: 40 });
      await redeem(h, july.id, 10_000);
      await inTx(h.tx, (tx) =>
        cancelVoucher(tx, { voucherId: dead.id, reason: "test", actorId: "u_admin", now: NOW }),
      );
      await expireDueVouchers(h.tx, { now: new Date(NOW.getTime() + 6 * DAY), ids: [gone.id] });
      const report = await voucherDebtReport(h.tx, {
        from: new Date(NOW.getTime() - DAY),
        to: new Date(NOW.getTime() + 7 * DAY),
        timeZone: "Europe/Bucharest",
      });
      expect(report.byExpiryMonth).toEqual([
        { month: "2030-06", vouchers: 1, balanceMinor: 20_000 },
        { month: "2030-07", vouchers: 1, balanceMinor: 40_000 },
      ]);
      expect(report.activeMinor).toBe(60_000);
      // 121,00 lei cu TVA 21% → 100,00 fără TVA
      expect(report.expired).toEqual({ grossMinor: 12_100, netMinor: 10_000 });
      expect(report.usedMinor).toBe(10_000);
      expect(report.mismatches).toBe(0);
      expect(june.id).toBeTruthy();
    });
  });

  it("o eliberare sau o restituire scade ce s-a folosit în perioadă", async () => {
    await scene(async (h) => {
      const a = await makeVoucher(h.tx, 20_000);
      await redeem(h, a.id, 5_000);
      await h.tx.voucherTransaction.create({
        data: {
          voucherId: a.id,
          type: "release",
          amountMinor: 2_000,
          orderId: (
            await h.tx.voucherTransaction.findFirstOrThrow({
              where: { voucherId: a.id, type: "redeem" },
            })
          ).orderId,
          idempotencyKey: `release:${randomUUID()}`,
          createdAt: NOW,
        },
      });
      const report = await voucherDebtReport(h.tx, {
        from: new Date(NOW.getTime() - DAY),
        to: new Date(NOW.getTime() + DAY),
        timeZone: "Europe/Bucharest",
      });
      expect(report.usedMinor).toBe(3_000);
    });
  });

  it("CSV-ul trece prin funcția comună (antet în română, fără coduri)", async () => {
    await scene(async (h) => {
      const a = await makeVoucher(h.tx, 20_000, { email: "ana@exemplu.test" });
      const report = await voucherDebtReport(h.tx, {
        from: new Date(NOW.getTime() - DAY),
        to: new Date(NOW.getTime() + DAY),
        timeZone: "Europe/Bucharest",
      });
      const csv = new TextDecoder("utf-16le").decode(toCsv(voucherDebtRows(report)));
      expect(csv).toContain("Datorie în vouchere");
      expect(csv).toContain("Luna expirării");
      expect(csv).not.toContain(a.code);
      expect(csv).not.toContain("ana@exemplu.test");
    });
  });
});
