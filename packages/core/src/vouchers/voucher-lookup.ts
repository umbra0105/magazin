import type { Db } from "../db-tx";
import { normalizeVoucherCode, voucherLastFour } from "./voucher-codes";

export interface UsableVoucher {
  id: string;
  balanceMinor: number;
  lastFour: string;
  expiresAt: Date;
}

/**
 * Voucherul care se poate folosi ACUM pentru codul scris, sau `null`. Un cod greșit, expirat, folosit sau anulat dă același
 * `null` (apelantul răspunde mereu cu același mesaj, ca să nu se poată afla ce coduri există). Expirarea: cel mai târziu dintre
 * ceasul bazei și cel al apelantului. ⚠️ Codul nu se loghează și nu se întoarce.
 */
export async function findUsableVoucher(
  db: Db,
  input: unknown,
  now: Date,
): Promise<UsableVoucher | null> {
  const code = normalizeVoucherCode(input);
  if (!code) return null;
  const at = now.toISOString();
  const rows = await db.$queryRaw<{ id: string; balanceMinor: number; expiresAt: Date }[]>`
    SELECT "id", "balanceMinor", "expiresAt" FROM voucher
    WHERE "code" = ${code} AND "status" = 'active' AND "balanceMinor" > 0
      AND "expiresAt" > GREATEST(${at}::timestamptz AT TIME ZONE 'utc', now() AT TIME ZONE 'utc')`;
  const row = rows[0];
  return row ? { ...row, lastFour: voucherLastFour(code) } : null;
}
