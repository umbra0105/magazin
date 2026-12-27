import type { Db } from "../db-tx";

/**
 * Flag-urile care țin bani ai clienților, citite în tranzacția care scrie comanda și blocate `FOR SHARE`: oprirea uneia
 * (`prisma-store.ts`, `FOR UPDATE`) așteaptă comenzile în curs de plasare, iar comenzile pornite după ea o văd oprită. Comenzile
 * nu se blochează între ele. Un rând lipsă înseamnă funcție oprită.
 */
export async function lockMoneyFlags(tx: Db): Promise<{ vouchers: boolean; loyalty: boolean }> {
  const rows = await tx.$queryRaw<Array<{ key: string; enabled: boolean }>>`
    SELECT key, enabled FROM feature_flag WHERE key IN ('vouchers', 'loyalty') ORDER BY key FOR SHARE
  `;
  const on = (key: string) => rows.some((row) => row.key === key && row.enabled);
  return { vouchers: on("vouchers"), loyalty: on("loyalty") };
}
