/**
 * Starea copiei de siguranță zilnice PROGRAMATE (mini-faza `alerta-copie`), în cheia de sistem `system.backup`. Copia se face pe
 * server, în afara aplicației: scripturile (`backup-daily.sh --scheduled`, `schedule-backups.sh`, `restore.sh`, `update.sh`) o
 * anunță prin comanda internă `system-record.mjs backup`, în containerul `migrate` (nicio cale deschisă din internet). Nu
 * contează copiile cerute de pe PC sau făcute înainte de actualizare ori restaurare. Fără nicio programare anunțată (PC de
 * dezvoltare) nu există nicio problemă.
 *
 * E o problemă când ultima copie programată a eșuat sau când nu există una reușită de peste `BACKUP_MAX_AGE_HOURS` (și cu
 * `cron` oprit). Fereastra pornește de la programare (instalare nouă), de la restaurare și de la sfârșitul unei actualizări.
 */
import type { PrismaClient } from "@ecom/db";
import {
  lockSystem,
  readSystemValue,
  recordSystemAudit,
  writeSystemValue,
  type SystemDb,
  type SystemValue,
} from "./state";

/** O zi plus două ore: o copie zilnică întârziată de mai mult nu s-a făcut. */
export const BACKUP_MAX_AGE_HOURS = 26;

export type BackupState = NonNullable<SystemValue<"backup">>;

export type BackupHealth =
  /** nicio programare anunțată */
  | "not_configured"
  /** programarea a fost scoasă (`schedule-backups.sh --remove`) */
  | "off"
  /** programată, fără nicio problemă, dar și fără o copie reușită recentă (instalare nouă, restaurare, reprogramare) */
  | "pending"
  | "ok"
  /** ultima copie programată a eșuat */
  | "failed"
  /** nicio copie programată reușită de peste 26 de ore */
  | "overdue";

export interface BackupStatus {
  health: BackupHealth;
  lastSuccessAt: Date | null;
  /** Ora programată, «HH:MM» după ceasul serverului; gol dacă nu se știe. */
  time: string;
}

export type BackupEvent =
  | { type: "scheduled"; time: string }
  | { type: "unscheduled" }
  | { type: "success" }
  | { type: "failed" }
  | { type: "after_update"; startedAt: Date }
  | { type: "restored"; scheduled: boolean; time?: string };

const moment = (iso: string): number => {
  const value = iso ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(value) ? 0 : value;
};

export function isBackupProblem(health: BackupHealth): health is "failed" | "overdue" {
  return health === "failed" || health === "overdue";
}

export function evaluateBackup(state: BackupState | null, now: Date): BackupStatus {
  if (!state) return { health: "not_configured", lastSuccessAt: null, time: "" };
  const success = moment(state.lastSuccessAt);
  const base = { lastSuccessAt: success ? new Date(success) : null, time: state.time };
  if (!state.scheduled) return { ...base, health: "off" };
  if (moment(state.lastFailureAt) > success) return { ...base, health: "failed" };
  const reference = Math.max(success, moment(state.since));
  if (now.getTime() - reference > BACKUP_MAX_AGE_HOURS * 3_600_000) {
    return { ...base, health: "overdue" };
  }
  // «la zi» doar cu o copie reușită recentă: după o restaurare sau reprogramare, o reușită veche nu e «la zi»
  const recent = success > 0 && now.getTime() - success <= BACKUP_MAX_AGE_HOURS * 3_600_000;
  return { ...base, health: recent ? "ok" : "pending" };
}

/** Starea nouă după un eveniment de pe server. `alertActive` = există deja un avertisment deschis. */
export function applyBackupEvent(
  state: BackupState | null,
  event: BackupEvent,
  context: { now: Date; alertActive: boolean },
): BackupState | null {
  const now = context.now.toISOString();
  const current: BackupState = state ?? {
    scheduled: false,
    time: "",
    since: now,
    lastSuccessAt: "",
    lastFailureAt: "",
  };
  switch (event.type) {
    case "scheduled":
      // schimbarea orei nu ascunde o problemă; o programare nouă pornește fereastra de acum
      return current.scheduled
        ? { ...current, time: event.time }
        : { ...current, scheduled: true, time: event.time, since: now, lastFailureAt: "" };
    case "unscheduled":
      return { ...current, scheduled: false };
    case "success":
      return { ...current, scheduled: true, lastSuccessAt: now };
    case "failed":
      return { ...current, scheduled: true, lastFailureAt: now };
    case "after_update": {
      // actualizarea nu creează o alarmă, dar nici nu ascunde una care exista deja
      if (!state?.scheduled || context.alertActive) return state;
      const duringUpdate = moment(state.lastFailureAt) >= event.startedAt.getTime();
      return {
        ...state,
        since: now,
        lastFailureAt: duringUpdate ? "" : state.lastFailureAt,
      };
    }
    case "restored":
      // datele din copie sunt ale momentului ei: contează doar dacă ACEST server are copia programată
      return {
        ...current,
        scheduled: event.scheduled,
        time: event.time ?? current.time,
        since: now,
        lastFailureAt: "",
      };
  }
}

/** Scrie un eveniment (în tranzacția apelantului), cu rând de audit. */
export async function recordBackupEvent(
  db: SystemDb,
  event: BackupEvent,
  options: { now?: () => Date } = {},
): Promise<void> {
  const now = (options.now ?? (() => new Date()))();
  await lockSystem(db);
  const state = await readSystemValue(db, "backup");
  const alertActive = (await readSystemValue(db, "backupAlert")) !== null;
  const next = applyBackupEvent(state, event, { now, alertActive });
  if (!next) return;
  await writeSystemValue(db, "backup", next);
  await recordSystemAudit(db, {
    action: "system.backup_recorded",
    entityId: "system.backup",
    after: { event: event.type, ...next },
  });
}

export async function readBackupStatus(
  db: Pick<PrismaClient, "setting">,
  now: Date,
): Promise<BackupStatus> {
  return evaluateBackup(await readSystemValue(db, "backup"), now);
}
