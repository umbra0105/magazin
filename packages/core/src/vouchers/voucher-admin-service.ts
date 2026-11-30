import { z } from "zod";
import type { PrismaClient } from "@ecom/db";
import { ValidationError } from "@ecom/shared";
import type { AuditService } from "../audit/audit-service";
import { maskEmail } from "../customers/customer-group-service";
import { inTx } from "../db-tx";
import type { OrderRefundDeps } from "../payments/order-refund";
import { settingGroups } from "../settings/registry";
import { assertCan, can, type PermissionSubject } from "../rbac/can";
import type { PermissionKey } from "../rbac/catalog";
import {
  getAdminVoucher,
  listAdminVouchers,
  revealVoucherCode,
  voucherDebtReport,
  voucherDebtRows,
  type AdminVoucherDetail,
  type AdminVoucherQuery,
  type AdminVoucherRow,
  type VoucherDebtReport,
} from "./voucher-admin";
import { adjustVoucherDown, cancelVoucher } from "./voucher-ledger";
import { activateVoucherProduct, type VoucherProductTexts } from "./voucher-product";
import { withdrawVoucher } from "./voucher-purchase";

/**
 * Voucherele în admin (Faza 15c, D18), cu permisiunile verificate AICI, pe server:
 *  - `vouchers.view`: lista, fișa și raportul «datorie în vouchere»; adresa întreagă și mesajul cer și `customers.read_pii`;
 *  - `vouchers.report.export`: descărcarea raportului;
 *  - `vouchers.reveal_code`: «Arată codul»;
 *  - `vouchers.adjust` (doar în minus) și `vouchers.cancel`;
 *  - retragerea în 14 zile: `vouchers.cancel` ȘI `payments.refund`;
 *  - `vouchers.configure`: activarea vânzării.
 * Auditul păstrează identificatori și sume: niciodată codul (nici ultimele 4 caractere), adresa, mesajul sau textul motivului
 * (motivul stă în registrul voucherului).
 */
export const VOUCHER_REASON_MIN = 3;
export const VOUCHER_REASON_MAX = 300;

const reason = z.string().trim().min(VOUCHER_REASON_MIN, "Scrie motivul").max(VOUCHER_REASON_MAX);
const voucherId = z.string().min(1).max(64);

const adjustSchema = z.object({
  voucherId,
  /** Cât se SCADE din sold, în bani. */
  amountMinor: z.number().int(),
  reason,
  requestKey: z.string().uuid(),
});
const cancelSchema = z.object({ voucherId, reason });

export interface VoucherAdminDeps {
  db: PrismaClient;
  audit: AuditService;
  refundDeps: OrderRefundDeps;
  now?: () => Date;
}

export class VoucherAdminService {
  private readonly now: () => Date;

