import { AsyncLocalStorage } from "node:async_hooks";
import type { PrismaClient } from "@ecom/db";
import { createLogger } from "@ecom/shared";
import { assertCan, type RightsHold } from "../rbac/can";
import { PermissionService } from "../rbac/permission-service";

/**
 * Cât ține cel mult blocarea. Sub limita tranzacției de retragere (120 s), ca o retragere să nu eșueze așteptând o acțiune
 * blocată într-un serviciu extern.
 */
export const RIGHTS_HOLD_TIMEOUT_MS = 90_000;

export interface RightsHoldDeps {
  /**
   * Un client SEPARAT de cel al aplicației (pool propriu): tranzacția de pază ține o conexiune cât durează acțiunea, care
   * are nevoie de alte conexiuni pentru scrierile ei.
   */
  db: PrismaClient;
  timeoutMs?: number;
}

/**
 * Drepturile recitite din bază, în tranzacție, și ținute pe loc cât rulează acțiunea. Tranzacția ia în mod PARTAJAT aceeași
 * blocare pe care scrierile pe conturi și roluri o iau exclusiv (`lockStaffAccess`). Deci o retragere ori s-a încheiat
 * înainte (și acțiunea e refuzată), ori așteaptă până când acțiunea se termină: nicio scriere nu se mai face după ea.
 * Acțiunile sensibile nu se blochează între ele.
 */
export function createRightsHold({
  db,
  timeoutMs = RIGHTS_HOLD_TIMEOUT_MS,
}: RightsHoldDeps): RightsHold {
  const logger = createLogger();
  const held = new AsyncLocalStorage<true>();

  return async (subject, permission, run) => {
    const reread = async (client: Pick<PrismaClient, "user">) => {
      const fresh = await new PermissionService(client).loadSubject(subject.userId);
      assertCan(fresh, permission);
      return fresh;
    };
    // O acțiune chemată din alta: blocarea e deja ținută. A doua cerere ar sta la coadă după o retragere care o așteaptă pe prima.
    if (held.getStore()) return run(await reread(db));

    let running: ReturnType<typeof run> | undefined;
    try {
      await db.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtext('ecom:staff-access'))`;
          const fresh = await reread(tx);
          running = held.run(true, () => run(fresh));
          await running;
        },
        { maxWait: 30_000, timeout: timeoutMs },
      );
    } catch (error) {
      if (!running) throw error;
      // Dacă a eșuat acțiunea, iese eroarea ei. Dacă a reușit, dar a durat mai mult decât blocarea, scrierile ei sunt
      // făcute: își întoarce rezultatul, nu un eșec al tranzacției de pază.
      const result = await running;
      logger.warn(
        { permission, err: error },
        "acțiunea a durat mai mult decât blocarea drepturilor",
      );
      return result;
    }
    return running!;
  };
}
