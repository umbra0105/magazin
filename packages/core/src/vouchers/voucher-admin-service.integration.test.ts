import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb, type PrismaClient } from "@ecom/db";
import { AuditService } from "../audit/audit-service";
import { createPrismaAuditStore } from "../audit/prisma-store";
import { DEFAULT_ROLES, type PermissionKey } from "../rbac/catalog";
import type { PermissionSubject } from "../rbac/can";
import { NOW, codeOf, harness, type Harness } from "../test-utils/checkout-fixtures";
import {
  VOUCHER_TEXTS,
  enableVouchers,
  makeVoucher,
  voucherState,
} from "../test-utils/voucher-fixtures";
import { VoucherAdminService } from "./voucher-admin-service";
import { formatVoucherCode } from "./voucher-codes";

/**
 * Permisiunile și auditul acțiunilor de admin pe vouchere (Faza 15c, D18), pe Postgres real (tranzacție anulată, deci și
 * rândurile de audit dispar): fiecare acțiune e refuzată fără permisiunea ei, iar auditul nu conține codul, adresa
 * destinatarului, mesajul sau textul motivului.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const SECRET = {
  email: "destinatar@exemplu.test",
  message: "Mesaj personal",
  reason: "Motiv text",
};

const subject = (permissions: readonly string[]): PermissionSubject => ({
  userId: "u_admin",
  email: "admin@exemplu.test",
  roles: ["test"],
  // `admin.access` e poarta oricărei acțiuni de admin
  permissions: new Set(["admin.access", ...permissions] as PermissionKey[]),
});
const roleSubject = (key: string) => subject(DEFAULT_ROLES.find((r) => r.key === key)!.permissions);

const serviceOf = (h: Harness) =>
  new VoucherAdminService({
    db: h.tx as unknown as PrismaClient,
    audit: new AuditService(createPrismaAuditStore(h.tx as unknown as PrismaClient)),
    now: () => NOW,
    refundDeps: {
      db: h.tx,
      getProvider: async () => null,
      now: () => NOW,
      readLimitMinor: async () => null,
    },
  });

const scene = (
  fn: (h: Harness, s: VoucherAdminService, v: { id: string; code: string }) => Promise<void>,
) =>
  harness(async (h) => {
    await enableVouchers(h.tx);
    const voucher = await makeVoucher(h.tx, 20_000, {
      email: SECRET.email,
      message: SECRET.message,
    });
    await fn(h, serviceOf(h), voucher);
  });

type Action = (s: VoucherAdminService, who: PermissionSubject | null, id: string) => unknown;

const ACTIONS: Array<[string, PermissionKey[], Action]> = [
  ["lista", ["vouchers.view"], (s, who) => s.list(who, { page: 1, pageSize: 10 })],
  ["fișa", ["vouchers.view"], (s, who, id) => s.detail(who, id)],
  ["raportul", ["vouchers.view"], (s, who) => s.debtReport(who, { from: NOW, to: NOW })],
  ["exportul", ["vouchers.report.export"], (s, who) => s.debtExport(who, { from: NOW, to: NOW })],
  ["arată codul", ["vouchers.reveal_code"], (s, who, id) => s.reveal(who, id)],
  [
    "ajustarea",
    ["vouchers.adjust"],
    (s, who, id) =>
      s.adjust(who, {
        voucherId: id,
        amountMinor: 100,
        reason: SECRET.reason,
        requestKey: randomUUID(),
      }),
  ],
  [
    "anularea",
    ["vouchers.cancel"],
    (s, who, id) => s.cancel(who, { voucherId: id, reason: SECRET.reason }),
  ],
  [
    "retragerea",
    ["vouchers.cancel", "payments.refund"],
    (s, who, id) => s.withdraw(who, { voucherId: id }),
  ],
  ["activarea vânzării", ["vouchers.configure"], (s, who) => s.activateSale(who, VOUCHER_TEXTS)],
];

describe("permisiunile verificate pe server", () => {
  it.each(ACTIONS)(
    "%s: refuzată fără autentificare și fără fiecare permisiune cerută",
    async (_name, needed, act) => {
      await scene(async (h, service, voucher) => {
        const everything = [...DEFAULT_ROLES.find((r) => r.key === "owner")!.permissions];
        for (const who of [
          null,
          ...needed.map((missing) => subject(everything.filter((p) => p !== missing))),
        ]) {
          await expect(async () => act(service, who, voucher.id)).rejects.toMatchObject({
            code: expect.stringMatching(/FORBIDDEN|UNAUTHENTICATED/),
          });
        }
        expect(await voucherState(h.tx, voucher.id)).toEqual(["active", 20_000]);
      });
    },
  );

  it("rolurile implicite: suportul doar vede; contabilul vede și exportă; codul îl arată doar Owner și Admin", () => {
    const rolesWith = (permission: PermissionKey) =>
      DEFAULT_ROLES.filter((r) => r.permissions.includes(permission)).map((r) => r.key);
    expect(rolesWith("vouchers.view")).toEqual([
      "owner",
      "admin",
      "manager",
      "support",
      "accountant",
    ]);
    expect(rolesWith("vouchers.report.export")).toEqual([
      "owner",
      "admin",
      "manager",
      "accountant",
    ]);
    expect(rolesWith("vouchers.adjust")).toEqual(["owner", "admin", "manager"]);
    expect(rolesWith("vouchers.cancel")).toEqual(["owner", "admin", "manager"]);
    expect(rolesWith("vouchers.reveal_code")).toEqual(["owner", "admin"]);
    expect(rolesWith("vouchers.configure")).toEqual(["owner", "admin"]);
  });
});

describe("datele arătate și auditul", () => {
  it("fără drept la date personale, adresa e mascată și mesajul lipsește", async () => {
    await scene(async (_h, service, voucher) => {
      const who = subject(["vouchers.view"]);
      const detail = await service.detail(who, voucher.id);
      expect(detail!.recipientEmail).not.toBe(SECRET.email);
      expect(detail!.message).toBeNull();
      const list = await service.list(who, { page: 1, pageSize: 100 });
      expect(JSON.stringify(list)).not.toContain(SECRET.email);
      const full = await service.detail(roleSubject("manager"), voucher.id);
      expect(full).toMatchObject({ recipientEmail: SECRET.email, message: SECRET.message });
    });
  });

  it("«Arată codul», ajustarea și anularea se scriu în audit fără cod, adresă, mesaj sau motiv", async () => {
    await scene(async (h, service, voucher) => {
      const owner = roleSubject("owner");
      expect(await service.reveal(owner, voucher.id)).toBe(formatVoucherCode(voucher.code));
      await service.adjust(owner, {
        voucherId: voucher.id,
        amountMinor: 500,
        reason: SECRET.reason,
        requestKey: randomUUID(),
      });
      await service.cancel(owner, { voucherId: voucher.id, reason: SECRET.reason });
      const rows = await h.tx.auditLog.findMany({ where: { entityId: voucher.id } });
      expect(rows.map((r) => r.action).sort()).toEqual([
        "voucher.adjust",
        "voucher.cancel",
        "voucher.reveal_code",
      ]);
      const text = JSON.stringify(rows);
      for (const secret of [
        voucher.code,
        formatVoucherCode(voucher.code),
        voucher.code.slice(-4),
        SECRET.email,
        SECRET.message,
        SECRET.reason,
      ]) {
        expect(text).not.toContain(secret);
      }
    });
  });

  it("o creștere a soldului nu există: suma de scăzut trebuie să fie pozitivă", async () => {
    await scene(async (h, service, voucher) => {
      const bad = service.adjust(roleSubject("owner"), {
        voucherId: voucher.id,
        amountMinor: -500,
        reason: SECRET.reason,
        requestKey: randomUUID(),
      });
      expect(await codeOf(bad)).toBe("VOUCHER_INCREASE_REFUSED");
      expect(await voucherState(h.tx, voucher.id)).toEqual(["active", 20_000]);
    });
  });

  it("vânzarea nu se poate activa cât tratamentul fiscal nu e setat", async () => {
    await scene(async (h, service) => {
      await enableVouchers(h.tx, { taxMode: null });
      expect(await codeOf(service.activateSale(roleSubject("owner"), VOUCHER_TEXTS))).toBe(
        "VOUCHER_UNAVAILABLE",
      );
      expect(await h.tx.product.count({ where: { isGiftVoucher: true } })).toBe(0);
    });
  });
});
