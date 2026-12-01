"use server";

import { z } from "zod";
import { DomainError, getLogger } from "@ecom/shared";
import { parseMoneyInput } from "@/lib/money-input";
import { getFeatureFlags } from "@/lib/services";
import { withPermission } from "@/lib/session";
import { getVoucherAdminService } from "@/lib/voucher-admin-wiring";
import { getMessages } from "@/messages";

/**
 * Acțiunile de admin pe un voucher (Faza 15c). Permisiunea se verifică aici și în serviciu; auditul îl scrie serviciul, doar cu
 * identificatori și sume. ⚠️ Codul dezvăluit se întoarce o singură dată în răspuns; nu se loghează și nu ajunge în audit.
 */
const m = () => getMessages().admin.vouchers.detail;

const id = z.string().min(1).max(64);
const reason = z.string().max(2_000);

export type VoucherActionResult = { ok: true } | { ok: false; message: string };
export type RevealVoucherResult = { ok: true; code: string } | { ok: false; message: string };

async function enabled(): Promise<boolean> {
  return getFeatureFlags().isEnabled("vouchers");
}

/** Mesajele erorilor de domeniu sunt deja în română și fără date; orice altceva primește textul general. */
function problem(error: unknown, action: string): { ok: false; message: string } {
  if (error instanceof DomainError) return { ok: false, message: error.message };
  getLogger().error(
    { action, name: error instanceof Error ? error.name : "Error" },
    "acțiunea pe voucher a eșuat",
  );
  return { ok: false, message: m().failed };
}

export const revealVoucherCodeAction = withPermission(
  "vouchers.reveal_code",
  async (raw: unknown, subject): Promise<RevealVoucherResult> => {
    const parsed = z.strictObject({ voucherId: id }).safeParse(raw);
    if (!parsed.success || !(await enabled())) return { ok: false, message: m().failed };
    try {
      return {
        ok: true,
        code: await getVoucherAdminService().reveal(subject, parsed.data.voucherId),
      };
    } catch (error) {
      return problem(error, "voucher.reveal_code");
    }
  },
  { action: "voucher.reveal_code", entity: "voucher" },
);

export const adjustVoucherAction = withPermission(
  "vouchers.adjust",
  async (raw: unknown, subject): Promise<VoucherActionResult> => {
    const parsed = z
      .strictObject({
        voucherId: id,
        amount: z.string().max(40),
        reason,
        requestKey: z.string().uuid(),
      })
      .safeParse(raw);
    if (!parsed.success || !(await enabled())) return { ok: false, message: m().failed };
    const amountMinor = parseMoneyInput(parsed.data.amount);
    if (amountMinor === null || amountMinor < 1) {
      return { ok: false, message: m().adjustAmountInvalid };
    }
    try {
      await getVoucherAdminService().adjust(subject, {
        voucherId: parsed.data.voucherId,
        amountMinor,
        reason: parsed.data.reason,
        requestKey: parsed.data.requestKey,
      });
      return { ok: true };
    } catch (error) {
      return problem(error, "voucher.adjust");
    }
  },
  { action: "voucher.adjust", entity: "voucher" },
);

export const cancelVoucherAction = withPermission(
  "vouchers.cancel",
  async (raw: unknown, subject): Promise<VoucherActionResult> => {
    const parsed = z.strictObject({ voucherId: id, reason }).safeParse(raw);
    if (!parsed.success || !(await enabled())) return { ok: false, message: m().failed };
    try {
      await getVoucherAdminService().cancel(subject, parsed.data);
      return { ok: true };
    } catch (error) {
      return problem(error, "voucher.cancel");
    }
  },
  { action: "voucher.cancel", entity: "voucher" },
);

export const withdrawVoucherAction = withPermission(
  "vouchers.cancel",
  async (raw: unknown, subject): Promise<VoucherActionResult> => {
    const parsed = z.strictObject({ voucherId: id }).safeParse(raw);
    if (!parsed.success || !(await enabled())) return { ok: false, message: m().failed };
    try {
      // serviciul cere în plus `payments.refund`
      await getVoucherAdminService().withdraw(subject, parsed.data);
      return { ok: true };
    } catch (error) {
      return problem(error, "voucher.withdraw");
    }
  },
  { action: "voucher.withdraw", entity: "voucher" },
);
