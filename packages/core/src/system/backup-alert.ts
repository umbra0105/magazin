/**
 * Avertismentul pentru copia zilnică (mini-faza `alerta-copie`): notificare în administrare și email, după modelul alertei
 * «sincronizarea Oblio e neactualizată», cu ACEIAȘI destinatari (email verificat, acces în administrare și `inventory.write`,
 * reverificați la trimitere). Un email la apariția problemei și cel mult unul pe zi cât ține; la prima copie reușită (sau la
 * scoaterea programării) episodul se închide și notificarea dispare. Fără chei, parole sau căi în email și în notificare.
 */
import type { Db } from "../db-tx";
import { enqueueDispatches } from "../email/dispatch";
import {
  STOCK_SYNC_ALERT_PERMISSION,
  isStockAlertRecipient,
  stockAlertRecipients,
} from "../email/stock-sync-alert";
import { notifyAdmins } from "../notifications/admin-notifications";
import { evaluateBackup, isBackupProblem } from "./backup-status";
import {
  lockSystem,
  readSystemValue,
  recordSystemAudit,
  writeSystemValue,
  type SystemDb,
} from "./state";

export const BACKUP_ALERT_TEMPLATE = "internal.backup_problem";
export const BACKUP_ALERT_PERMISSION = STOCK_SYNC_ALERT_PERMISSION;
export const BACKUP_ALERT_HREF = "/admin/#copie-de-siguranta";
/** Cât trece până la un nou email cât timp problema persistă. */
export const BACKUP_REMINDER_HOURS = 24;

export const isBackupAlertRecipient = isStockAlertRecipient;

const CONTEXT = {
  failed: "Ultima copie programată a eșuat",
  overdue: "Nicio copie programată reușită de peste 26 de ore",
} as const;

export interface BackupAlertResult {
  /** a apărut problema (notificare și email) */
  opened: boolean;
  /** problema persistă de încă o zi (email) */
  reminded: boolean;
  /** problema a trecut */
  closed: boolean;
}

/** Verifică starea și deschide, reamintește sau închide avertismentul. Se rulează într-o tranzacție. */
export async function checkBackupAlert(
  db: SystemDb & Db,
  options: { now: Date },
): Promise<BackupAlertResult> {
  const { now } = options;
  const result: BackupAlertResult = { opened: false, reminded: false, closed: false };
  await lockSystem(db);
  const status = evaluateBackup(await readSystemValue(db, "backup"), now);
  const alert = await readSystemValue(db, "backupAlert");

  if (!isBackupProblem(status.health)) {
    if (!alert) return result;
    await writeSystemValue(db, "backupAlert", null);
    await db.adminNotification.deleteMany({ where: { dedupKey: { startsWith: "backup:" } } });
    await recordSystemAudit(db, {
      action: "system.backup_recovered",
      entityId: "system.backupAlert",
      after: { health: status.health },
    });
    return { ...result, closed: true };
  }

  const due =
    !alert || now.getTime() - Date.parse(alert.lastEmailAt) >= BACKUP_REMINDER_HOURS * 3_600_000;
  if (!due) return result;

  const startedAt = alert?.startedAt ?? now.toISOString();
  if (!alert) {
    await notifyAdmins(db, {
      kind: "backup_problem",
      title: "Copia de siguranță zilnică nu reușește",
      context: CONTEXT[status.health],
      href: BACKUP_ALERT_HREF,
      permission: BACKUP_ALERT_PERMISSION,
      dedupKey: `backup:${startedAt}`,
    });
    await recordSystemAudit(db, {
      action: "system.backup_alert",
      entityId: "system.backupAlert",
      after: { health: status.health },
    });
  }
  const recipients = await stockAlertRecipients(db);
  await enqueueDispatches(
    db,
    recipients.map((recipient) => ({
      template: BACKUP_ALERT_TEMPLATE,
      eventKey: `backup:${now.toISOString()}`,
      recipient,
      audience: "internal" as const,
      data: {
        problem: status.health,
        lastSuccessAt: status.lastSuccessAt?.toISOString() ?? null,
      },
    })),
  );
  await writeSystemValue(db, "backupAlert", { startedAt, lastEmailAt: now.toISOString() });
  return alert ? { ...result, reminded: true } : { ...result, opened: true };
}
