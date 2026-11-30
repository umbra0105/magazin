import type { AccountUser } from "../account/order-ownership";
import type { Db } from "../db-tx";
import { voucherLastFour } from "./voucher-codes";

/**
 * «Voucherele mele» (Faza 15c, D19): voucherele trimise pe emailul VERIFICAT al contului. Fără email verificat nu se arată
 * nimic (altfel oricine și-ar putea face cont pe adresa altcuiva ca să le vadă). Codul întreg nu apare: e în emailul primit.
 */
export interface CustomerVoucherRow {
  lastFour: string;
  status: string;
  valueMinor: number;
  balanceMinor: number;
  createdAt: Date;
  expiresAt: Date;
}

export async function listCustomerVouchers(
  db: Db,
  user: AccountUser,
): Promise<CustomerVoucherRow[]> {
  if (!user.emailVerified) return [];
  const rows = await db.voucher.findMany({
    where: { issuedToEmail: { equals: user.email, mode: "insensitive" } },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: 200,
    select: {
      code: true,
      status: true,
      initialValueMinor: true,
      balanceMinor: true,
      createdAt: true,
      expiresAt: true,
    },
  });
  return rows.map((row) => ({
    lastFour: voucherLastFour(row.code),
    status: row.status,
    valueMinor: row.initialValueMinor,
    balanceMinor: row.balanceMinor,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
  }));
}
