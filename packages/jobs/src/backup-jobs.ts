/**
 * Verificarea periodică a copiei de siguranță zilnice (mini-faza `alerta-copie`): la 5 minute, deschide, reamintește sau închide
 * avertismentul din starea anunțată de scripturile serverului (`system.backup`). Rulează în lucrător, deci prinde și cazul în care
 * `cron` e oprit și nimeni nu mai anunță nimic. Fără nicio programare anunțată nu face nimic. Emailurile pleacă prin outbox.
 * La fel pentru copia din Google Drive (mini-faza `copii-si-email`), dacă e configurată.
 */
import {
  checkBackupAlert,
  checkDriveAlert,
  type BackupAlertResult,
  type DriveAlertResult,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { startPeriodicJob, type PeriodicJobHandle } from "./periodic-job";

export const BACKUP_JOB_EVERY_MS = 5 * 60_000;

export function startBackupJobsFromEnv(): PeriodicJobHandle {
  const db = getDb();
  return startPeriodicJob({
    name: "system-backup-alert",
    schedule: { everyMs: BACKUP_JOB_EVERY_MS },
    run: () =>
      db.$transaction(async (tx) => {
        const now = new Date();
        return {
          server: await checkBackupAlert(tx, { now }),
          drive: await checkDriveAlert(tx, { now }),
        };
      }),
    summarize: (result) => {
      const r = result as { server: BackupAlertResult; drive: DriveAlertResult };
      const changed = (a: BackupAlertResult) => a.opened || a.reminded || a.closed;
      return changed(r.server) || changed(r.drive) ? { ...r } : null;
    },
    logger: getLogger(),
    initialDelayMs: 30_000,
  });
}