  constructor(private readonly deps: VoucherAdminDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  private async record(
    subject: PermissionSubject,
    action: string,
    entityId: string,
    after: Record<string, unknown>,
  ): Promise<void> {
    await this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action,
      entity: "voucher",
      entityId,
      after,
    });
  }

  private require(
    subject: PermissionSubject | null,
    ...needed: PermissionKey[]
  ): PermissionSubject {
    for (const permission of needed) assertCan(subject, permission);
    return subject as PermissionSubject;
  }

  private redact<T extends AdminVoucherRow>(subject: PermissionSubject, row: T): T {
    if (can(subject, "customers.read_pii") || row.recipientEmail === null) return row;
    return { ...row, recipientEmail: maskEmail(row.recipientEmail) };
  }

  async list(subject: PermissionSubject | null, query: AdminVoucherQuery) {
    const who = this.require(subject, "vouchers.view");
    // fără drept la date personale, căutarea după adresă ar dezvălui cine are vouchere
    const search = can(who, "customers.read_pii") ? query.search : query.search?.trim();
    const safe =
      can(who, "customers.read_pii") || /^[A-Za-z0-9]{4}$/.test(search ?? "") ? search : "";
    const result = await listAdminVouchers(this.deps.db, {
      ...query,
      ...(safe !== undefined ? { search: safe } : {}),
    });
    return { total: result.total, rows: result.rows.map((row) => this.redact(who, row)) };
  }

  async detail(subject: PermissionSubject | null, id: string): Promise<AdminVoucherDetail | null> {
    const who = this.require(subject, "vouchers.view");
    const detail = await getAdminVoucher(this.deps.db, id, this.now());
    if (!detail) return null;
    return can(who, "customers.read_pii") ? detail : { ...this.redact(who, detail), message: null };
  }

  async reveal(subject: PermissionSubject | null, id: string): Promise<string> {
    const who = this.require(subject, "vouchers.reveal_code");
    const code = await revealVoucherCode(this.deps.db, id);
    // auditul se scrie înainte ca apelantul să arate codul: o dezvăluire nu rămâne fără urmă
    await this.record(who, "voucher.reveal_code", id, {});
    return code;
  }

  async adjust(subject: PermissionSubject | null, raw: unknown): Promise<void> {
    const who = this.require(subject, "vouchers.adjust");
    const parsed = adjustSchema.safeParse(raw);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues[0]?.message ?? "Date invalide");
    }
    const input = parsed.data;
    await inTx(this.deps.db, (tx) =>
      adjustVoucherDown(tx, {
        voucherId: input.voucherId,
        deltaMinor: -input.amountMinor,
        reason: input.reason,
        actorId: who.userId,
        key: input.requestKey,
        now: this.now(),
      }),
    );
    await this.record(who, "voucher.adjust", input.voucherId, { amountMinor: input.amountMinor });
  }

  async cancel(
    subject: PermissionSubject | null,
    raw: unknown,
  ): Promise<{ alreadyCancelled: boolean }> {
    const who = this.require(subject, "vouchers.cancel");
    const parsed = cancelSchema.safeParse(raw);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues[0]?.message ?? "Date invalide");
    }
    const result = await inTx(this.deps.db, (tx) =>
      cancelVoucher(tx, {
        voucherId: parsed.data.voucherId,
        reason: parsed.data.reason,
        actorId: who.userId,
        now: this.now(),
      }),
    );
    if (!result.alreadyCancelled) {
      await this.record(who, "voucher.cancel", parsed.data.voucherId, {
        removedMinor: result.removedMinor,
      });
    }
    return { alreadyCancelled: result.alreadyCancelled };
  }

  async withdraw(subject: PermissionSubject | null, raw: { voucherId: string }) {
    const who = this.require(subject, "vouchers.cancel", "payments.refund");
    const result = await withdrawVoucher(this.deps.refundDeps, {
      voucherId: raw.voucherId,
      actorLabel: who.email,
      actorId: who.userId,
    });
    await this.record(who, "voucher.withdraw", raw.voucherId, {
      refundId: result.refundId,
      amountMinor: result.amountMinor,
    });
    return result;
  }

  private async timeZone(): Promise<string> {
    const row = await this.deps.db.setting.findUnique({ where: { key: "regional.timezone" } });
    const parsed = settingGroups.regional.timezone.safeParse(row?.value);
    return parsed.success ? parsed.data : settingGroups.regional.timezone.parse(undefined);
  }

  async debtReport(
    subject: PermissionSubject | null,
    range: { from: Date; to: Date },
  ): Promise<VoucherDebtReport> {
    this.require(subject, "vouchers.view");
    return voucherDebtReport(this.deps.db, { ...range, timeZone: await this.timeZone() });
  }

  /** Rândurile CSV; fișierul îl scrie `csvResponse`. Nu conțin date personale. */
  async debtExport(
    subject: PermissionSubject | null,
    range: { from: Date; to: Date },
  ): Promise<string[][]> {
    const who = this.require(subject, "vouchers.report.export");
    const report = await voucherDebtReport(this.deps.db, {
      ...range,
      timeZone: await this.timeZone(),
    });
    const rows = voucherDebtRows(report);
    await this.record(who, "voucher.debt.export", "debt", { rows: rows.length - 1 });
    return rows;
  }

  /** «Activează vânzarea de vouchere»: creează produsul și variantele (idempotent). Cere tratamentul fiscal deja setat. */
  async activateSale(
    subject: PermissionSubject | null,
    texts: VoucherProductTexts,
  ): Promise<{ productId: string; created: boolean }> {
    const who = this.require(subject, "vouchers.configure");
    // poarta (flag și `taxMode`) o verifică activarea însăși
    const result = await activateVoucherProduct(this.deps.db, texts);
    await this.record(who, "voucher.sale.activate", result.productId, {});
    return result;
  }
}
