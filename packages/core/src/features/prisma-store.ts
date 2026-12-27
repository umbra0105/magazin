import { inTx, type Db } from "../db-tx";
import { FeatureDisableBlockedError } from "./disable-errors";
import { readDisableBlockers } from "./disable-impact";
import type { FeatureFlagStore } from "./feature-flag-service";
import { isFeatureKey } from "./registry";

/**
 * Depozitul flag-urilor. Oprirea unei funcții care ține bani sau drepturi ale clienților se verifică AICI, deci orice cale de
 * scriere (ecran, comandă de dezvoltare, script) trece prin aceeași regulă (`disable-impact.ts`). Rândul flag-ului se blochează
 * (`FOR UPDATE`) înainte de numărătoare: finalizarea comenzii îl ține `FOR SHARE` (`money-flags.ts`), deci o comandă în curs
 * de plasare e deja salvată când numărăm, iar una pornită după oprire o vede oprită.
 */
export function createPrismaFeatureFlagStore(
  db: Db,
  options: { now?: () => Date } = {},
): FeatureFlagStore {
  const now = options.now ?? (() => new Date());
  return {
    async loadAll() {
      return db.featureFlag.findMany({ select: { key: true, enabled: true } });
    },
    async upsert({ key, enabled, description }) {
      await inTx(db, async (tx) => {
        if (!enabled && isFeatureKey(key)) {
          const rows = await tx.$queryRaw<Array<{ enabled: boolean }>>`
            SELECT enabled FROM feature_flag WHERE key = ${key} FOR UPDATE
          `;
          if (rows[0]?.enabled) {
            const blockers = await readDisableBlockers(tx, key, now());
            if (blockers.length > 0) throw new FeatureDisableBlockedError(key, blockers);
          }
        }
        await tx.featureFlag.upsert({
          where: { key },
          create: { key, enabled, description },
          update: { enabled, description },
        });
      });
    },
  };
}
