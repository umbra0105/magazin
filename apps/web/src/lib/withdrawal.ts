import { WithdrawalService } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getAudit } from "./admin-writes";
import { getCounterStore } from "./services";

/** Serviciul declarațiilor de retragere, cu dependențele aplicației. Drepturile din admin se verifică în serviciu. */
export const getWithdrawalService = (): WithdrawalService =>
  new WithdrawalService({
    db: getDb(),
    audit: getAudit(),
    counter: getCounterStore(),
    now: () => new Date(),
  });
