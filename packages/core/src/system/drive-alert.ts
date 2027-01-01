/**
 * Avertismentul pentru copia din Google Drive (mini-faza `copii-si-email`): notificare în administrare și email, după modelul
 * avertismentului pentru copia de pe server, cu aceiași destinatari. Un email la apariție, imediat dacă problema se schimbă
 * și cel mult unul pe zi cât ține; la revenire sau la deconectare episodul se închide și notificarea dispare.
 */
import type { Db } from "../db-tx";
import { enqueueDispatches } from "../email/dispatch";
import { stockAlertRecipients } from "../email/stock-sync-alert";
import { notifyAdmins } from "../notifications/admin-notifications";
import { BACKUP_ALERT_PERMISSION, BACKUP_REMINDER_HOURS } from "./backup-alert";
import { evaluateDrive, isDriveProblem, type DriveProblem } from "./drive-status";
import {
  lockSystem,
  readSystemValue,
  recordSystemAudit,
  writeSystemValue,
  type SystemDb,
} from "./state";

export const DRIVE_ALERT_TEMPLATE = "internal.drive_copy_problem";
export const DRIVE_ALERT_HREF = "/admin/#copie-drive";

const CONTEXT: Record<DriveProblem, string> = {
  failed: "Ultima trimitere în Google Drive a eșuat",
  overdue: "Nicio copie ajunsă în Google Drive de peste 36 de ore",
  space_low: "Contul Google Drive e aproape plin",
};

export interface DriveAlertResult {
  /** a apărut o problemă (sau alta decât cea de dinainte): notificare și email */
  opened: boolean;
  /** problema persistă de încă o zi (email) */
  reminded: boolean;
  /** problema a trecut */
  closed: boolean;
}

/** Verifică starea și deschide, reamintește sau închide avertismentul. Se rulează într-o tranzacție. */
export async function checkDriveAlert(
  db: SystemDb & Db,
  options: { now: Date },
): Promise<DriveAlertResult> {
  const { now } = options;
  const result: DriveAlertResult = { opened: false, reminded: false, closed: false };
  await lockSystem(db);
  const status = evaluateDrive(await readSystemValue(db, "driveCopy"), now);
  const alert = await readSystemValue(db, "driveAlert");
  const forget = () =>
    db.adminNotification.deleteMany({ where: { dedupKey: { startsWith: "drive:" } } });

  if (!isDriveProblem(status.health)) {
    if (!alert) return result;
    await writeSystemValue(db, "driveAlert", null);
    await forget();
    await recordSystemAudit(db, {
      action: "system.drive_recovered",
      entityId: "system.driveAlert",
      after: { health: status.health },
    });
    return { ...result, closed: true };
  }

  const changed = !alert || alert.problem !== status.health;
  const due =
    changed || now.getTime() - Date.parse(alert.lastEmailAt) >= BACKUP_REMINDER_HOURS * 3_600_000;
  if (!due) return result;

  const startedAt = alert?.startedAt ?? now.toISOString();
  if (changed) {
    await forget();
    await notifyAdmins(db, {
      kind: "drive_copy_problem",
      title: "Copia din Google Drive are o problemă",
      context: CONTEXT[status.health],
      href: DRIVE_ALERT_HREF,
      permission: BACKUP_ALERT_PERMISSION,
      dedupKey: `drive:${startedAt}:${status.health}`,
    });
    await recordSystemAudit(db, {
      action: "system.drive_alert",
      entityId: "system.driveAlert",
      after: { health: status.health },
    });
  }
  const recipients = await stockAlertRecipients(db);
  await enqueueDispatches(
    db,
    recipients.map((recipient) => ({
      template: DRIVE_ALERT_TEMPLATE,
      eventKey: `drive:${now.toISOString()}`,
      recipient,
      audience: "internal" as const,
      data: {
        problem: status.health,
        lastSuccessAt: status.lastSuccessAt?.toISOString() ?? null,
      },
    })),
  );
  await writeSystemValue(db, "driveAlert", {
    startedAt,
    lastEmailAt: now.toISOString(),
    problem: status.health,
  });
  return changed ? { ...result, opened: true } : { ...result, reminded: true };
}
