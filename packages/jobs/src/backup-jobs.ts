/**
 * Verificarea periodică a copiei de siguranță zilnice (mini-faza `alerta-copie`): la 5 minute, deschide, reamintește sau închide
 * avertismentul din starea anunțată de scripturile serverului (`system.backup`). Rulează în lucrător, deci prinde și cazul în care
 * `cron` e oprit și nimeni nu mai anunță nimic. Fără nicio programare anunțată nu face nimic. Emailurile pleacă prin outbox.
 */
import { checkBackupAlert, type BackupAlertResult } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { startPeriodicJob, type PeriodicJobHandle } from "./periodic-job";

export const BACKUP_JOB_EVERY_MS = 5 * 60_000;

export function startBackupJobsFromEnv(): PeriodicJobHandle {
  const db = getDb();
  return startPeriodicJob({
    name: "system-backup-alert",
    schedule: { everyMs: BACKUP_JOB_EVERY_MS },
    run: () => db.$transaction((tx) => checkBackupAlert(tx, { now: new Date() })),
    summarize: (result) => {
      const r = result as BackupAlertResult;
      return r.opened || r.reminded || r.closed ? { ...r } : null;
    },
    logger: getLogger(),
    initialDelayMs: 30_000,
  });
}
