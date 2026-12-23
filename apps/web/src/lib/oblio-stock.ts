import { createOblioStockSync, readDemoGuardEnv, type OblioStockSync } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getInvoicingConfig } from "./invoicing";
import { getRedis } from "./services";

/** Citirea stocului din Oblio, legată la serviciile reale (lacătul e comun cu lucrătorul, prin Redis). */
export function getOblioStockSync(): OblioStockSync {
  return createOblioStockSync({
    db: getDb(),
    env: readDemoGuardEnv(),
    config: getInvoicingConfig(),
    redis: getRedis(),
  });
}
